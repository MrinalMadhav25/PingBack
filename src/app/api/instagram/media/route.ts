import { ApiError } from "@/lib/api-error";
import { adminRoute, ok } from "@/lib/api";
import { InstagramError } from "@/lib/instagram/errors";
import { requireAccount } from "@/lib/services/accounts";
import { listMedia } from "@/lib/services/media";

export const GET = adminRoute(async (request) => {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return ok(await listMedia(await requireAccount(), refresh));
  } catch (error) {
    if (error instanceof InstagramError) throw new ApiError("INSTAGRAM_ERROR", error.message);
    throw error;
  }
});
