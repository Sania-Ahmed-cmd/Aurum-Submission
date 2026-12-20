import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { decideDiscountRequest } from "@/lib/discount-service";

export async function POST(request: Request, { params }: RouteContext<"/api/v1/discount-requests/[id]/decision">) {
  if (!integrationAuthorized(request)) return integrationDenied();
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return Response.json({ error: "Expected a JSON request body." }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Expected an object." }, { status: 400 });
  const { id } = await params;
  const actorId = typeof input.actorId === "string" ? input.actorId : "";
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  const decision = input.decision;
  if (!actorId || comment.length < 3 || comment.length > 1000 || (decision !== "APPROVED" && decision !== "REJECTED")) {
    return Response.json({ error: "actorId, a decision comment and APPROVED or REJECTED are required." }, { status: 400 });
  }
  try {
    await decideDiscountRequest({ requestId: id, actorId, decision, comment });
    return Response.json({ data: { requestId: id, status: decision } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Discount decision failed." }, { status: 409 });
  }
}
