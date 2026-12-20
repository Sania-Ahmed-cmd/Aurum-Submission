import "server-only";
import { consumeHold } from "@/lib/holds";
import { randomUUID } from "node:crypto";
import { BookingStatus, Prisma, UnitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getPaymentPlan } from "@/lib/payment-plans";
import { dispatchPendingWebhooks, queueWebhook } from "@/lib/webhooks";
import { calculateUnitPrice } from "@/lib/pricing";
import { moveReservedPremiumUnits } from "@/lib/release-service";

export class BookingConflictError extends Error {
  constructor(message = "This unit is no longer available. Refresh and choose another unit.") {
    super(message);
    this.name = "BookingConflictError";
  }
}

export async function createBookingRecord(input: {
  projectId: string;
  unitId: string;
  representativeId: string;
  buyerName: string;
  buyerEmail: string | null;
  buyerPhone: string | null;
  coApplicantName: string | null;
  discountPercent: number;
  discountReason: string | null;
  paymentPlan?: string;
  external?: boolean;
}) {
  const reference = `AG-${randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
  const paymentPlan = getPaymentPlan(input.paymentPlan);
  try {
    const booking = await prisma.$transaction(async (tx) => {
      const held = input.external && input.buyerPhone && await consumeHold(tx, input.unitId, input.buyerPhone);
      const previous = held ? UnitStatus.ON_HOLD : UnitStatus.AVAILABLE;
      const claim = await tx.unit.updateMany({
        where: {
          id: input.unitId,
          projectId: input.projectId,
          status: previous,
          project: { active: true },
          releasePhase: { is: { released: true } },
        },
          data: { status: UnitStatus.BOOKED },
      });
      if (claim.count !== 1) throw new BookingConflictError();

      const unit = await tx.unit.findUnique({ where: { id: input.unitId }, select: { code: true, currentPrice: true, towerId: true, releasePhaseId: true } });
      if (!unit) throw new BookingConflictError();
      const listPrice = unit.currentPrice.toNumber();
      const realisedPrice = Math.round(listPrice * (1 - input.discountPercent / 100) * 100) / 100;
      const booking = await tx.booking.create({
        data: {
          reference,
          projectId: input.projectId,
          unitId: input.unitId,
          representativeId: input.representativeId,
          listPrice,
          approvedDiscountPercent: input.discountPercent,
          realisedPrice,
          discountReason: input.discountReason,
          paymentPlan: input.paymentPlan ?? "CONSTRUCTION_LINKED",
          status: BookingStatus.CONFIRMED,
          applicants: { create: [
            { name: input.buyerName, email: input.buyerEmail, phone: input.buyerPhone, isPrimary: true },
            ...(input.coApplicantName ? [{ name: input.coApplicantName, isPrimary: false }] : []),
          ] },
          paymentMilestones: { create: paymentPlan.milestones.map((milestone) => ({ ...milestone })) },
        },
        select: { id: true, reference: true, listPrice: true, realisedPrice: true },
      });
      await tx.activity.create({ data: { actorId: input.representativeId, projectId: input.projectId, type: "UNIT_STATUS", title: `Unit ${unit.code} status changed`, detail: `${previous} → Booked · ${booking.reference}` } });
      await tx.activity.create({ data: { actorId: input.representativeId, projectId: input.projectId, type: "BOOKING", title: `Unit ${unit.code} booked`, detail: booking.reference } });
      await queueWebhook(tx, "booking.created", { bookingId: booking.id, reference: booking.reference, projectId: input.projectId, unitId: input.unitId, unitCode: unit.code, representativeId: input.representativeId, listPrice, realisedPrice, paymentPlan: input.paymentPlan ?? "CONSTRUCTION_LINKED" });
      await queueWebhook(tx, "unit.status_changed", { unitId: input.unitId, unitCode: unit.code, projectId: input.projectId, from: previous, to: UnitStatus.BOOKED, bookingReference: booking.reference });
      await applyBookingPriceLadder(tx, { projectId: input.projectId, towerId: unit.towerId, actorId: input.representativeId });
      await openNextReleasePhase(tx, { projectId: input.projectId, phaseId: unit.releasePhaseId, actorId: input.representativeId });
      return booking;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await dispatchPendingWebhooks();
    return booking;
  } catch (error) {
    if (error instanceof BookingConflictError) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2034")) throw new BookingConflictError();
    throw error;
  }
}

async function applyBookingPriceLadder(tx: Prisma.TransactionClient, input: { projectId: string; towerId: string | null; actorId: string }) {
  if (!input.towerId) return;
  const rule = await tx.pricingRule.findFirst({ where: { projectId: input.projectId, towerId: input.towerId } })
    ?? await tx.pricingRule.findFirst({ where: { projectId: input.projectId, towerId: null } });
  if (!rule || rule.bookingsPerIncrease < 1) return;
  const confirmedCount = await tx.booking.count({ where: { projectId: input.projectId, status: BookingStatus.CONFIRMED, unit: { towerId: input.towerId } } });
  if (confirmedCount === 0 || confirmedCount % rule.bookingsPerIncrease !== 0) return;
  const steps = Math.floor(confirmedCount / rule.bookingsPerIncrease);
  const units = await tx.unit.findMany({ where: { projectId: input.projectId, towerId: input.towerId, status: { in: [UnitStatus.AVAILABLE, UnitStatus.ON_HOLD] } }, select: { id: true, code: true, areaSqFt: true, floor: true, view: true, isCorner: true, towerId: true, currentPrice: true } });
  for (const unit of units) {
    const nextPrice = calculateUnitPrice(rule, unit, steps);
    if (nextPrice === unit.currentPrice.toNumber()) continue;
    await tx.unit.update({ where: { id: unit.id }, data: { currentPrice: nextPrice } });
    await tx.unitPriceHistory.create({ data: { projectId: input.projectId, unitId: unit.id, changedById: input.actorId, oldPrice: unit.currentPrice, newPrice: nextPrice, reason: `Tower booking ladder step ${steps} after ${confirmedCount} confirmed bookings` } });
    await queueWebhook(tx, "price.changed", { projectId: input.projectId, unitId: unit.id, unitCode: unit.code, previousPrice: unit.currentPrice.toString(), currentPrice: nextPrice, reason: "Booking threshold price ladder" });
  }
}

async function openNextReleasePhase(tx: Prisma.TransactionClient, input: { projectId: string; phaseId: string | null; actorId: string }) {
  if (!input.phaseId) return;
  const current = await tx.releasePhase.findUnique({ where: { id: input.phaseId } });
  if (!current) return;
  const phases = await tx.releasePhase.findMany({ where: { projectId: current.projectId, towerId: current.towerId }, orderBy: [{ releaseDate: "asc" }, { name: "asc" }] });
  const currentIndex = phases.findIndex((phase) => phase.id === current.id);
  const next = phases[currentIndex + 1];
  if (next?.released || !next?.previousCompletionThreshold) return;
  const total = await tx.unit.count({ where: { releasePhaseId: current.id } });
  if (total === 0) return;
  const sold = await tx.booking.count({ where: { projectId: input.projectId, status: BookingStatus.CONFIRMED, unit: { releasePhaseId: current.id } } });
  if (sold / total * 100 < next.previousCompletionThreshold.toNumber()) return;
  const opened = await tx.releasePhase.updateMany({ where: { id: next.id, released: false }, data: { released: true, releasedAt: new Date() } });
  if (!opened.count) return;
  await tx.activity.create({ data: { actorId: input.actorId, projectId: input.projectId, type: "RELEASE", title: `${next.name} automatically opened`, detail: `${sold} of ${total} confirmed bookings reached the ${next.previousCompletionThreshold.toString()}% threshold` } });
  await queueWebhook(tx, "release.phase_opened", { projectId: input.projectId, phaseId: next.id, phaseName: next.name, releasedAt: new Date().toISOString(), sold, total });
  await moveReservedPremiumUnits(tx, next.id, input.actorId);
}

export async function cancelBookingRecord(bookingId: string, actorId: string) {
  const booking = await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { unit: { select: { id: true, code: true } } } });
    if (!booking || booking.status !== BookingStatus.CONFIRMED) throw new BookingConflictError("Only a confirmed booking can be cancelled.");
    const cancelled = await tx.booking.updateMany({ where: { id: booking.id, status: BookingStatus.CONFIRMED }, data: { status: BookingStatus.CANCELLED } });
    if (cancelled.count !== 1) throw new BookingConflictError("This booking was already cancelled.");
    const released = await tx.unit.updateMany({ where: { id: booking.unitId, status: UnitStatus.BOOKED }, data: { status: UnitStatus.AVAILABLE } });
    if (released.count !== 1) throw new BookingConflictError("The linked unit is not marked Booked. No changes were committed.");
    await tx.activity.createMany({ data: [
      { actorId, projectId: booking.projectId, type: "BOOKING", title: `Booking for ${booking.unit.code} cancelled`, detail: booking.reference },
      { actorId, projectId: booking.projectId, type: "UNIT_STATUS", title: `Unit ${booking.unit.code} status changed`, detail: `Booked → Available · ${booking.reference}` },
    ] });
    await queueWebhook(tx, "booking.cancelled", { bookingId: booking.id, reference: booking.reference, projectId: booking.projectId, unitId: booking.unitId, unitCode: booking.unit.code });
    await queueWebhook(tx, "unit.status_changed", { unitId: booking.unitId, unitCode: booking.unit.code, projectId: booking.projectId, from: UnitStatus.BOOKED, to: UnitStatus.AVAILABLE, bookingReference: booking.reference });
    return booking;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await dispatchPendingWebhooks();
  return booking;
}
