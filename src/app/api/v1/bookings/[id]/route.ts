import { prisma } from "@/lib/prisma";
import { integrationAuthorized } from "@/lib/integration-auth";
import { apiError, apiSuccess } from "@/lib/api-response";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!integrationAuthorized(request)) return apiError("UNAUTHORIZED", "A valid integration API key is required.", 401);
  const { id } = await params;
  const booking = await prisma.booking.findUnique({ where: { id }, select: { id: true, reference: true, projectId: true, unit: { select: { code: true } }, status: true, bookedAt: true, listPrice: true, approvedDiscountPercent: true, realisedPrice: true, paymentPlan: true } });
  if (!booking) return apiError("BOOKING_NOT_FOUND", "Booking was not found.", 404);
  return apiSuccess(booking);
}
