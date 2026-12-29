import "server-only";
import { ZodError, type z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { ApiError } from "@/lib/api-error";
import { env } from "@/lib/env";
import { errorText } from "@/lib/error-text";

export function ok(data: unknown, status = 200): Response {
  return Response.json({ data }, { status });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    const { code, message, fields, details } = error;
    return Response.json({ error: { code, message, fields, details } }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "body"] ??= issue.message;
    return Response.json(
      { error: { code: "VALIDATION", message: "Check the highlighted fields.", fields } },
      { status: 422 },
    );
  }
  console.error("api: unexpected error", errorText(error));
  return Response.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError("VALIDATION", "The request body must be JSON.");
  }
  return schema.parse(body);
}

function assertSameOrigin(request: Request): void {
  if (request.method === "GET" || request.method === "HEAD") return;
  if (request.headers.get("origin") !== env().APP_URL) {
    throw new ApiError("FORBIDDEN", "This request came from another site.");
  }
}

/** Wraps every admin route: checks the origin and the login, and formats errors. */
export function adminRoute<Context>(
  handler: (request: Request, context: Context) => Promise<Response>,
): (request: Request, context: Context) => Promise<Response> {
  return async (request, context) => {
    try {
      // The login check reads cookies first, which also keeps the route out of the build.
      await requireAdmin();
      assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      rethrowNextSignals(error);
      return errorResponse(error);
    }
  };
}

/** Next.js stops a prerender by throwing. Those errors carry a digest and must pass through. */
export function rethrowNextSignals(error: unknown): void {
  if (typeof error === "object" && error !== null && "digest" in error) throw error;
}
