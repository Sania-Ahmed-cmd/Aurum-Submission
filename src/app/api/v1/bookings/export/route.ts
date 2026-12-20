import { BookingStatus } from "@prisma/client";
import { Role } from "@prisma/client";
import { getVisibleBookings } from "@/lib/portfolio-data";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";

const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  if (status && !Object.values(BookingStatus).includes(status as BookingStatus)) return Response.json({ error: "Unknown booking status." }, { status: 400 });
  const projectId = params.get("projectId");
  const bookings = await getVisibleBookings({ id: "integration", role: Role.ADMINISTRATOR, projectAssignments: [] }, { ...(projectId ? { projectId } : {}), ...(params.get("status") ? { status: params.get("status") as BookingStatus } : {}) });
  const rows = [["date", "reference", "project", "unit", "tower", "buyer", "representative", "status", "listPrice", "realisedPrice", "discountPercent", "paymentPlan"], ...bookings.map((booking) => [booking.bookedAt.toISOString(), booking.reference, booking.project.name, booking.unit.code, booking.unit.tower?.name ?? "", booking.applicants.find((applicant) => applicant.isPrimary)?.name ?? "", booking.representative.name, booking.status, booking.listPrice.toString(), booking.realisedPrice.toString(), booking.approvedDiscountPercent.toString(), booking.paymentPlan])];
  return new Response(rows.map((row) => row.map(cell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=aurum-bookings.csv", "Cache-Control": "private, no-store" } });
}
