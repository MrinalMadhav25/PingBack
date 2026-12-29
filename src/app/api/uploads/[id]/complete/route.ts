import { adminRoute, ok, readJson } from "@/lib/api";
import { uploadDetails } from "@/lib/post-rules";
import { completeUpload } from "@/lib/services/uploads";

type Context = { params: Promise<{ id: string }> };

export const POST = adminRoute<Context>(async (request, { params }) =>
  ok(await completeUpload((await params).id, await readJson(request, uploadDetails))),
);
