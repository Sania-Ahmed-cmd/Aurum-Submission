import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { dispatchPendingWebhooks } from "@/lib/webhooks";

export async function POST(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  return Response.json(await dispatchPendingWebhooks(25), { headers: { "Cache-Control": "no-store" } });
}
