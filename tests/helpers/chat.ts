import { randomInt } from "node:crypto";
import { afterAll } from "vitest";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { InstagramError } from "@/lib/instagram/errors";
import { mockInstagram } from "@/lib/instagram/mock";
import type { EchoEventData, MessageEventData } from "@/lib/instagram/normalize";
import { handlers } from "@/lib/jobs/handlers";
import { defaultAnswer, mockLlm } from "@/lib/llm/mock";
import { ingestEvents } from "@/lib/services/ingest";

// Alerts are only queued here. No test runs their job, so nothing is sent.
Object.assign(process.env, { RESEND_API_KEY: "test", ALERT_EMAIL_TO: "owner@example.com" });

// Every test has its own account and customer, so they run at the same time.
const accountIds: string[] = [];
const customerIds: string[] = [];
export const newId = () => `98${Date.now()}${randomInt(100_000, 999_999)}`;
export const HOUR = 3_600_000;

/** The pretend AI finds the script of a test by the customer ID that each message contains. */
type Script = (allText: string, call: number) => unknown;
export const scripts = new Map<string, { run: Script; calls: number }>();
mockLlm.answer = ({ turns }) => {
  const text = turns.map((turn) => turn.text).join("\n");
  const script = [...scripts].find(([id]) => text.includes(id))?.[1];
  return script ? script.run(text, ++script.calls) : defaultAnswer(text);
};
export const failures = new Map<string, () => InstagramError | undefined>();
mockInstagram.beforeReply = ({ to }) => {
  const error = failures.get(to)?.();
  if (error) throw error;
};
export const sentTo = (customer: string) => mockInstagram.sent.filter((item) => item.to === customer).map((item) => item.text);
export const answer = (reply: string, change: object = {}) => ({ ...defaultAnswer(""), reply, ...change });

export async function setup(change: { aiRepliesSince?: Date | null } = {}) {
  const account = await db().instagramAccount.create({
    data: {
      igUserId: newId(),
      username: "test.bakery",
      tokenEncrypted: encryptSecret("test-token"),
      tokenIssuedAt: new Date(),
      connectedAt: new Date(Date.now() - 48 * HOUR),
      aiRepliesSince: new Date(Date.now() - 48 * HOUR),
      nextDmPollAt: new Date(Date.now() + 24 * HOUR),
      ...change,
    },
  });
  const customer = newId();
  accountIds.push(account.id);
  customerIds.push(customer);
  const message = (text: string | null, more: Partial<MessageEventData> = {}): MessageEventData => ({
    kind: "MESSAGE",
    igAccountId: account.igUserId,
    messageId: `${customer}${randomInt(100_000, 999_999)}`,
    threadId: null,
    fromId: customer,
    username: null,
    type: "TEXT",
    text: text && `${text} ${customer}`,
    attachmentUrl: null,
    deleted: false,
    at: new Date().toISOString(),
    ...more,
  });
  /** Saves messages one after the other, without answering them yet. */
  const receive = async (...events: MessageEventData[]) => {
    for (const event of events) {
      await ingestEvents([event], "WEBHOOK");
      const key = `event:message:${event.messageId}${event.deleted ? ":deleted" : ""}`;
      const job = await db().job.findUniqueOrThrow({ where: { dedupeKey: key } });
      await handlers[job.type](job);
    }
  };
  const chat = () =>
    db().conversation.findFirstOrThrow({
      where: { contact: { accountId: account.id, igsid: customer } },
      include: { messages: { orderBy: { createdAt: "asc" } }, contact: { include: { lead: true } } },
    });
  const jobs = async (type: string) => {
    const { id, messages } = await chat();
    const ids = [id, ...messages.map((item) => item.id)];
    return db().job.findMany({
      where: { type, OR: ids.map((value) => ({ dedupeKey: { contains: value } })) },
      orderBy: { createdAt: "asc" },
    });
  };
  const runAll = async (type: string) => {
    for (const job of await jobs(type)) await handlers[job.type](job);
  };
  /** Receives one message and answers it. */
  const say = async (text: string) => {
    await receive(message(text));
    const newest = (await jobs("conversation.reply")).at(-1)!;
    await handlers[newest.type](newest);
  };
  /** Instagram reports a message that our account sent. */
  const echo = async (text: string, more: Partial<EchoEventData> = {}) => {
    const event: EchoEventData = {
      kind: "ECHO",
      igAccountId: account.igUserId,
      customerId: customer,
      messageId: `${customer}${randomInt(100_000, 999_999)}`,
      threadId: null,
      type: "TEXT",
      text,
      attachmentUrl: null,
      at: new Date().toISOString(),
      ...more,
    };
    customerIds.push(event.messageId); // So that the cleanup finds it.
    await ingestEvents([event], "WEBHOOK");
    const job = await db().job.findUniqueOrThrow({ where: { dedupeKey: `event:echo:${event.messageId}` } });
    await handlers[job.type](job);
  };
  return { account, customer, message, receive, chat, jobs, runAll, say, echo };
}

afterAll(async () => {
  const chats = await db().conversation.findMany({
    where: { contact: { accountId: { in: accountIds } } },
    select: { id: true, contactId: true, messages: { select: { id: true } } },
  });
  const ids = [...customerIds, ...accountIds, ...chats.flatMap((c) => [c.id, c.contactId, ...c.messages.map((m) => m.id)])];
  await Promise.all([
    db().job.deleteMany({ where: { OR: ids.map((id) => ({ dedupeKey: { contains: id } })) } }),
    db().inboundEvent.deleteMany({ where: { OR: customerIds.map((id) => ({ dedupeKey: { contains: id } })) } }),
    db().instagramAccount.deleteMany({ where: { id: { in: accountIds } } }),
  ]);
  await db().$disconnect();
});
