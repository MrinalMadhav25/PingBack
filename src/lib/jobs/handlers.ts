import "server-only";
import type { JobHandlers } from "@/lib/jobs/types";

/** Job type to handler. Phases 2 to 7 add theirs here. Types without a handler stay queued. */
export const handlers: JobHandlers = {};
