import "server-only";
import { InstagramError, toInstagramError } from "@/lib/instagram/errors";
import type { InstagramAccountRef, InstagramClient } from "@/lib/instagram/types";

const TIMEOUT_MS = 15_000;

type Params = Record<string, unknown>;

export class LiveInstagramClient implements InstagramClient {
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
    if (!response.ok) throw toInstagramError(response.status, body);
    return body as T;
  }
}
