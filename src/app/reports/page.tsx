import { Role, UnitStatus } from "@prisma/client";
import { DataTable, Metrics, ModulePage, Panel, money } from "@/components/management/module-ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPortfolioSnapshot, getVisibleBookings } from "@/lib/portfolio-data";
import { getMondayWeekRange } from "@/lib/week-range";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requireUser();
  const params = await searchParams;
  const range = getMondayWeekRange(typeof params.week === "string" ? params.week : undefined);
  if (!range) throw new Error("Invalid week date. Use YYYY-MM-DD.");

  const [portfolio, bookings] = await Promise.all([
    getPortfolioSnapshot(user),
    getVisibleBookings(user, { status: "CONFIRMED" }),
  ]);
  const projectIds = portfolio.projects.map((project) => project.id);
  const requests = await prisma.discountRequest.findMany({
    where: { projectId: { in: projectIds }, ...(user.role === Role.SALES_REPRESENTATIVE ? { requesterId: user.id } : {}) },
    include: { project: true, unit: { include: { tower: true } } },
  });

  const weekly = bookings.filter((booking) => booking.bookedAt >= range.start && booking.bookedAt < range.end);
  const totalDiscount = (items: typeof weekly) => items.reduce((sum, booking) => sum + booking.listPrice.toNumber() - booking.realisedPrice.toNumber(), 0);
  const weeklyDiscount = totalDiscount(weekly);
  const allRealised = bookings.reduce((sum, booking) => sum + booking.realisedPrice.toNumber(), 0);
  const allList = bookings.reduce((sum, booking) => sum + booking.listPrice.toNumber(), 0);

  const byRep = new Map<string, { count: number; realised: number; discount: number }>();
  const byTower = new Map<string, { count: number; realised: number; discount: number }>();
  const byReason = new Map<string, { count: number; discount: number }>();
  for (const booking of weekly) {
    const discount = booking.listPrice.toNumber() - booking.realisedPrice.toNumber();
    const rep = byRep.get(booking.representative.name) ?? { count: 0, realised: 0, discount: 0 };
    rep.count += 1; rep.realised += booking.realisedPrice.toNumber(); rep.discount += discount;
    byRep.set(booking.representative.name, rep);
    const towerName = booking.unit.tower?.name ?? "Unassigned";
    const tower = byTower.get(towerName) ?? { count: 0, realised: 0, discount: 0 };
    tower.count += 1; tower.realised += booking.realisedPrice.toNumber(); tower.discount += discount;
    byTower.set(towerName, tower);
    const reasonName = booking.discountReason ?? "No discount";
    const reason = byReason.get(reasonName) ?? { count: 0, discount: 0 };
    reason.count += 1; reason.discount += discount;
    byReason.set(reasonName, reason);
  }

  const totalUnits = portfolio.unitCount;
  const statusRows = (user.role === Role.SALES_REPRESENTATIVE ? [UnitStatus.AVAILABLE] : Object.values(UnitStatus))
    .map((status) => ({ status, count: portfolio.statusCounts[status] }));
  const week = range.start.toISOString().slice(0, 10);

  return <ModulePage active="Reports" eyebrow="SALES INTELLIGENCE" title="Reports" intro="Role-scoped realised price, team performance, booking activity and inventory reports.">
    <div className="overview-controls">
      <form method="get" className="management-form compact-form">
        <label className="management-field"><span>Select a week</span><input type="date" name="week" defaultValue={week} /></label>
        <button className="management-button">Show week</button>
      </form>
      <a className="management-primary-link" href={`/api/reports/weekly?week=${week}`}>Download weekly CSV</a>
    </div>
    <Metrics items={[
      { label: "Confirmed bookings", value: String(bookings.length) },
      { label: "Selected week", value: String(weekly.length) },
      { label: "Selected week discount", value: money(weeklyDiscount) },
      { label: "Portfolio realised revenue", value: money(allRealised) },
    ]} />
    <Panel title="Weekly realised-price report" note={`${weekly.length} bookings, week of ${range.start.toLocaleDateString("en-IN")}`}>
      <DataTable headers={["Booking date", "Unit", "Tower", "Representative", "List price", "Realised price", "Discount", "Reason"]} rows={weekly.map((booking) => [
        booking.bookedAt.toLocaleDateString("en-IN"), booking.unit.code, booking.unit.tower?.name ?? "—", booking.representative.name,
        money(booking.listPrice.toNumber()), money(booking.realisedPrice.toNumber()), `${booking.approvedDiscountPercent.toString()}%`, booking.discountReason ?? "—",
      ])} />
    </Panel>
    <div className="management-columns">
      <Panel title="Discount by representative">
        <DataTable headers={["Representative", "Bookings", "Realised sales", "Discount given"]} rows={[...byRep].map(([name, data]) => [name, data.count, money(data.realised), money(data.discount)])} />
      </Panel>
      <Panel title="Discount by tower">
        <DataTable headers={["Tower", "Bookings", "Realised sales", "Discount given"]} rows={[...byTower].map(([name, data]) => [name, data.count, money(data.realised), money(data.discount)])} />
      </Panel>
    </div>
    <Panel title="Discount by reason">
      <DataTable headers={["Reason", "Bookings", "Discount given"]} rows={[...byReason].map(([reason, data]) => [reason, data.count, money(data.discount)])} />
    </Panel>
    <div className="management-columns">
      <Panel title="Inventory distribution">
        <DataTable headers={["Status", "Units", "Portfolio share"]} rows={statusRows.map((row) => [row.status.replaceAll("_", " "), row.count, `${totalUnits ? (row.count / totalUnits * 100).toFixed(1) : "0.0"}%`])} />
      </Panel>
      <Panel title="Discount requests">
        <DataTable headers={["Project", "Tower / unit", "Requested", "Status", "Reason"]} rows={requests.slice(0, 20).map((request) => [request.project.name, `${request.unit.tower?.name ?? "—"} · ${request.unit.code}`, `${request.discountPercent.toString()}%`, request.status, request.reason])} />
      </Panel>
    </div>
    <p className="empty-note">All weekly figures use persisted confirmed bookings and their locked list and realised price snapshots. Overall discount rate: {allList ? ((1 - allRealised / allList) * 100).toFixed(1) : "0.0"}%.</p>
  </ModulePage>;
}
