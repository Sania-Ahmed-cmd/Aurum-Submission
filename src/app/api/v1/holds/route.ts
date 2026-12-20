import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { expireHolds, externalUnit, placeHold } from "@/lib/holds";
import { normalizePhone } from "@/lib/sales-policy";

export async function POST(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  const input = await request.json().catch(() => null);
  const phone = normalizePhone(input?.phone ?? input?.buyerPhone);
  if (!phone || typeof input?.unitCode !== "string" || !input.unitCode.trim() ||
      (input.projectId !== undefined && typeof input.projectId !== "string")) {
    return Response.json({ error: "Provide unitCode and a valid phone." }, { status: 400 });
  }
  await expireHolds();
  const unit = await externalUnit(input.unitCode.trim(), input.projectId);
  const data = unit && await placeHold(unit, phone);
  if (!data) return Response.json({ error: "Unit unavailable or ambiguous. Check projectId." }, { status: 409 });
  return Response.json({ data }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  return Response.json({ data: { expired: await expireHolds() } });
}
