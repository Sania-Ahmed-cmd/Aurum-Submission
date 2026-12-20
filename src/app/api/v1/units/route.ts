import { expireHolds } from "@/lib/holds";
import { prisma } from "@/lib/prisma";
import { integrationAuthorized, integrationDenied } from "@/lib/integration-auth";
import { UnitStatus } from "@prisma/client";

export async function GET(request: Request) {
  if (!integrationAuthorized(request)) return integrationDenied();
  await expireHolds();
  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const floor = params.get("floor");
  if (floor !== null && (!/^\d+$/.test(floor) || Number(floor) < 1 || Number(floor) > 2147483647)) return Response.json({ error: "Invalid floor." }, { status: 400 });
  if (status && !Object.values(UnitStatus).includes(status as UnitStatus)) return Response.json({ error: "Unknown unit status." }, { status: 400 });
  const units = await prisma.unit.findMany({
    where: {
      project: { active: true },
      releasePhase: { is: { released: true } },
      ...(params.get("projectId") ? { projectId: params.get("projectId")! } : {}),
      ...(params.get("towerId") ? { towerId: params.get("towerId")! } : {}),
      ...(params.get("tower") ? { tower: { is: { code: params.get("tower")! } } } : {}),
      ...(params.get("floor") && Number.isInteger(Number(params.get("floor"))) ? { floor: Number(params.get("floor")) } : {}),
      ...(params.get("bhk") ? { configuration: params.get("bhk")! } : {}),
      ...(params.get("releasePhase") ? { releasePhase: { is: { released: true, name: params.get("releasePhase")! } } } : {}),
      ...(status ? { status: status as UnitStatus } : {}),
    },
    include: { project: { select: { id: true, code: true, name: true } }, tower: { select: { id: true, code: true, name: true } }, releasePhase: { select: { id: true, name: true, released: true } } },
    orderBy: [{ project: { code: "asc" } }, { tower: { code: "asc" } }, { floor: "asc" }, { code: "asc" }],
  });
  return Response.json({ data: units }, { headers: { "Cache-Control": "private, no-store" } });
}
