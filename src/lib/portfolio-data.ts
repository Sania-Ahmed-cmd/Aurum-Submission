import { expireHolds } from "@/lib/holds";
import "server-only";
import { Prisma, Role, UnitStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type PortfolioUser = {
  id: string;
  role: Role;
  projectAssignments: { projectId: string }[];
};

const statuses = Object.values(UnitStatus);

/** One role-scoped snapshot drives portfolio, tower, floor and status totals. */
export async function getPortfolioSnapshot(user: PortfolioUser) {
  await expireHolds();
  const projectIds = user.role === Role.ADMINISTRATOR ? undefined : user.projectAssignments.map(({ projectId }) => projectId);
  const unitVisibility: Prisma.UnitWhereInput = user.role === Role.SALES_REPRESENTATIVE
    ? { status: UnitStatus.AVAILABLE, releasePhase: { is: { released: true } } } : {};

  const projects = await prisma.project.findMany({
    where: {
      active: true,
      ...(projectIds ? { id: { in: projectIds } } : {}),
    },
    include: {
      towers: { orderBy: { code: "asc" } },
      units: {
        where: unitVisibility,
        include: { tower: true, releasePhase: true, bookings: { select: { id: true, status: true } } },
        orderBy: [{ tower: { code: "asc" } }, { floor: "desc" }, { code: "asc" }],
      },
      phases: { where: { released: true }, orderBy: { releasedAt: "desc" }, take: 1, select: { name: true } },
      assignments: { include: { user: { select: { name: true, role: true } } } },
    },
    orderBy: { name: "asc" },
  });

  const counts = Object.fromEntries(statuses.map((status) => [status, 0])) as Record<UnitStatus, number>;
  const normalizedProjects = projects.map((project) => {
    for (const unit of project.units) counts[unit.status] += 1;
    const towers = project.towers.map((tower) => {
      const towerUnits = project.units.filter((unit) => unit.towerId === tower.id);
      const perFloor = new Map<number, number>();
      for (const unit of towerUnits) perFloor.set(unit.floor, (perFloor.get(unit.floor) ?? 0) + 1);
      const floorRows = [...perFloor.entries()].sort(([a], [b]) => a - b).map(([floor, unitCount]) => ({ floor, unitCount }));
      const distinctCounts = new Set(floorRows.map(({ unitCount }) => unitCount));
      return {
        ...tower,
        units: towerUnits,
        floorRows,
        // The tower's configured floor count is stable across roles. A rep may
        // not have visible units on every floor, but should still see the same
        // building structure as managers and administrators.
        actualFloorCount: tower.floors,
        actualUnitCount: towerUnits.length,
        actualUnitsPerFloor: distinctCounts.size === 1 ? floorRows[0]?.unitCount ?? 0 : null,
        actualStatusCounts: Object.fromEntries(statuses.map((status) => [status, towerUnits.filter((unit) => unit.status === status).length])) as Record<UnitStatus, number>,
      };
    });
    return {
      ...project,
      towers,
      unitCount: project.units.length,
      unassignedUnitCount: project.units.filter((unit) => unit.towerId === null).length,
      bookedUnitsWithoutBookingRecord: project.units.filter((unit) => unit.status === UnitStatus.BOOKED && !unit.bookings.some((booking) => booking.status === "CONFIRMED")).length,
      cancelledUnitsWithoutBookingRecord: project.units.filter((unit) => unit.status === UnitStatus.CANCELLED && !unit.bookings.some((booking) => booking.status === "CANCELLED")).length,
      bookingsWithUnitNotMarkedBooked: project.units.filter((unit) => unit.bookings.some((booking) => booking.status === "CONFIRMED") && unit.status !== UnitStatus.BOOKED).length,
      statusCounts: Object.fromEntries(statuses.map((status) => [status, project.units.filter((unit) => unit.status === status).length])) as Record<UnitStatus, number>,
      currentReleasePhase: project.phases[0]?.name ?? null,
    };
  });

  return {
    projects: normalizedProjects,
    projectCount: normalizedProjects.length,
    towerCount: normalizedProjects.reduce((sum, project) => sum + project.towers.length, 0),
    unitCount: normalizedProjects.reduce((sum, project) => sum + project.unitCount, 0),
    unassignedUnitCount: normalizedProjects.reduce((sum, project) => sum + project.unassignedUnitCount, 0),
    bookedUnitsWithoutBookingRecord: normalizedProjects.reduce((sum, project) => sum + project.bookedUnitsWithoutBookingRecord, 0),
    cancelledUnitsWithoutBookingRecord: normalizedProjects.reduce((sum, project) => sum + project.cancelledUnitsWithoutBookingRecord, 0),
    bookingsWithUnitNotMarkedBooked: normalizedProjects.reduce((sum, project) => sum + project.bookingsWithUnitNotMarkedBooked, 0),
    statusCounts: counts,
  };
}

export function visibleBookingWhere(user: PortfolioUser): Prisma.BookingWhereInput {
  const projectIds = user.role === Role.ADMINISTRATOR ? undefined : user.projectAssignments.map(({ projectId }) => projectId);
  return {
    project: { active: true },
    ...(projectIds ? { projectId: { in: projectIds } } : {}),
    ...(user.role === Role.SALES_REPRESENTATIVE ? { representativeId: user.id } : {}),
  };
}

/** All booking tables, dashboards, reports and documents share this access scope and shape. */
export async function getVisibleBookings(user: PortfolioUser, where: Prisma.BookingWhereInput = {}) {
  return prisma.booking.findMany({
    where: { AND: [visibleBookingWhere(user), where] },
    include: {
      unit: { include: { tower: true } },
      project: true,
      representative: { select: { id: true, name: true } },
      applicants: true,
      paymentMilestones: { orderBy: { duePercent: "asc" } },
    },
    orderBy: { bookedAt: "desc" },
  });
}

export async function getVisibleBooking(user: PortfolioUser, id: string) {
  const bookings = await getVisibleBookings(user, { id });
  return bookings[0] ?? null;
}
