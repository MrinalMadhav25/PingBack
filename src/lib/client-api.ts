/** A server type as the browser receives it: dates arrive as text in JSON. */
export type Json<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Json<T[K]> } : T;

/** Browser helper for our own API. Throws ClientApiError with a message that can be shown. */
export class ClientApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly fields: Record<string, string> = {},
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  let body: { data?: T; error?: { code: string; message: string; fields?: Record<string, string>; details?: unknown } };
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    body = await response.json();
  } catch {
    throw new ClientApiError("Cannot reach PingBack. Check your connection.", "NETWORK");
  }
  // A full page load on purpose: it clears private data from memory once the login has expired.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (response.status === 401) window.location.assign("/login");
  if (!response.ok || body.error) {
    const error = body.error;
    throw new ClientApiError(
      error?.message ?? "Something went wrong.",
      error?.code ?? "INTERNAL",
      error?.fields,
      error?.details,
    );
  }
  return body.data as T;
}
