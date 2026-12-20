import { expireHolds, externalUnit } from "@/lib/holds";
import { normalizePhone } from "@/lib/sales-policy";
import { BookingStatus, Role, UnitStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { createBookingRecord, BookingConflictError } from "@/lib/booking-service";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { prisma } from "@/lib/prisma";
import { getVisibleBookings } from "@/lib/portfolio-data";
import { PAYMENT_PLANS } from "@/lib/payment-plans";

export async function POST(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  let input: Record<string, unknown>;
  try { input = await request.json(); } catch { return Response.json({ error: "Expected a JSON request body." }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return Response.json({ error: "Expected an object." }, { status: 400 });
  const external = input.unitCode !== undefined;
  const phone = normalizePhone(input.phone ?? input.buyerPhone);
  if ((external || input.phone != null || input.buyerPhone != null) && !phone)
    return Response.json({ error: "Invalid buyer phone." }, { status: 400 });
  await expireHolds();
  let projectId = typeof input.projectId === "string" ? input.projectId : "";
  let unitId = typeof input.unitId === "string" ? input.unitId : "";
  let representativeId = typeof input.representativeId === "string" ? input.representativeId : "";
  if (external) {
    if (typeof input.unitCode !== "string" || !input.unitCode.trim() || unitId)
      return Response.json({ error: "Supply unitCode without unitId." }, { status: 400 });
    const match = await externalUnit(input.unitCode.trim(), projectId || undefined);
    if (!match) return Response.json({ error: "Unit unavailable or ambiguous. Check projectId." }, { status: 409 });
    projectId = match.projectId;
    unitId = match.id;
    const assigned = await prisma.user.findFirst({
      where: { role: Role.SALES_REPRESENTATIVE, active: true, projectAssignments: { some: { projectId } },
        ...(process.env.AURUM_INTEGRATION_REP_ID ? { id: process.env.AURUM_INTEGRATION_REP_ID } : {}) },
      orderBy: { id: "asc" }, select: { id: true },
    });
    representativeId = assigned?.id ?? "";
  }
  const buyerName = typeof input.buyerName === "string" ? input.buyerName.trim() : external ? "External buyer" : "";
  if (!projectId || !unitId || !representativeId || buyerName.length < 2) return Response.json({ error: "projectId, unitId, representativeId, and buyerName are required." }, { status: 400 });
  const [unit, rep] = await Promise.all([
    prisma.unit.findFirst({ where: { id: unitId, projectId, project: { active: true }, status: external ? { in: [UnitStatus.ON_HOLD, UnitStatus.AVAILABLE] } : UnitStatus.AVAILABLE, releasePhase: { is: { released: true } } }, select: { id: true } }),
    prisma.user.findFirst({ where: { id: representativeId, role: Role.SALES_REPRESENTATIVE, active: true, projectAssignments: { some: { projectId } } }, select: { id: true } }),
  ]);
  if (!unit || !rep) return Response.json({ error: "The unit is unavailable or the representative is not assigned to this project." }, { status: 409 });
  const discountPercent = input.discountPercent === undefined ? 0 : typeof input.discountPercent === "number" ? input.discountPercent : NaN;
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) return Response.json({ error: "discountPercent must be between 0 and 100." }, { status: 400 });
  const discountRequestId = typeof input.discountRequestId === "string" ? input.discountRequestId : null;
  let discountReason: string | null = null;
  if (discountRequestId) {
    const approved = await prisma.discountRequest.findFirst({ where: { id: discountRequestId, projectId, unitId, requesterId: representativeId, status: "APPROVED" }, select: { discountPercent: true, reason: true } });
    if (!approved || approved.discountPercent.toNumber() !== discountPercent) return Response.json({ error: "Only a matching approved discount request may be applied." }, { status: 400 });
    discountReason = approved.reason;
  } else if (discountPercent > 0) return Response.json({ error: "A discount request ID is required for a non-zero discount." }, { status: 400 });
  const paymentPlan = typeof input.paymentPlan === "string" ? input.paymentPlan : "CONSTRUCTION_LINKED";
  if (!Object.hasOwn(PAYMENT_PLANS, paymentPlan)) return Response.json({ error: "paymentPlan must be CONSTRUCTION_LINKED, FLEXI, or DOWN_PAYMENT." }, { status: 400 });
  try {
    const booking = await createBookingRecord({ projectId, unitId, representativeId, buyerName, buyerEmail: typeof input.buyerEmail === "string" ? input.buyerEmail : null, buyerPhone: phone, external, coApplicantName: typeof input.coApplicantName === "string" ? input.coApplicantName : null, discountPercent, discountReason, paymentPlan });
    for (const path of ["/bookings", "/inventory", "/overview", "/reports", "/projects", "/release-plan", "/discounts", "/pricing"]) revalidatePath(path);
    return Response.json({ data: booking }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof BookingConflictError) return Response.json({ error: error.message }, { status: 409 });
    throw error;
  }
}

export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  if (status && status !== "CONFIRMED" && status !== "CANCELLED") return Response.json({ error: "status must be CONFIRMED or CANCELLED." }, { status: 400 });
  const bookings = await getVisibleBookings({ id: "integration", role: Role.ADMINISTRATOR, projectAssignments: [] }, { ...(params.get("projectId") ? { projectId: params.get("projectId")! } : {}), ...(status ? { status: status as BookingStatus } : {}) });
  return Response.json({ data: bookings }, { headers: { "Cache-Control": "private, no-store" } });
}
