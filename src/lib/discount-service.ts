import "server-only";
import { DiscountStatus, Role, UnitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dispatchPendingWebhooks, queueWebhook } from "@/lib/webhooks";
import { discountRequestStatus, isDiscountReason } from "@/lib/discount-policy";

export async function createDiscountRequest(input: { projectId: string; unitId: string; requesterId: string; discountPercent: number; reason: string }) {
  const reason = input.reason.trim();
  if (!input.projectId || !input.unitId || !isDiscountReason(reason) || !Number.isFinite(input.discountPercent) || input.discountPercent <= 0 || input.discountPercent > 100) throw new Error("Choose a unit, a listed discount reason and a valid discount percentage.");
  const [unit, requester] = await Promise.all([
    prisma.unit.findFirst({ where: { id: input.unitId, projectId: input.projectId, project: { active: true }, status: UnitStatus.AVAILABLE, releasePhase: { is: { released: true } } }, include: { project: true, tower: true } }),
    prisma.user.findFirst({ where: { id: input.requesterId, role: Role.SALES_REPRESENTATIVE, active: true, projectAssignments: { some: { projectId: input.projectId } } }, select: { id: true, approvalLimitPercent: true } }),
  ]);
  if (!unit || !requester) throw new Error("Discount requests are limited to assigned representatives and their released, available units.");
  const limit = requester.approvalLimitPercent?.toNumber() ?? 0;
  const status = discountRequestStatus(input.discountPercent, limit);
  const decisionComment = status === DiscountStatus.APPROVED
    ? "Approved automatically within the representative's configured authority."
    : "Awaiting manager review.";
  const record = await prisma.$transaction(async (tx) => {
    const created = await tx.discountRequest.create({ data: { requesterId: input.requesterId, projectId: input.projectId, unitId: unit.id, reason, discountPercent: input.discountPercent, unitPriceSnapshot: unit.currentPrice, status, decisionComment, ...(status === DiscountStatus.APPROVED ? { decidedAt: new Date() } : {}) } });
    await tx.activity.create({ data: { actorId: input.requesterId, projectId: input.projectId, type: "DISCOUNT", title: `${status === DiscountStatus.APPROVED ? "Discount approved within authority" : "Discount requested"} for ${unit.code}`, detail: created.id } });
    await queueWebhook(tx, status === DiscountStatus.APPROVED ? "discount.approved" : "discount.requested", {
      requestId: created.id, projectId: input.projectId, unitId: unit.id, unitCode: unit.code,
      requesterId: input.requesterId, decidedById: null, discountPercent: input.discountPercent, reason,
      ...(status === DiscountStatus.APPROVED ? { approvalType: "within_representative_authority", comment: decisionComment } : {}),
    });
    return created;
  });
  await dispatchPendingWebhooks();
  return record;
}

export async function decideDiscountRequest(input: { requestId: string; actorId: string; decision: "APPROVED" | "REJECTED"; comment: string }) {
  const comment = input.comment.trim();
  if (comment.length < 3 || comment.length > 1000) throw new Error("A decision comment of 3–1000 characters is required.");
  const [actor, request] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.actorId }, select: { id: true, role: true, active: true, approvalLimitPercent: true, projectAssignments: { select: { projectId: true } } } }),
    prisma.discountRequest.findUnique({ where: { id: input.requestId }, include: { unit: { select: { code: true } } } }),
  ]);
  if (!actor?.active || (actor.role !== Role.SALES_MANAGER && actor.role !== Role.ADMINISTRATOR)) throw new Error("Manager or administrator access required.");
  if (!request || request.status !== DiscountStatus.PENDING) throw new Error("Request is missing or already decided.");
  if (request.requesterId === actor.id) throw new Error("You cannot decide your own request.");
  if (actor.role === Role.SALES_MANAGER) {
    if (!actor.projectAssignments.some((assignment) => assignment.projectId === request.projectId)) throw new Error("You may review requests only for managed projects.");
    if (!actor.approvalLimitPercent || request.discountPercent.greaterThan(actor.approvalLimitPercent)) throw new Error("This request exceeds your approval authority and is escalated to an administrator.");
  }
  const status = input.decision === "APPROVED" ? DiscountStatus.APPROVED : DiscountStatus.REJECTED;
  await prisma.$transaction(async (tx) => {
    const changed = await tx.discountRequest.updateMany({ where: { id: request.id, status: DiscountStatus.PENDING }, data: { status, decisionComment: comment, decidedById: actor.id, decidedAt: new Date() } });
    if (!changed.count) throw new Error("The request was already decided.");
    await tx.activity.create({ data: { actorId: actor.id, projectId: request.projectId, type: "DISCOUNT", title: `Discount ${input.decision.toLowerCase()}`, detail: request.id } });
    await queueWebhook(tx, `discount.${input.decision.toLowerCase()}`, { requestId: request.id, projectId: request.projectId, unitId: request.unitId, unitCode: request.unit?.code ?? null, requesterId: request.requesterId, decidedById: actor.id, discountPercent: request.discountPercent.toNumber(), reason: request.reason, comment });
  });
  await dispatchPendingWebhooks();
}
