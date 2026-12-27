import "server-only";
import { env } from "@/lib/env";
import { LiveInstagramClient } from "@/lib/instagram/live";
import { MockInstagramClient } from "@/lib/instagram/mock";
import type { InstagramClient } from "@/lib/instagram/types";

export function createInstagramClient(token: string): InstagramClient {
  const { INSTAGRAM_MODE, IG_API_VERSION } = env();
  return INSTAGRAM_MODE === "live"
    ? new LiveInstagramClient(token, IG_API_VERSION)
    : new MockInstagramClient(token);
}
