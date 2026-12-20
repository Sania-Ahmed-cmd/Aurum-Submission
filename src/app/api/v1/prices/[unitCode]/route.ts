import { prisma } from "@/lib/prisma";
import { integrationAuthorized } from "@/lib/integration-auth";
import { apiError, apiSuccess } from "@/lib/api-response";
import { costLines } from "@/lib/sales-policy";

export async function GET(request: Request, { params }: { params: Promise<{ unitCode: string }> }) {
  if (!integrationAuthorized(request)) return apiError("UNAUTHORIZED", "A valid integration API key is required.", 401);
  const { unitCode } = await params;
  if (!/^[A-Za-z0-9]+-[0-9]{4}$/.test(unitCode)) return apiError("INVALID_UNIT_CODE", "Unit code must use the format T1-0504.", 400);
  const unit = await prisma.unit.findFirst({ where: { code: unitCode, project: { active: true }, releasePhase: { is: { released: true } } }, include: { priceHistory: { orderBy: { changedAt: "desc" }, take: 20 }, tower: true } });
  if (!unit) return apiError("UNIT_NOT_FOUND", "Unit was not found or is not released.", 404);
  const rule = await prisma.pricingRule.findFirst({ where: { projectId: unit.projectId, towerId: unit.towerId } }) ?? await prisma.pricingRule.findFirst({ where: { projectId: unit.projectId, towerId: null } });
  const listPrice = unit.currentPrice.toNumber();
  return apiSuccess({ projectId: unit.projectId, unitCode, baseRatePerSqFt: rule?.baseRatePerSqFt.toString() ?? null, floorRise: rule?.floorRisePerFloor.toString() ?? null, viewPremiumPercent: rule?.viewPremiumPercent.toString() ?? null, cornerPremiumPercent: rule?.cornerPremiumPercent.toString() ?? null, towerPremiumPercent: rule?.towerPremiumPercent.toString() ?? null, charges: costLines(listPrice).map(([label, amount]) => ({ label, amount })), listPrice, priceHistory: unit.priceHistory.map((row) => ({ oldPrice: row.oldPrice.toString(), newPrice: row.newPrice.toString(), reason: row.reason, changedAt: row.changedAt })) });
}
