/** An error as text that may be saved or logged. Database errors can quote customer data, so only their code is kept. */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown error";
  if (error.name.startsWith("PrismaClient")) {
    const { code } = error as { code?: unknown };
    return `Database error (${typeof code === "string" ? code : error.name})`;
  }
  return error.message.slice(0, 500);
}
