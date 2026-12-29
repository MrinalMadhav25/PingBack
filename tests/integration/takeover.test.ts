import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { RescheduleJob } from "@/lib/jobs/types";
import { getChat, listChats, pauseChat, resumeChat, sendManualReply } from "@/lib/services/inbox";
import { HOUR, answer, failures, scripts, sentTo, setup } from "../helpers/chat";

describe.concurrent("human takeover", () => {
  it("pauses when the owner replies in the Instagram app", async () => {
    const t = await setup();
    await t.receive(t.message("hello"));
    await t.echo("Hi, this is Asha from the bakery");
    await t.runAll("conversation.reply");
    expect(sentTo(t.customer)).toEqual([]);
    const chat = await t.chat();
    expect(chat).toMatchObject({ botPaused: true, pauseReason: "HUMAN_REPLY", needsAttention: false, unreadCount: 0 });
    expect(chat.messages.at(-1)).toMatchObject({ sender: "HUMAN", status: "SENT" });
  });

  it("never takes the bot's own message for the owner's", async () => {
    const t = await setup();
    await t.say("price?");
    const sent = (await t.chat()).messages[1];
    await t.echo(sent.text!, { messageId: sent.igMessageId! });
    expect(await t.chat()).toMatchObject({ botPaused: false, messages: { length: 2 } });

    // The echo arrives while Instagram's answer is still on its way.
    await db().message.update({ where: { id: sent.id }, data: { status: "SENDING", igMessageId: null } });
    await expect(t.echo("Something else")).rejects.toBeInstanceOf(RescheduleJob);
    const messageId = `${t.customer}1`;
    await t.echo(` ${sent.text!}`, { messageId });
    const chat = await t.chat();
    expect(chat.botPaused).toBe(false);
    expect(chat.messages[1]).toMatchObject({ status: "SENT", igMessageId: messageId });
  });

  it("does not pause again for a reply from before the chat was resumed", async () => {
    const t = await setup();
    await t.receive(t.message("hello"));
    await resumeChat(t.account.id, (await t.chat()).id);
    await t.echo("An older reply", { at: new Date(Date.now() - 60_000).toISOString() });
    expect(await t.chat()).toMatchObject({ botPaused: false, messages: { length: 2 } });
  });

  it("sends a reply from the inbox once, and pauses only this chat", async () => {
    const [t, other] = await Promise.all([setup(), setup()]);
    await Promise.all([t.receive(t.message("hello")), other.receive(other.message("hello"))]);
    const { id } = await t.chat();
    const reply = { text: "Hi, Asha here", clientId: randomUUID() };
    const results = await Promise.all([1, 2].map(() => sendManualReply(t.account.id, id, reply)));
    expect(new Set(results.map((message) => message.id)).size).toBe(1);
    await t.runAll("conversation.reply");
    await t.runAll("message.send");
    expect(sentTo(t.customer)).toEqual([reply.text]);
    expect(await t.chat()).toMatchObject({ botPaused: true, pauseReason: "HUMAN_REPLY" });
    expect((await other.chat()).botPaused).toBe(false);
  });

  it("still sends the owner's reply while the whole bot is paused", async () => {
    const t = await setup();
    await t.receive(t.message("hello"));
    await db().instagramAccount.update({ where: { id: t.account.id }, data: { botEnabled: false } });
    const sent = await sendManualReply(t.account.id, (await t.chat()).id, { text: "Hi", clientId: randomUUID() });
    expect(sent.status).toBe("SENT");
  });

  it("refuses a reply after 24 hours, and keeps the chat as it was", async () => {
    const t = await setup();
    await t.receive(t.message("hello", { at: new Date(Date.now() - 25 * HOUR).toISOString() }));
    const { id } = await t.chat();
    await expect(sendManualReply(t.account.id, id, { text: "Hi", clientId: randomUUID() })).rejects.toMatchObject({
      code: "WINDOW_CLOSED",
    });
    expect((await t.chat()).botPaused).toBe(false);
  });

  it("stays paused when a reply cannot be sent", async () => {
    const t = await setup();
    failures.set(t.customer, () => new InstagramError("rejected", "Not allowed", 10));
    await t.receive(t.message("hello"));
    const sent = await sendManualReply(t.account.id, (await t.chat()).id, { text: "Hi", clientId: randomUUID() });
    expect(sent).toMatchObject({ status: "FAILED", error: "Not allowed" });
    expect((await t.chat()).botPaused).toBe(true);
  });

  it("drops the bot's answer when the chat is paused while the AI is writing, even a handover", async () => {
    const t = await setup();
    scripts.set(t.customer, {
      calls: 0,
      run: async () => {
        await pauseChat(t.account.id, (await t.chat()).id);
        return answer("Too late", { needsHuman: true });
      },
    });
    await t.say("hello");
    expect(sentTo(t.customer)).toEqual([]);
    expect(await t.chat()).toMatchObject({ botPaused: true, pauseReason: "MANUAL", messages: { length: 1 } });
  });

  it("lists and shows chats, and queues one alert for a handover", async () => {
    const t = await setup();
    const account = { id: t.account.id, aiRepliesSince: t.account.aiRepliesSince };
    await t.receive(t.message("My number is 9876543210. Is it nut free?"));
    await t.runAll("conversation.reply");
    await t.runAll("conversation.reply");
    const { id, contactId } = await t.chat();
    await db().contact.update({ where: { id: contactId }, data: { username: "Riya.Test" } });

    const alerts = await t.jobs("alert.send");
    expect(alerts.map((job) => job.payload)).toEqual([{ event: "handover", contactId, reason: "ALLERGY" }]);
    const count = async (filter: "all" | "bot" | "human" | "attention", q = "") =>
      (await listChats(account, { filter, q })).items.length;
    expect(await Promise.all([count("all"), count("bot"), count("human"), count("attention", "riya"), count("all", "zzz")])).toEqual([1, 0, 1, 1, 0]);
    const thread = await getChat(account, id);
    expect(thread.conversation).toMatchObject({ username: "Riya.Test", unreadCount: 1, pauseReason: "ALLERGY" });
    expect(thread.lead).toMatchObject({ status: "HANDED_OVER", details: [{ label: "Phone", value: "+919876543210" }] });
    expect(thread.messages.map((message) => message.sender)).toEqual(["CUSTOMER", "BOT"]);
    await expect(getChat({ ...account, id: "other" }, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
