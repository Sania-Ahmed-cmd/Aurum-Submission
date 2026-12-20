import { expireHolds } from "@/lib/holds";
import { prisma } from "@/lib/prisma";
import { integrationAuthorized } from "@/lib/integration-auth";
import { apiError, apiSuccess } from "@/lib/api-response";

export async function GET(request: Request, { params }: { params: Promise<{ unitCode: string }> }) {
  if (!integrationAuthorized(request)) return apiError("UNAUTHORIZED", "A valid integration API key is required.", 401);
  await expireHolds();
  const { unitCode } = await params;
  if (!/^[A-Za-z0-9]+-[0-9]{4}$/.test(unitCode)) return apiError("INVALID_UNIT_CODE", "Unit code must use the format T1-0504.", 400);
  const unit = await prisma.unit.findFirst({ where: { code: unitCode, project: { active: true }, releasePhase: { is: { released: true } } }, select: { projectId: true, code: true, floor: true, configuration: true, areaSqFt: true, facing: true, view: true, status: true, releasePhase: { select: { name: true } }, tower: { select: { code: true } } } });
  if (!unit) return apiError("UNIT_NOT_FOUND", "Unit was not found or is not released.", 404);
  return apiSuccess({ projectId: unit.projectId, unitCode: unit.code, tower: unit.tower?.code ?? null, floor: unit.floor, bhk: unit.configuration, carpetAreaSqFt: unit.areaSqFt, facing: unit.facing, view: unit.view, status: unit.status, releasePhase: unit.releasePhase?.name ?? null });
}
