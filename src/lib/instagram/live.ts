import "server-only";
import { InstagramError, toInstagramError } from "@/lib/instagram/errors";
import type {
  InstagramAccountRef,
  InstagramClient,
  InstagramComment,
  InstagramMediaItem,
  InstagramMessage,
  InstagramUsage,
} from "@/lib/instagram/types";

const TIMEOUT_MS = 10_000;
const MEDIA_FIELDS =
  "id,media_type,media_product_type,caption,permalink,thumbnail_url,media_url,timestamp,comments_count";
const COMMENT_FIELDS = "id,text,timestamp,username,from,parent_id";

type Params = Record<string, unknown>;

type RawMedia = {
  id: string;
  media_type?: string;
  media_product_type?: string;
  caption?: string;
  permalink?: string;
  thumbnail_url?: string;
  media_url?: string;
  timestamp: string;
  comments_count?: number;
};
type RawComment = {
  id: string;
  text?: string;
  timestamp: string;
  username?: string;
  from?: { id?: string; username?: string };
  parent_id?: string;
};
type Page<T> = { data?: T[]; paging?: { next?: string; cursors?: { after?: string } } };
type RawChat = {
  participants?: { data?: { id: string }[] };
  messages?: { data?: { id: string; message?: string; created_time: string; from?: { id?: string } }[] };
};

function toMedia(raw: RawMedia): InstagramMediaItem {
  const isVideo = raw.media_type === "VIDEO";
  return {
    id: raw.id,
    mediaType: raw.media_product_type === "REELS" ? "REEL" : (raw.media_type ?? "UNKNOWN"),
    caption: raw.caption ?? null,
    permalink: raw.permalink ?? null,
    thumbnailUrl: raw.thumbnail_url ?? (isVideo ? null : (raw.media_url ?? null)),
    postedAt: new Date(raw.timestamp),
    commentsCount: raw.comments_count ?? 0,
  };
}

function toComment(raw: RawComment): InstagramComment {
  return {
    id: raw.id,
    text: raw.text ?? "",
    at: new Date(raw.timestamp),
    fromId: raw.from?.id ?? null,
    username: raw.from?.username ?? raw.username ?? null,
    parentId: raw.parent_id ?? null,
  };
}

type UsageEntry = {
  call_count?: number;
  total_cputime?: number;
  total_time?: number;
  estimated_time_to_regain_access?: number;
};

/** Reads the highest percentage and the longest wait, which Instagram gives in minutes. */
export function parseUsage(header: string | null): { percent: number; waitSeconds: number } {
  try {
    const entries = Object.values(JSON.parse(header ?? "{}") as Record<string, UsageEntry[]>).flat();
    const highest = (pick: (entry: UsageEntry) => (number | undefined)[]) =>
      Math.max(0, ...entries.flatMap(pick).map((value) => value ?? 0));
    return {
      percent: highest((entry) => [entry.call_count, entry.total_cputime, entry.total_time]),
      waitSeconds: highest((entry) => [entry.estimated_time_to_regain_access]) * 60,
    };
  } catch {
    return { percent: 0, waitSeconds: 0 };
  }
}

export class LiveInstagramClient implements InstagramClient {
  usage: InstagramUsage = { percent: 0 };
  private readonly base: string;

  constructor(
    private readonly token: string,
    apiVersion: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.base = `https://graph.facebook.com/${apiVersion}`;
  }

  async listAccounts(): Promise<InstagramAccountRef[]> {
    const body = await this.call<{ data?: InstagramAccountRef[] }>("GET", "me/assigned_instagram_accounts", {
      fields: "id,username",
    });
    return (body.data ?? []).map(({ id, username }) => ({ id, username }));
  }

  async listGrantedPermissions(): Promise<string[]> {
    const body = await this.call<{ data?: { permission: string; status: string }[] }>("GET", "me/permissions");
    return (body.data ?? []).filter((item) => item.status === "granted").map((item) => item.permission);
  }

  async listSubscribedFields(accountId: string): Promise<string[]> {
    const body = await this.call<{ data?: { subscribed_fields?: string[] }[] }>(
      "GET",
      `${accountId}/subscribed_apps`,
    );
    return (body.data ?? []).flatMap((app) => app.subscribed_fields ?? []);
  }

  async subscribe(accountId: string, fields: readonly string[]): Promise<void> {
    await this.call("POST", `${accountId}/subscribed_apps`, { subscribed_fields: fields.join(",") });
  }

  async listMedia(accountId: string, limit: number): Promise<InstagramMediaItem[]> {
    const body = await this.call<Page<RawMedia>>("GET", `${accountId}/media`, { fields: MEDIA_FIELDS, limit });
    return (body.data ?? []).map(toMedia);
  }

  async getMedia(mediaId: string): Promise<InstagramMediaItem> {
    return toMedia(await this.call<RawMedia>("GET", mediaId, { fields: MEDIA_FIELDS }));
  }

  async listComments(mediaId: string, after?: string) {
    const body = await this.call<Page<RawComment>>("GET", `${mediaId}/comments`, {
      fields: COMMENT_FIELDS,
      limit: 50,
      ...(after && { after }),
    });
    return {
      comments: (body.data ?? []).map(toComment),
      next: body.paging?.next ? (body.paging.cursors?.after ?? null) : null,
    };
  }

  async listReplies(commentId: string): Promise<InstagramComment[]> {
    const body = await this.call<Page<RawComment>>("GET", `${commentId}/replies`, {
      fields: "id,text,timestamp,username,from",
      limit: 50,
    });
    return (body.data ?? []).map(toComment);
  }

  async replyToComment(commentId: string, text: string): Promise<string> {
    return (await this.call<{ id: string }>("POST", `${commentId}/replies`, { message: text })).id;
  }

  async sendPrivateReply(accountId: string, commentId: string, text: string) {
    const body = await this.call<{ recipient_id?: string; message_id?: string }>("POST", `${accountId}/messages`, {
      recipient: { comment_id: commentId },
      message: { text },
    });
    return { recipientId: body.recipient_id ?? null, messageId: body.message_id ?? null };
  }

  async listRecentMessages(accountId: string, userId: string): Promise<InstagramMessage[] | null> {
    // The user_id filter of this call is ignored by Instagram, so match the participants here.
    const body = await this.call<Page<RawChat>>("GET", `${accountId}/conversations`, {
      platform: "instagram",
      fields: "participants,messages.limit(10){id,message,from,created_time}",
      limit: 10,
    });
    const chat = body.data?.find((item) => item.participants?.data?.some((person) => person.id === userId));
    if (!chat) return null;
    return (chat.messages?.data ?? []).map((message) => ({
      id: message.id,
      text: message.message ?? "",
      at: new Date(message.created_time),
      fromId: message.from?.id ?? null,
    }));
  }

  private async call<T>(method: "GET" | "POST", path: string, params: Params = {}): Promise<T> {
    const url = new URL(`${this.base}/${path}`);
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}` };
    let requestBody: string | undefined;
    if (method === "GET") {
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    } else {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(params);
    }

    let response: Response;
    let body: unknown;
    try {
      response = await this.fetchFn(url, {
        method,
        headers,
        body: requestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await response.json();
    } catch {
      // Timeout, lost connection, or an answer that is not JSON.
      throw new InstagramError("unknown", "Instagram did not give a clear answer. Try again shortly.");
    }
    const { percent, waitSeconds } = parseUsage(response.headers.get("x-business-use-case-usage"));
    this.usage = { percent };
    if (!response.ok) throw toInstagramError(response.status, body, waitSeconds || undefined);
    return body as T;
  }
}
