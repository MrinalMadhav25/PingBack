import "server-only";
import { ApiError } from "@/lib/api-error";
import type { InstagramAccount } from "@/generated/prisma/client";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { createInstagramClient } from "@/lib/instagram/client";
import { InstagramError } from "@/lib/instagram/errors";
import {
  REQUIRED_PERMISSIONS,
  REQUIRED_WEBHOOK_FIELDS,
  type InstagramClient,
} from "@/lib/instagram/types";

/** PingBack supports one account, so every page works with this one. */
export async function requireAccount(): Promise<InstagramAccount> {
  const account = await db().instagramAccount.findFirst();
  if (!account) throw new ApiError("CONFLICT", "Connect your Instagram account in Settings first.");
  return account;
}

export function clientFor(account: Pick<InstagramAccount, "tokenEncrypted">): InstagramClient {
  return createInstagramClient(decryptSecret(account.tokenEncrypted));
}

/** Stops sending and polling until the owner pastes a new token. */
export async function markTokenInvalid(accountId: string): Promise<void> {
  await db().instagramAccount.update({
    where: { id: accountId },
    data: {
      status: "TOKEN_INVALID",
      tokenCheckedAt: new Date(),
      tokenCheckError: "Instagram no longer accepts the access token. Generate a new one and paste it below.",
    },
  });
}

export type ConnectedAccount = { igUserId: string; username: string; tokenExpiresAt: Date | null };

/** Checks a pasted token, turns on webhooks, and saves the token encrypted. */
export async function connectAccount(input: {
  token: string;
  igUserId?: string;
}): Promise<ConnectedAccount> {
  const client = createInstagramClient(input.token);
  try {
    const account = await pickAccount(client, input.igUserId);
    await assertPermissions(client);
    await assertNoOtherAccount(account.id);
    await ensureSubscribed(client, account.id);
    return await saveAccount(account, input.token);
  } catch (error) {
    if (!(error instanceof InstagramError)) throw error;
    if (error.kind === "invalid_token") {
      throw new ApiError("VALIDATION", "Instagram did not accept this token. Generate a new one.", {
        fields: { token: "This token is not valid." },
      });
    }
    throw new ApiError("INSTAGRAM_ERROR", error.message);
  }
}

async function pickAccount(client: InstagramClient, igUserId?: string) {
  const accounts = await client.listAccounts();
  if (accounts.length === 0) {
    throw new ApiError("VALIDATION", "This token has no Instagram account attached.");
  }
  if (igUserId) {
    const match = accounts.find((account) => account.id === igUserId);
    if (!match) throw new ApiError("VALIDATION", "This token does not cover that account.");
    return match;
  }
  if (accounts.length > 1) {
    throw new ApiError("CONFLICT", "This token covers several accounts. Choose one.", {
      details: { accounts },
    });
  }
  return accounts[0];
}

async function assertPermissions(client: InstagramClient) {
  const granted = new Set(await client.listGrantedPermissions());
  const missing = REQUIRED_PERMISSIONS.filter((permission) => !granted.has(permission));
  if (missing.length > 0) {
    throw new ApiError("VALIDATION", `The token is missing permissions: ${missing.join(", ")}.`);
  }
}

async function assertNoOtherAccount(igUserId: string) {
  const other = await db().instagramAccount.findFirst({
    where: { igUserId: { not: igUserId } },
    select: { username: true },
  });
  if (other) {
    throw new ApiError(
      "CONFLICT",
      `@${other.username} is already connected, and its chats belong to it. PingBack supports one account.`,
    );
  }
}

/** Leaves an existing subscription alone, because subscribing again would replace its fields. */
export async function ensureSubscribed(client: InstagramClient, igUserId: string): Promise<void> {
  const isComplete = (fields: string[]) =>
    REQUIRED_WEBHOOK_FIELDS.every((field) => fields.includes(field));
  const current = await client.listSubscribedFields(igUserId);
  if (isComplete(current)) return;

  await client.subscribe(igUserId, [...new Set([...current, ...REQUIRED_WEBHOOK_FIELDS])]);
  if (!isComplete(await client.listSubscribedFields(igUserId))) {
    throw new ApiError("INSTAGRAM_ERROR", "Instagram did not turn on message events. Try again.");
  }
}

async function saveAccount(
  account: { id: string; username: string },
  token: string,
): Promise<ConnectedAccount> {
  const now = new Date();
  const values = {
    username: account.username,
    status: "CONNECTED" as const,
    tokenEncrypted: encryptSecret(token),
    tokenIssuedAt: now,
    tokenExpiresAt: null, // Unified Login system-user tokens do not expire (D32).
    tokenCheckedAt: now,
    tokenCheckError: null,
  };
  return db().instagramAccount.upsert({
    where: { igUserId: account.id },
    create: { igUserId: account.id, ...values },
    update: values,
    select: { igUserId: true, username: true, tokenExpiresAt: true },
  });
}
