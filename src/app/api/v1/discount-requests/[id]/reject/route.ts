import { getCurrentUser } from "@/lib/auth";
import { apiError, apiSuccess } from "@/lib/api-response";
import { decideDiscountRequest } from "@/lib/discount-service";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return apiError("UNAUTHENTICATED", "A signed-in manager or administrator session is required.", 401);
  let body: unknown;
  try { body = await request.json(); } catch { return apiError("INVALID_JSON", "Expected a JSON request body.", 400); }
  const comment = body && typeof body === "object" && "comment" in body && typeof body.comment === "string" ? body.comment : "";
  const { id } = await params;
  try { await decideDiscountRequest({ requestId: id, actorId: actor.id, decision: "REJECTED", comment }); return apiSuccess({ requestId: id, status: "REJECTED" }); }
  catch (error) { return apiError("DISCOUNT_DECISION_REJECTED", error instanceof Error ? error.message : "Discount decision failed.", 403); }
}
