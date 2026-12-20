import { Role, UnitStatus } from "@prisma/client";
import { InventoryScreen } from "@/components/inventory/inventory-screen";
import { requireUser } from "@/lib/auth";
import { getPortfolioSnapshot } from "@/lib/portfolio-data";
import type { InventoryStatus, InventoryUnit } from "@/types/inventory";
import { createBooking, releaseInventoryUnit } from "@/app/management-actions";
import { prisma } from "@/lib/prisma";

export const metadata = {
  title: "Inventory Availability | Aurum Property Group",
  description: "Floor-wise residential inventory availability and unit details.",
};

export default async function InventoryPage() {
  const user = await requireUser();
  const portfolio = await getPortfolioSnapshot(user);
  const projects = portfolio.projects;
  // Optional presentation layer only. The portfolio query still controls all
  // selectable units, counts, filters, report data and available actions.
  const preview = user.role === Role.SALES_REPRESENTATIVE && process.env.AURUM_REP_GRID_PREVIEW === "1";
  const previewRows = preview ? await prisma.unit.findMany({
    where: {
      projectId: { in: projects.map(project => project.id) },
      towerId: { not: null },
      id: { notIn: projects.flatMap(project => project.units.map(unit => unit.id)) },
    },
    select: { towerId: true, floor: true, code: true, status: true, releasePhase: { select: { released: true } } },
    orderBy: { code: "asc" },
  }) : [];
  const adminBookings = user.role === Role.ADMINISTRATOR ? await prisma.booking.findMany({ where: { projectId: { in: projects.map((p) => p.id) } }, include: { applicants: true, representative: { select: { name: true } } }, orderBy: { bookedAt: "desc" } }) : [];
  const adminActivity = user.role === Role.ADMINISTRATOR ? await prisma.activity.findMany({ where: { projectId: { in: projects.map((p) => p.id) }, type: "UNIT_STATUS" }, include: { actor: { select: { name: true } } }, orderBy: { createdAt: "desc" } }) : [];

  const statusLabels: Record<UnitStatus, InventoryStatus> = {
    AVAILABLE: "Available",
    BOOKED: "Booked",
    BLOCKED: "Blocked",
    ON_HOLD: "On Hold",
    CANCELLED: "Cancelled",
  };
  const previewCodes: Record<string, { code: string; label: InventoryStatus | "Unreleased" }[]> = {};
  for (const row of previewRows) {
    const label = row.releasePhase?.released ? statusLabels[row.status] : "Unreleased";
    (previewCodes[row.towerId + ":" + row.floor] ??= []).push({ code: row.code, label });
  }
  const approvals = user.role === Role.SALES_REPRESENTATIVE ? await prisma.discountRequest.findMany({
    where: { requesterId: user.id, status: "APPROVED", projectId: { in: projects.map(p => p.id) } },
    select: { unitId: true, id: true, discountPercent: true },
  }) : [];
  const inventoryProjects = projects.map((project) => ({
    id: project.id,
    name: project.name,
    location: project.location,
    towers: project.towers.map((tower) => ({ id: tower.id, code: tower.code, name: tower.name, floors: tower.actualFloorCount, unitsPerFloor: tower.actualUnitsPerFloor })),
  }));
  const inventoryUnits: InventoryUnit[] = projects.flatMap((project) => project.units.flatMap((unit) => unit.tower ? [{
    id: unit.id,
    approvals: approvals.filter(a => a.unitId === unit.id).map(a => ({ id: a.id, percent: a.discountPercent.toNumber() })),
    code: unit.code,
    projectId: unit.projectId,
    projectName: project.name,
    projectLocation: project.location,
    towerId: unit.tower.id,
    towerName: unit.tower.name,
    floor: unit.floor,
    configuration: unit.configuration as InventoryUnit["configuration"],
    areaSqFt: unit.areaSqFt,
    facing: unit.facing as InventoryUnit["facing"],
    view: unit.view as InventoryUnit["view"],
    basePrice: unit.basePrice.toNumber(),
    currentPrice: unit.currentPrice.toNumber(),
    status: statusLabels[unit.status],
    displayStatus: unit.releasePhase?.released === false ? "Unreleased" : statusLabels[unit.status],
    releasePhase: unit.releasePhase?.name ?? "Unassigned release phase",
    releasePhaseReleased: unit.releasePhase?.released ?? false,
    history: [{ status: statusLabels[unit.status], date: unit.updatedAt.toLocaleDateString("en-IN"), note: "Current database inventory status" }],
    ...(user.role === Role.ADMINISTRATOR ? { adminDetails: (() => { const booking = adminBookings.find((b) => b.unitId === unit.id && b.status === "CONFIRMED"); const buyer = booking?.applicants.find((a) => a.isPrimary); const hold = adminActivity.find((a) => a.title.includes(unit.code) && /hold/i.test(a.detail ?? "")); return { buyerName: buyer?.name ?? null, buyerPhone: buyer?.phone ?? null, buyerEmail: buyer?.email ?? null, representative: booking?.representative.name ?? null, bookedAt: booking?.bookedAt.toLocaleString("en-IN") ?? null, bookedPrice: booking?.realisedPrice.toNumber() ?? null, holdActor: hold?.actor?.name ?? null, holdReason: hold?.detail ?? null, holdCreatedAt: hold?.createdAt.toLocaleString("en-IN") ?? null, holdExpiresAt: null, statusReason: null }; })() } : {}),
  }] : []));
  return <InventoryScreen previewCodes={previewCodes} projects={inventoryProjects} units={inventoryUnits} unassignedUnitCount={portfolio.unassignedUnitCount} canRequestDiscount={user.role === Role.SALES_REPRESENTATIVE} createBookingAction={createBooking} releaseUnitAction={user.role === Role.ADMINISTRATOR ? releaseInventoryUnit : undefined} isAdmin={user.role === Role.ADMINISTRATOR} identity={{ name: user.name, role: user.role }} />;
}
