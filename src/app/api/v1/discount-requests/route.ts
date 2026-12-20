import { DiscountStatus } from "@prisma/client";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { createDiscountRequest } from "@/lib/discount-service";
import { isDiscountReason } from "@/lib/discount-policy";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  if (status && !Object.values(DiscountStatus).includes(status as DiscountStatus)) return Response.json({ error: "Unknown discount request status." }, { status: 400 });
  const requests = await prisma.discountRequest.findMany({ where: { ...(params.get("projectId") ? { projectId: params.get("projectId")! } : {}), ...(status ? { status: status as DiscountStatus } : {}) }, include: { unit: { select: { code: true, currentPrice: true } }, requester: { select: { id: true, name: true, role: true } }, decidedBy: { select: { id: true, name: true } } }, orderBy: { createdAt: "desc" } });
  return Response.json({ data: requests }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return Response.json({ error: "Expected a JSON request body." }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Expected an object." }, { status: 400 });
  const projectId = typeof input.projectId === "string" ? input.projectId : "";
  const unitId = typeof input.unitId === "string" ? input.unitId : "";
  const requesterId = typeof input.requesterId === "string" ? input.requesterId : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  const discountPercent = typeof input.discountPercent === "number" ? input.discountPercent : NaN;
  if (!projectId || !unitId || !requesterId || !isDiscountReason(reason) || !Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) return Response.json({ error: "Valid projectId, unitId, requesterId, discountPercent, and an allowed reason are required." }, { status: 400 });
  try {
    const created = await createDiscountRequest({ projectId, unitId, requesterId, discountPercent, reason });
    return Response.json({ data: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Discount request rejected." }, { status: 409 });
  }
}
