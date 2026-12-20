import "server-only";
import type { Prisma } from "@prisma/client";
import { queueWebhook } from "@/lib/webhooks";

export async function moveReservedPremiumUnits(tx: Prisma.TransactionClient, phaseId: string, actorId: string | null) {
  const phase = await tx.releasePhase.findUnique({ where: { id: phaseId } });
  if (!phase || phase.premiumUnitsReserved < 1) return 0;
  const phases = await tx.releasePhase.findMany({ where: { projectId: phase.projectId, towerId: phase.towerId }, orderBy: [{ releaseDate: "asc" }, { name: "asc" }] });
  const index = phases.findIndex((item) => item.id === phase.id);
  const nextPhase = phases.slice(index + 1).find((item) => !item.released);
  if (!nextPhase) return 0;
  const premiumUnits = await tx.unit.findMany({
    where: { projectId: phase.projectId, releasePhaseId: phase.id, status: "AVAILABLE" },
    orderBy: [{ isCorner: "desc" }, { currentPrice: "desc" }, { code: "asc" }],
    take: phase.premiumUnitsReserved,
    select: { id: true, code: true },
  });
  if (!premiumUnits.length) return 0;
  await tx.unit.updateMany({ where: { id: { in: premiumUnits.map((unit) => unit.id) }, releasePhaseId: phase.id, status: "AVAILABLE" }, data: { releasePhaseId: nextPhase.id } });
  await tx.activity.create({ data: { actorId, projectId: phase.projectId, type: "RELEASE", title: `${premiumUnits.length} premium units reserved for ${nextPhase.name}`, detail: premiumUnits.map((unit) => unit.code).join(", ").slice(0, 900) } });
  await queueWebhook(tx, "release.premium_units_reserved", { projectId: phase.projectId, fromPhaseId: phase.id, toPhaseId: nextPhase.id, unitCodes: premiumUnits.map((unit) => unit.code) });
  return premiumUnits.length;
}
