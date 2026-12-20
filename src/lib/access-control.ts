import "server-only";
import { AssignmentRole, DiscountStatus, Role, UnitStatus } from "@prisma/client";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";

export async function assertProjectAccess(projectId: string) {
  const user = await requireUser();
  if (user.role === Role.ADMINISTRATOR) return user;
  const assignmentRole = user.role === Role.SALES_MANAGER ? AssignmentRole.MANAGER : AssignmentRole.REPRESENTATIVE;
  const assignment = await prisma.projectAssignment.findUnique({
    where: { userId_projectId_role: { userId: user.id, projectId, role: assignmentRole } },
    select: { id: true },
  });
  if (!assignment) notFound();
  return user;
}

export async function listVisibleUnits(projectId: string) {
  const user = await assertProjectAccess(projectId);
  return prisma.unit.findMany({
    where: {
      projectId,
      ...(user.role === Role.SALES_REPRESENTATIVE ? { status: UnitStatus.AVAILABLE, releasePhase: { released: true } } : {}),
    },
    include: { releasePhase: true, project: true },
  });
}

export async function assertCanBookUnit(projectId: string, unitId: string) {
  const user = await requireUser();
  if (user.role !== Role.SALES_REPRESENTATIVE) throw new Error("Only sales representatives can book units.");
  await assertProjectAccess(projectId);
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, projectId, status: UnitStatus.AVAILABLE, releasePhase: { released: true } },
    select: { id: true, code: true },
  });
  if (!unit) throw new Error("This unit is not available for booking.");
  return { user, unit };
}

export async function assertCanSubmitDiscount(projectId: string, unitId: string, reason: string, discountPercent: number) {
  const user = await requireUser();
  if (user.role !== Role.SALES_REPRESENTATIVE) throw new Error("Only sales representatives can request discounts.");
  if (reason.trim().length < 5 || reason.trim().length > 1000) throw new Error("A reason between 5 and 1000 characters is required.");
  if (!Number.isFinite(discountPercent) || discountPercent <= 0 || discountPercent > 100) throw new Error("Enter a valid discount percentage.");
  await assertProjectAccess(projectId);
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, projectId, status: UnitStatus.AVAILABLE, releasePhase: { released: true } },
    select: { id: true, basePrice: true },
  });
  if (!unit) throw new Error("This unit is not available for discount requests.");
  return { user, unit, reason: reason.trim(), discountPercent };
}

export async function assertCanDecideDiscount(requestId: string, comment: string) {
  const user = await requireUser();
  if (user.role !== Role.SALES_MANAGER && user.role !== Role.ADMINISTRATOR) throw new Error("Forbidden");
  if (comment.trim().length < 3) throw new Error("A decision comment is required.");
  const request = await prisma.discountRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Discount request not found.");
  if (request.status !== DiscountStatus.PENDING) throw new Error("This discount request has already been decided.");
  if (request.requesterId === user.id) throw new Error("You cannot approve your own discount request.");
  await assertProjectAccess(request.projectId);
  if (user.role === Role.SALES_MANAGER && (!user.approvalLimitPercent || request.discountPercent.greaterThan(user.approvalLimitPercent))) {
    throw new Error("This request exceeds your approval limit.");
  }
  return { user, request, comment: comment.trim() };
}
