"use server";
import { normalizePhone } from "@/lib/sales-policy";

import "server-only";
import { AssignmentRole, DiscountStatus, Role, UnitStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertProjectAccess } from "@/lib/access-control";
import { requireUser } from "@/lib/auth";
import { cancelBookingRecord, createBookingRecord } from "@/lib/booking-service";
import { queueWebhook, dispatchPendingWebhooks } from "@/lib/webhooks";
import { PAYMENT_PLANS, type PaymentPlanKey } from "@/lib/payment-plans";
import { calculateUnitPrice } from "@/lib/pricing";
import { moveReservedPremiumUnits } from "@/lib/release-service";
import { createDiscountRequest, decideDiscountRequest } from "@/lib/discount-service";

const field = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const numberField = (data: FormData, key: string) => Number(field(data, key));
const refresh = (...paths: string[]) => paths.forEach((path) => revalidatePath(path));

export async function createProject(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Administrator access required.");
  const name = field(data, "name"), code = field(data, "code").toLowerCase(), location = field(data, "location");
  if (!name || !/^[a-z0-9-]{3,60}$/.test(code) || !location) throw new Error("Enter a project name, unique URL-safe code and location.");
  const project = await prisma.project.create({ data: { name, code, location, description: field(data, "description") || null } });
  await prisma.activity.create({ data: { actorId: user.id, projectId: project.id, type: "PROJECT", title: `Created ${project.name}` } });
  refresh("/projects", "/overview");
}

export async function assignProjectUser(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Administrator access required.");
  const projectId = field(data, "projectId"), userId = field(data, "userId"), role = field(data, "assignmentRole");
  const assignmentRole = role === "MANAGER" ? AssignmentRole.MANAGER : AssignmentRole.REPRESENTATIVE;
  if (!projectId || !userId) throw new Error("Choose a project and user.");
  await prisma.projectAssignment.upsert({ where: { userId_projectId_role: { userId, projectId, role: assignmentRole } }, update: {}, create: { userId, projectId, role: assignmentRole } });
  refresh("/projects");
}

export async function updateProject(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Administrator access required.");
  const id = field(data, "projectId"), name = field(data, "name"), location = field(data, "location");
  if (!id || !name || !location) throw new Error("Project name and location are required.");
  const active = field(data, "active") === "true";
  await prisma.project.update({ where: { id }, data: { name, location, description: field(data, "description") || null, active } });
  await prisma.activity.create({ data: { actorId: user.id, projectId: id, type: "PROJECT", title: `Updated ${name}` } });
  refresh("/projects", "/overview");
}

export async function createTower(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can manage towers.");
  const projectId = field(data, "projectId"), name = field(data, "name"), code = field(data, "code").toUpperCase();
  const floors = numberField(data, "floors"), unitsPerFloor = numberField(data, "unitsPerFloor");
  if (!projectId || !name || !/^[A-Z0-9]{2,8}$/.test(code) || !Number.isInteger(floors) || floors < 1 || floors > 80 || !Number.isInteger(unitsPerFloor) || unitsPerFloor < 1 || unitsPerFloor > 20) throw new Error("Enter a tower name/code and valid floor and unit counts.");
  await prisma.$transaction(async (tx) => {
    const tower = await tx.tower.create({ data: { projectId, name, code, floors, unitsPerFloor } });
    const releasePhase = await tx.releasePhase.findFirst({ where: { projectId, released: true, OR: [{ towerId: null }, { towerId: tower.id }] }, orderBy: { releasedAt: "desc" } })
      ?? await tx.releasePhase.create({ data: { projectId, towerId: tower.id, name: `${name} initial release`, released: true, releasedAt: new Date() } });
    const units = Array.from({ length: floors * unitsPerFloor }, (_, index) => {
      const floor = Math.floor(index / unitsPerFloor) + 1, position = index % unitsPerFloor + 1;
      const configuration = position % 3 === 0 ? "3 BHK" : "2 BHK";
      const areaSqFt = configuration === "3 BHK" ? 1190 : 840;
      const codeValue = `${code}-${String(floor).padStart(2,"0")}${String(position).padStart(2,"0")}`;
      const basePrice = areaSqFt * 27000;
      return { projectId, towerId: tower.id, releasePhaseId: releasePhase.id, code: codeValue, floor, configuration, areaSqFt, facing: ["North","East","South","West"][position % 4], view: position % 4 === 0 ? "City skyline" : "Garden", basePrice, currentPrice: basePrice };
    });
    await tx.unit.createMany({ data: units });
    await tx.activity.create({ data: { actorId: user.id, projectId, type: "PROJECT", title: `Created ${name} tower`, detail: `${units.length} initial units` } });
  });
  refresh("/projects", "/inventory", "/overview");
}

export async function savePricingRule(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can configure pricing.");
  const projectId = field(data, "projectId"), towerId = field(data, "towerId") || null;
  const fields = ["baseRatePerSqFt", "floorRisePerFloor", "viewPremiumPercent", "cornerPremiumPercent", "towerPremiumPercent", "bookingThresholdPercent", "bookingIncreasePercent"];
  const values = fields.map((key) => numberField(data, key));
  const bookingsPerIncrease = numberField(data, "bookingsPerIncrease");
  if (!projectId || values.some((value) => !Number.isFinite(value) || value < 0) || values[5] > 100 || values[6] > 100 || !Number.isInteger(bookingsPerIncrease) || bookingsPerIncrease < 1) throw new Error("Pricing values must be valid, non-negative numbers; the booking interval must be a positive whole number.");
  await assertProjectAccess(projectId);
  if (towerId && !await prisma.tower.findFirst({ where: { id: towerId, projectId }, select: { id: true } })) throw new Error("The selected tower does not belong to this project.");
  const [baseRatePerSqFt, floorRisePerFloor, viewPremiumPercent, cornerPremiumPercent, towerPremiumPercent, bookingThresholdPercent, bookingIncreasePercent] = values;
  const prev = await prisma.pricingRule.findFirst({ where: { projectId, towerId } });
  await prisma.$transaction(async (tx) => {
    await tx.pricingRuleHistory.create({ data: { projectId, towerId, changedById: user.id,
      previous: prev ? { baseRatePerSqFt: prev.baseRatePerSqFt.toString(), floorRisePerFloor: prev.floorRisePerFloor.toString(), viewPremiumPercent: prev.viewPremiumPercent.toString(), cornerPremiumPercent: prev.cornerPremiumPercent.toString(), towerPremiumPercent: prev.towerPremiumPercent.toString(), bookingThresholdPercent: prev.bookingThresholdPercent.toString(), bookingsPerIncrease: prev.bookingsPerIncrease, bookingIncreasePercent: prev.bookingIncreasePercent.toString() } : undefined,
      updated: { baseRatePerSqFt, floorRisePerFloor, viewPremiumPercent, cornerPremiumPercent, towerPremiumPercent, bookingThresholdPercent, bookingsPerIncrease, bookingIncreasePercent } } });
    const ruleData = { baseRatePerSqFt, floorRisePerFloor, viewPremiumPercent, cornerPremiumPercent, towerPremiumPercent, bookingThresholdPercent, bookingsPerIncrease, bookingIncreasePercent, updatedById: user.id };
    if (prev) await tx.pricingRule.update({ where: { id: prev.id }, data: ruleData });
    else await tx.pricingRule.create({ data: { projectId, towerId, ...ruleData } });
    const units = await tx.unit.findMany({ where: { projectId, ...(towerId ? { towerId } : {}), status: { not: UnitStatus.BOOKED } }, select: { id: true, areaSqFt: true, floor: true, view: true, isCorner: true, towerId: true, currentPrice: true } });
    const bookingCounts = new Map<string, number>();
    for (const unit of units) {
      let steps = 0;
      if (unit.towerId && bookingsPerIncrease > 0) {
        if (!bookingCounts.has(unit.towerId)) bookingCounts.set(unit.towerId, await tx.booking.count({ where: { projectId, status: "CONFIRMED", unit: { towerId: unit.towerId } } }));
        steps = Math.floor((bookingCounts.get(unit.towerId) ?? 0) / bookingsPerIncrease);
      }
      const price = calculateUnitPrice({ baseRatePerSqFt: { toNumber: () => baseRatePerSqFt }, floorRisePerFloor: { toNumber: () => floorRisePerFloor }, viewPremiumPercent: { toNumber: () => viewPremiumPercent }, cornerPremiumPercent: { toNumber: () => cornerPremiumPercent }, towerPremiumPercent: { toNumber: () => towerPremiumPercent }, bookingIncreasePercent: { toNumber: () => bookingIncreasePercent } }, unit, steps);
      if (price === unit.currentPrice.toNumber()) continue;
      await tx.unit.update({ where: { id: unit.id }, data: { currentPrice: price } });
      await tx.unitPriceHistory.create({ data: { projectId, unitId: unit.id, changedById: user.id, oldPrice: unit.currentPrice, newPrice: price, reason: "Administrator pricing rule update" } });
      await queueWebhook(tx, "price.changed", { projectId, unitId: unit.id, previousPrice: unit.currentPrice.toString(), currentPrice: price, reason: "Administrator pricing rule update" });
    }
    await tx.activity.create({ data: { actorId: user.id, projectId, type: "PRICE_CHANGE", title: "Pricing rules updated", detail: `${units.length} units reviewed` } });
  });
  await dispatchPendingWebhooks();
  refresh("/pricing", "/inventory", "/overview");
}

export async function setCornerDesignation(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can change unit pricing attributes.");
  const unitId = field(data, "unitId"), isCorner = field(data, "isCorner") === "true";
  const unit = await prisma.unit.findUnique({ where: { id: unitId }, include: { tower: true } });
  if (!unit) throw new Error("Unit not found.");
  if (unit.status === UnitStatus.BOOKED) throw new Error("Booked unit prices are locked and cannot be changed.");
  const rule = await prisma.pricingRule.findFirst({ where: { projectId: unit.projectId, towerId: unit.towerId }, orderBy: { updatedAt: "desc" } }) ?? await prisma.pricingRule.findFirst({ where: { projectId: unit.projectId, towerId: null }, orderBy: { updatedAt: "desc" } });
  const confirmedBookings = unit.towerId ? await prisma.booking.count({ where: { projectId: unit.projectId, status: "CONFIRMED", unit: { towerId: unit.towerId } } }) : 0;
  const steps = rule?.bookingsPerIncrease ? Math.floor(confirmedBookings / rule.bookingsPerIncrease) : 0;
  const nextPrice = rule ? calculateUnitPrice(rule, { ...unit, isCorner }, steps) : unit.currentPrice.toNumber();
  await prisma.$transaction(async (tx) => {
    const changed = await tx.unit.updateMany({ where: { id: unitId, status: { not: UnitStatus.BOOKED } }, data: { isCorner, currentPrice: nextPrice } });
    if (!changed.count) throw new Error("Unit price is locked after booking.");
    if (nextPrice !== unit.currentPrice.toNumber()) {
      await tx.unitPriceHistory.create({ data: { projectId: unit.projectId, unitId, changedById: user.id, oldPrice: unit.currentPrice, newPrice: nextPrice, reason: `Corner designation ${isCorner ? "added" : "removed"}` } });
      await queueWebhook(tx, "price.changed", { projectId: unit.projectId, unitId, unitCode: unit.code, previousPrice: unit.currentPrice.toString(), currentPrice: nextPrice, reason: "Corner designation update" });
    }
    await tx.activity.create({ data: { actorId: user.id, projectId: unit.projectId, type: "PRICE_CHANGE", title: `Updated corner designation for ${unit.code}` } });
  });
  await dispatchPendingWebhooks();
  refresh("/pricing", "/inventory", "/overview");
}

export async function createBooking(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.SALES_REPRESENTATIVE) throw new Error("Only sales representatives can create bookings.");
  const unitId = field(data, "unitId"), buyerName = field(data, "buyerName"), buyerEmail = field(data, "buyerEmail");
  if (!unitId || buyerName.length < 2) throw new Error("Select an available unit and enter the primary buyer's name.");
  const buyerPhone = normalizePhone(field(data, "buyerPhone"));
  if (!buyerPhone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) throw new Error("Enter a valid phone and email.");
  const candidate = await prisma.unit.findUnique({ where: { id: unitId }, include: { project: true, releasePhase: true } });
  if (!candidate || !candidate.project.active) throw new Error("Unit not found in an active project.");
  await assertProjectAccess(candidate.projectId);
  if (candidate.status !== UnitStatus.AVAILABLE || !candidate.releasePhase?.released) throw new Error("This unit is not released and available.");
  const discountRequestId = field(data, "discountRequestId");
  let discountPercent = 0, discountReason: string | null = null;
  if (discountRequestId) {
    const approved = await prisma.discountRequest.findFirst({ where: { id: discountRequestId, unitId, requesterId: user.id, status: DiscountStatus.APPROVED } });
    if (!approved) throw new Error("Choose an approved discount request for this unit.");
    discountPercent = approved.discountPercent.toNumber(); discountReason = approved.reason;
  }
  const paymentPlan = field(data, "paymentPlan") as PaymentPlanKey;
  if (!Object.hasOwn(PAYMENT_PLANS, paymentPlan)) throw new Error("Choose a valid payment plan.");
  await createBookingRecord({
    projectId: candidate.projectId,
    unitId,
    representativeId: user.id,
    buyerName,
    buyerEmail: buyerEmail || null,
    buyerPhone,
    coApplicantName: field(data, "coApplicant") || null,
    discountPercent,
    discountReason,
    paymentPlan,
  });
  refresh("/bookings", "/inventory", "/overview", "/reports", "/projects", "/release-plan", "/discounts", "/pricing");
}

export async function cancelBooking(data: FormData) {
  const user = await requireUser();
  const bookingId = field(data, "bookingId");
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { unit: { select: { id: true, code: true, status: true } } } });
  if (!booking) throw new Error("Booking not found.");
  if (user.role === Role.SALES_REPRESENTATIVE && booking.representativeId !== user.id) throw new Error("You may cancel only your own bookings.");
  if (user.role === Role.SALES_MANAGER) await assertProjectAccess(booking.projectId);
  if (user.role !== Role.SALES_REPRESENTATIVE && user.role !== Role.SALES_MANAGER && user.role !== Role.ADMINISTRATOR) throw new Error("Forbidden");
  await cancelBookingRecord(booking.id, user.id);
  refresh("/bookings", `/bookings/${booking.id}`, "/inventory", "/overview", "/reports", "/projects", "/release-plan", "/discounts", "/pricing");
}

export async function submitDiscount(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.SALES_REPRESENTATIVE) throw new Error("Only sales representatives can request discounts.");
  const unitId = field(data, "unitId"), reason = field(data, "reason"), discountPercent = numberField(data, "discountPercent");
  const unit = await prisma.unit.findUnique({ where: { id: unitId }, select: { projectId: true } });
  if (!unit) throw new Error("Unit not found.");
  await assertProjectAccess(unit.projectId);
  await createDiscountRequest({ projectId: unit.projectId, unitId, requesterId: user.id, discountPercent, reason });
  refresh("/discounts", "/overview");
}

export async function decideDiscount(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.SALES_MANAGER && user.role !== Role.ADMINISTRATOR) throw new Error("Manager or administrator access required.");
  const id = field(data, "requestId"), comment = field(data, "comment"), decision = field(data, "decision");
  if (comment.length < 3 || !["APPROVED", "REJECTED"].includes(decision)) throw new Error("A decision comment is required.");
  await decideDiscountRequest({ requestId: id, actorId: user.id, decision: decision as "APPROVED" | "REJECTED", comment });
  refresh("/discounts", "/overview");
}

export async function saveReleasePhase(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can manage release phases.");
  const projectId = field(data, "projectId"), name = field(data, "name"), towerId = field(data, "towerId") || null;
  if (!projectId || name.length < 3) throw new Error("Select a project and enter a phase name.");
  if (towerId && !await prisma.tower.findFirst({ where: { id: towerId, projectId }, select: { id: true } })) throw new Error("The selected tower does not belong to this project.");
  const releaseDate = field(data, "releaseDate"), threshold = field(data, "threshold"), released = field(data, "released") === "true";
  const thresholdValue = threshold ? Number(threshold) : null;
  const reserved = numberField(data, "reserved") || 0;
  if ((thresholdValue !== null && (!Number.isFinite(thresholdValue) || thresholdValue < 0 || thresholdValue > 100)) || !Number.isInteger(reserved) || reserved < 0) throw new Error("Threshold must be 0–100 percent and reserved units a non-negative whole number.");
  await prisma.$transaction(async (tx) => {
    const phase = await tx.releasePhase.upsert({ where: { projectId_name: { projectId, name } }, update: { towerId, released, releasedAt: released ? new Date() : null, releaseDate: releaseDate ? new Date(releaseDate) : null, previousCompletionThreshold: thresholdValue, premiumUnitsReserved: reserved }, create: { projectId, name, towerId, released, releasedAt: released ? new Date() : null, releaseDate: releaseDate ? new Date(releaseDate) : null, previousCompletionThreshold: thresholdValue, premiumUnitsReserved: reserved } });
    await tx.activity.create({ data: { actorId: user.id, projectId, type: "RELEASE", title: `${phase.name} ${released ? "opened" : "updated"}` } });
    if (released) await moveReservedPremiumUnits(tx, phase.id, user.id);
    if (released) await queueWebhook(tx, "release.phase_opened", { projectId, phaseId: phase.id, phaseName: phase.name, releasedAt: new Date().toISOString(), source: "administrator" });
  });
  await dispatchPendingWebhooks();
  refresh("/release-plan", "/inventory", "/overview");
}

export async function setApprovalLimit(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can configure approval limits.");
  const userId = field(data, "userId"), limit = numberField(data, "approvalLimitPercent");
  if (!userId || !Number.isFinite(limit) || limit < 0 || limit > 100) throw new Error("Enter an approval limit between 0 and 100 percent.");
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!target || (target.role !== Role.SALES_REPRESENTATIVE && target.role !== Role.SALES_MANAGER)) throw new Error("Approval limits may be assigned only to representatives and managers.");
  await prisma.user.update({ where: { id: userId }, data: { approvalLimitPercent: limit } });
  refresh("/discounts", "/projects");
}

export async function updateUserAccess(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Administrator access required.");
  const userId = field(data, "userId"), roleValue = field(data, "role"), active = field(data, "active") === "true";
  if (!userId || !Object.values(Role).includes(roleValue as Role)) throw new Error("Choose a valid user role.");
  const role = roleValue as Role;
  if (user.id === userId && (!active || role !== Role.ADMINISTRATOR)) throw new Error("You cannot deactivate or demote your own administrator account.");
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!target) throw new Error("User not found.");
  const approvalLimitPercent = role === Role.SALES_REPRESENTATIVE ? 1 : role === Role.SALES_MANAGER ? 3 : null;
  await prisma.$transaction(async (tx) => {
    const projects = await tx.projectAssignment.findMany({ where: { userId }, select: { projectId: true } });
    await tx.projectAssignment.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { role, active, approvalLimitPercent } });
    if (role !== Role.ADMINISTRATOR && projects.length) {
      await tx.projectAssignment.createMany({ data: [...new Set(projects.map((assignment) => assignment.projectId))].map((projectId) => ({ userId, projectId, role: role === Role.SALES_MANAGER ? AssignmentRole.MANAGER : AssignmentRole.REPRESENTATIVE })) });
    }
  });
  refresh("/admin/users", "/projects", "/discounts");
}

export async function assignPhaseUnits(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can assign release inventory.");
  const phaseId = field(data, "phaseId"), unitIds = data.getAll("unitId").filter((value): value is string => typeof value === "string" && value.length > 0);
  const phase = await prisma.releasePhase.findUnique({ where: { id: phaseId } });
  if (!phase || !unitIds.length) throw new Error("Choose a release phase and one or more units.");
  await prisma.unit.updateMany({ where: { id: { in: unitIds }, projectId: phase.projectId, status: UnitStatus.AVAILABLE, ...(phase.towerId ? { towerId: phase.towerId } : {}) }, data: { releasePhaseId: phase.id } });
  refresh("/release-plan", "/inventory");
}

export async function releaseInventoryUnit(data: FormData) {
  const user = await requireUser();
  if (user.role !== Role.ADMINISTRATOR) throw new Error("Only administrators can release inventory units.");
  const unitId = field(data, "unitId");
  if (!unitId) throw new Error("Select an unreleased unit.");

  // A unit belongs to one phase. Move just this row into an open phase
  // without opening its original phase or overriding any inventory status.
  await prisma.$transaction(async tx => {
    const unit = await tx.unit.findFirst({
      where: { id: unitId, project: { active: true }, status: UnitStatus.AVAILABLE,
        releasePhase: { is: { released: false } }, bookings: { none: { status: "CONFIRMED" } } },
      select: { projectId: true, towerId: true, code: true, releasePhaseId: true },
    });
    if (!unit) throw new Error("This unit is no longer eligible for release.");
    const phase = await tx.releasePhase.findFirst({
      where: { projectId: unit.projectId, released: true, OR: [{ towerId: unit.towerId }, { towerId: null }] },
      orderBy: [{ releasedAt: "desc" }, { id: "asc" }],
      select: { id: true, name: true },
    });
    if (!phase) throw new Error("An open phase for this tower is required.");
    const moved = await tx.unit.updateMany({
      where: { id: unitId, status: UnitStatus.AVAILABLE, releasePhaseId: unit.releasePhaseId,
        projectId: unit.projectId, towerId: unit.towerId, releasePhase: { is: { released: false } } },
      data: { releasePhaseId: phase.id },
    });
    if (moved.count !== 1) throw new Error("Inventory changed. Refresh and try again.");
    await tx.activity.create({ data: { actorId: user.id, projectId: unit.projectId, type: "RELEASE",
      title: "Released unit " + unit.code, detail: "Moved to " + phase.name } });
    await queueWebhook(tx, "unit.released", {
      unitId, unitCode: unit.code, projectId: unit.projectId, previousPhaseId: unit.releasePhaseId, phaseId: phase.id,
    });
  }, { isolationLevel: "Serializable" });
  refresh("/inventory", "/release-plan", "/projects", "/overview", "/pricing", "/discounts", "/reports");
  await dispatchPendingWebhooks();
}
