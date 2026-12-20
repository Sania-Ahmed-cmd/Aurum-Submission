import { expireHolds } from "@/lib/holds";
import { UnitStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { dispatchPendingWebhooks, queueWebhook } from "@/lib/webhooks";
import { prisma } from "@/lib/prisma";

function parseCSV(source: string) {
  const rows: string[][] = []; let row: string[] = []; let field = ""; let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { field += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(field); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field); if (row.some((cell) => cell.trim())) rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (quoted) return [];
  row.push(field); if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

export async function POST(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  await expireHolds();
  const rows = parseCSV(await request.text());
  if (rows.length < 2) return Response.json({ error: "CSV needs a header row and at least one data row." }, { status: 400 });
  const headers = rows[0].map((header) => header.trim());
  const required = ["projectCode", "towerCode", "unitCode", "floor", "configuration", "areaSqFt", "facing", "view", "status", "basePrice", "currentPrice"];
  if (new Set(headers).size !== headers.length || required.some((header) => !headers.includes(header))) return Response.json({ error: `Required headers: ${required.join(",")}` }, { status: 400 });
  const records = rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, position) => [header, cells[position]?.trim() ?? ""])));
  const allowed = new Set<string>([UnitStatus.AVAILABLE, UnitStatus.BLOCKED]);
  const errors: { row: number; message: string }[] = [];
  for (const [index, record] of records.entries()) {
    const floor = Number(record.floor), area = Number(record.areaSqFt), base = Number(record.basePrice), current = Number(record.currentPrice);
    if (!record.projectCode || !/^[A-Za-z0-9]+-[0-9]{4}$/.test(record.unitCode) || !record.basePrice || !record.currentPrice || rows[index + 1].length !== headers.length || !Number.isInteger(floor) || floor < 1 || !record.configuration || !Number.isInteger(area) || area < 1 || !record.facing || !record.view || !allowed.has(record.status) || !Number.isFinite(base) || base < 0 || !Number.isFinite(current) || current < 0) errors.push({ row: index + 2, message: "Check unit code, required fields, prices and AVAILABLE or BLOCKED status." });
  }
  if (errors.length) return Response.json({ error: "Invalid inventory rows", errors }, { status: 400 });
  try {
    const imported = await prisma.$transaction(async (tx) => {
      let count = 0;
      const actor = await tx.user.findFirst({ where: { role: "ADMINISTRATOR", active: true }, select: { id: true } });
      for (const record of records) {
        const project = await tx.project.findFirst({ where: { code: record.projectCode, active: true }, select: { id: true } });
        if (!project) throw new Error(`Unknown active project code: ${record.projectCode}`);
        const tower = record.towerCode ? await tx.tower.findFirst({ where: { projectId: project.id, code: record.towerCode }, select: { id: true } }) : null;
        if (record.towerCode && !tower) throw new Error(`Unknown tower ${record.towerCode} in project ${record.projectCode}`);
        const existing = await tx.unit.findUnique({ where: { projectId_code: { projectId: project.id, code: record.unitCode } }, select: { id: true, status: true, currentPrice: true } });
        if (existing?.status === UnitStatus.ON_HOLD) throw new Error("Held units cannot be overwritten.");
        if (existing?.status === UnitStatus.BOOKED) throw new Error(`Booked unit ${record.unitCode} is locked and was not imported.`);
        const phase = await tx.releasePhase.findFirst({ where: { projectId: project.id, released: true, OR: [{ towerId: tower?.id ?? null }, { towerId: null }] }, orderBy: { releasedAt: "desc" }, select: { id: true } });
        const data = { towerId: tower?.id ?? null, releasePhaseId: phase?.id ?? null, floor: Number(record.floor), configuration: record.configuration, areaSqFt: Number(record.areaSqFt), facing: record.facing, view: record.view, status: record.status as UnitStatus, basePrice: Number(record.basePrice), currentPrice: Number(record.currentPrice) };
        const saved = await tx.unit.upsert({ where: { projectId_code: { projectId: project.id, code: record.unitCode } }, update: data, create: { projectId: project.id, code: record.unitCode, ...data } });
        if (existing && existing.currentPrice.toNumber() !== Number(record.currentPrice) && !actor) throw new Error("A price change requires an active administrator to record its history.");
        if (existing && actor && existing.currentPrice.toNumber() !== Number(record.currentPrice)) {
          await tx.unitPriceHistory.create({ data: { projectId: project.id, unitId: existing.id, changedById: actor.id, oldPrice: existing.currentPrice, newPrice: Number(record.currentPrice), reason: "Inventory CSV import" } });
          await queueWebhook(tx, "price.changed", { projectId: project.id, unitId: existing.id, unitCode: record.unitCode, previousPrice: existing.currentPrice.toString(), currentPrice: Number(record.currentPrice), reason: "Inventory CSV import" });
        }
        if (existing && existing.status !== data.status) await queueWebhook(tx, "unit.status_changed", { projectId: project.id, unitId: existing.id, unitCode: record.unitCode, from: existing.status, to: data.status });
        if (!existing) await queueWebhook(tx, "unit.created", { projectId: project.id, unitId: saved.id, unitCode: record.unitCode, status: saved.status });
        count += 1;
      }
      return count;
    }, { isolationLevel: "Serializable" });
    await dispatchPendingWebhooks();
    revalidatePath("/inventory"); revalidatePath("/projects"); revalidatePath("/overview"); revalidatePath("/pricing");
    return Response.json({ imported }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Import failed." }, { status: 409 });
  }
}
