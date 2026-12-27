export type Turn = { role: "customer" | "business"; text: string };
export type LlmResult = { json: unknown; model: string; latencyMs: number };

export interface LlmProvider {
  readonly name: string;
  /** Answers with JSON that should match the schema. The caller still validates it. */
  generate(input: { system: string; turns: Turn[]; schema: Record<string, unknown> }): Promise<LlmResult>;
}

/**
 * - rate_limit, timeout, unavailable: may work later.
 * - bad_output: an answer came, but it is not usable.
 * - config: wrong key or model. Only the owner can fix it.
 */
export type LlmErrorKind = "rate_limit" | "timeout" | "unavailable" | "bad_output" | "config";

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "LlmError";
  }
}
