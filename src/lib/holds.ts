import "server-only";
import { Prisma, UnitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { dispatchPendingWebhooks, queueWebhook } from "@/lib/webhooks";

export async function externalUnit(code: string, projectId?: string) {
  const matches = await prisma.unit.findMany({
    where: { code, projectId, project: { active: true }, releasePhase: { is: { released: true } } },
    select: { id: true, code: true, projectId: true }, take: 2,
  });
  return matches.length === 1 ? matches[0] : null;
}

// Use the database clock for both expiration and conversion. Deleting the
// ownership row and changing inventory are part of the same transaction.
export async function expireHolds() {
  const count = await prisma.$transaction(async tx => {
    const expired = await tx.$queryRaw<{unitId: string}[]>`DELETE FROM "ExternalHold"
      WHERE "expiresAt" <= clock_timestamp() RETURNING "unitId"`;
    for (const { unitId } of expired) {
      const released = await tx.unit.updateMany({
        where: { id: unitId, status: UnitStatus.ON_HOLD }, data: { status: UnitStatus.AVAILABLE },
      });
      if (!released.count) continue;
      const unit = await tx.unit.findUniqueOrThrow({ where: { id: unitId }, select: { code: true, projectId: true } });
      await queueWebhook(tx, "unit.status_changed", { unitId, unitCode: unit.code, projectId: unit.projectId,
        from: "ON_HOLD", to: "AVAILABLE", reason: "Hold expired" });
    }
    return expired.length;
  });
  if (count) await dispatchPendingWebhooks();
  return count;
}

export async function consumeHold(tx: Prisma.TransactionClient, id: string, phone: string) {
  return tx.$executeRaw`DELETE FROM "ExternalHold" WHERE "unitId" = ${id} AND "phone" = ${phone}
    AND "expiresAt" > clock_timestamp()`;
}

export async function placeHold(unit: {id: string; code: string; projectId: string}, phone: string) {
  const hours = Number(process.env.AURUM_HOLD_HOURS ?? "2");
  if (!Number.isSafeInteger(hours) || hours < 1 || hours > 8760) throw new Error("AURUM_HOLD_HOURS must be a whole number from 1 to 8760.");
  const result = await prisma.$transaction(async tx => {
    const claim = await tx.unit.updateMany({
      where: { id: unit.id, code: unit.code, projectId: unit.projectId, status: "AVAILABLE",
        project: { active: true }, releasePhase: { is: { released: true } } },
      data: { status: "ON_HOLD" },
    });
    if (!claim.count) return null;
    const [hold] = await tx.$queryRaw<{expiresAt: Date}[]>`INSERT INTO "ExternalHold" ("unitId","phone","expiresAt")
      VALUES (${unit.id}, ${phone}, clock_timestamp() + make_interval(hours => ${hours}::integer)) RETURNING "expiresAt"`;
    await queueWebhook(tx, "unit.status_changed", { unitId: unit.id, unitCode: unit.code, projectId: unit.projectId,
      from: "AVAILABLE", to: "ON_HOLD", expiresAt: hold.expiresAt.toISOString() });
    return { unitCode: unit.code, status: "ON_HOLD", expiresAt: hold.expiresAt };
  });
  if (result) await dispatchPendingWebhooks();
  return result;
}
