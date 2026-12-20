import { prisma } from "@/lib/prisma";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";

export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  const params = new URL(request.url).searchParams;
  const prices = await prisma.unit.findMany({
    where: { project: { active: true }, releasePhase: { is: { released: true } }, ...(params.get("unitId") ? { id: params.get("unitId")! } : {}), ...(params.get("projectId") ? { projectId: params.get("projectId")! } : {}), ...(params.get("towerId") ? { towerId: params.get("towerId")! } : {}) },
    select: { id: true, projectId: true, towerId: true, code: true, floor: true, basePrice: true, currentPrice: true, updatedAt: true },
    orderBy: { code: "asc" },
  });
  return Response.json({ data: prices }, { headers: { "Cache-Control": "private, no-store" } });
}
