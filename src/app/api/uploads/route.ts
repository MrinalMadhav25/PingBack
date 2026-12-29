import { adminRoute, ok, readJson } from "@/lib/api";
import { uploadInput } from "@/lib/post-rules";
import { startUpload } from "@/lib/services/uploads";

export const POST = adminRoute(async (request) => ok(await startUpload(await readJson(request, uploadInput)), 201));
