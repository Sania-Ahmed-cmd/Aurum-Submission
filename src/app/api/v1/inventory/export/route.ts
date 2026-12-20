import { expireHolds } from "@/lib/holds";
import { prisma } from "@/lib/prisma";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";

const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  await expireHolds();
  const units = await prisma.unit.findMany({ where: { project: { active: true } }, include: { project: true, tower: true }, orderBy: [{ project: { code: "asc" } }, { tower: { code: "asc" } }, { floor: "asc" }, { code: "asc" }] });
  const rows = [["projectCode", "towerCode", "unitCode", "floor", "configuration", "areaSqFt", "facing", "view", "status", "basePrice", "currentPrice"], ...units.map((unit) => [unit.project.code, unit.tower?.code ?? "", unit.code, unit.floor, unit.configuration, unit.areaSqFt, unit.facing, unit.view, unit.status, unit.basePrice.toString(), unit.currentPrice.toString()])];
  return new Response(rows.map((row) => row.map(cell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=aurum-inventory.csv", "Cache-Control": "private, no-store" } });
}
