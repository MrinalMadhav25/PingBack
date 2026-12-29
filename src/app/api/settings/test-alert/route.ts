import { adminRoute, ok } from "@/lib/api";
import { sendTestAlert } from "@/lib/services/alerts";

export const POST = adminRoute(async () => {
  await sendTestAlert();
  return ok({ sent: true });
});
