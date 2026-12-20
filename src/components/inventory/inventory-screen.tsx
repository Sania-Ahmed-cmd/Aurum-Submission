"use client";

import { useFormStatus } from "react-dom";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Navigation } from "@/components/layout/navigation";
import type { InventoryProject, InventoryStatus, InventoryUnit } from "@/types/inventory";
import { UnitBookingModal } from "@/components/inventory/unit-booking-modal";
import { UnitBlueprint } from "@/components/inventory/unit-blueprint";

const statuses: InventoryStatus[] = ["Available", "Booked", "Blocked", "On Hold", "Cancelled"];
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
type FilterOption = string | { value: string; label: string };
type Filters = { project: string; tower: string; floor: string; configuration: string; facing: string; view: string; status: string; search: string };
const emptyFilters: Filters = { project: "All projects", tower: "All towers", floor: "All floors", configuration: "All BHK", facing: "All facings", view: "All views", status: "All statuses", search: "" };

function FilterSelect({ label, value, values, onChange, statusFilter = false }: { label: string; value: string; values: FilterOption[]; onChange: (value: string) => void; statusFilter?: boolean }) {
  return <label className="inventory-filter"><span>{label}</span><select className={statusFilter && value !== "All statuses" ? `status-${statusSlug(value as InventoryStatus)}` : undefined} value={value} onChange={(event) => onChange(event.target.value)}>{values.map((option) => {
    const optionValue = typeof option === "string" ? option : option.value;
    const optionLabel = typeof option === "string" ? option : option.label;
    return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
  })}</select></label>;
}

function statusSlug(status: InventoryStatus | "Unreleased") {
  return status.toLowerCase().replaceAll(" ", "-");
}

function ReleaseButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="management-button" disabled={pending}>
    {pending ? "Releasing..." : "Release unit"}
  </button>;
}

function UnitDetail({ unit, onClose, canRequestDiscount, createBookingAction, releaseUnitAction, isAdmin }: { unit: InventoryUnit; onClose: () => void; canRequestDiscount: boolean; createBookingAction?: (data: FormData) => void | Promise<void>; releaseUnitAction?: (data: FormData) => void | Promise<void>; isAdmin: boolean }) {
  return <aside className="unit-detail" aria-label={`Unit details for ${unit.code}`}>
    <div className="detail-topline"><span className="eyebrow">UNIT RECORD</span><button className="detail-close" type="button" onClick={onClose} aria-label="Close unit details">×</button></div>
    <div className="detail-code-row"><div><h2>{unit.code}</h2><p>{unit.projectName}</p></div><span className={`detail-status status-${statusSlug(unit.displayStatus ?? unit.status)}`}><i />{unit.displayStatus ?? unit.status}</span></div>
    <p className="detail-location">{unit.towerName} Tower · Floor {unit.floor} · {unit.projectLocation}</p>
    <div className="detail-rule" />
    <div className="detail-specs"><div><small>CONFIGURATION</small><strong>{unit.configuration}</strong></div><div><small>CARPET AREA</small><strong>{unit.areaSqFt.toLocaleString("en-IN")} sq ft</strong></div><div><small>FACING</small><strong>{unit.facing}</strong></div><div><small>VIEW</small><strong>{unit.view}</strong></div><div><small>BASE PRICE</small><strong>{money.format(unit.basePrice)}</strong></div><div><small>CURRENT PRICE</small><strong>{money.format(unit.currentPrice)}</strong></div><div className="phase-spec"><small>RELEASE PHASE</small><strong>{unit.releasePhase}</strong></div></div>
    {isAdmin && <section className="admin-unit-record"><h3>Administrator unit record</h3><p>Unit: {unit.code} · {unit.projectName} · {unit.towerName} Tower · Floor {unit.floor}</p>{unit.status === "Booked" && <dl><dt>Buyer</dt><dd>{unit.adminDetails?.buyerName ?? "Not available"}</dd><dt>Phone</dt><dd>{unit.adminDetails?.buyerPhone ?? "Not available"}</dd><dt>Email</dt><dd>{unit.adminDetails?.buyerEmail ?? "Not available"}</dd><dt>Sales representative</dt><dd>{unit.adminDetails?.representative ?? "Not available"}</dd><dt>Booking date</dt><dd>{unit.adminDetails?.bookedAt ?? "Not available"}</dd><dt>Final booked price</dt><dd>{unit.adminDetails?.bookedPrice === null ? "Not available" : money.format(unit.adminDetails?.bookedPrice ?? 0)}</dd></dl>}{unit.status === "On Hold" && <dl><dt>Placed on hold by</dt><dd>{unit.adminDetails?.holdActor ?? "Not available"}</dd><dt>Hold reason</dt><dd>{unit.adminDetails?.holdReason ?? "Not available"}</dd><dt>Hold created</dt><dd>{unit.adminDetails?.holdCreatedAt ?? "Not available"}</dd><dt>Hold expiry</dt><dd>{unit.adminDetails?.holdExpiresAt ?? "Not available"}</dd></dl>}{unit.status === "Available" && <p>Available</p>}{(unit.status === "Blocked" || unit.status === "Cancelled") && <p>{unit.status} · {unit.adminDetails?.statusReason ?? "Not available"}</p>}</section>}
    <div className="history-heading"><div><span className="eyebrow">UNIT TIMELINE</span><h3>Status history</h3></div>{unit.status === "Cancelled" && <span className="history-flag">REBOOKABLE</span>}</div>
    <ol className={`unit-history ${unit.status === "Cancelled" ? "cancel-history" : ""}`}>{unit.history.map((entry, index) => <li key={`${entry.status}-${entry.date}`}><span className={`history-marker status-${statusSlug(entry.status)}`} /><div><strong>{entry.status}</strong><time>{entry.date}</time><p>{entry.note}</p></div>{index < unit.history.length - 1 && <span className="history-connector" />}</li>)}</ol>
    {canRequestDiscount && unit.status === "Available" && unit.releasePhaseReleased && createBookingAction && <UnitBookingModal unit={unit} action={createBookingAction} />}
    {canRequestDiscount && unit.status === "Available" && unit.releasePhaseReleased && <UnitBlueprint unit={unit} />}
    {isAdmin && unit.status === "Available" && unit.displayStatus === "Unreleased" && releaseUnitAction && (
      <form key={unit.id} action={releaseUnitAction}>
        <input type="hidden" name="unitId" value={unit.id} />
        <ReleaseButton />
      </form>
    )}
    {canRequestDiscount && unit.status === "Available" && unit.releasePhaseReleased && <Link className="management-primary-link" href={`/discounts?unitId=${encodeURIComponent(unit.id)}`}>Request a discount for this unit</Link>}
    <p className="detail-footnote">Live database inventory</p>
  </aside>;
}

export function InventoryScreen({ projects: inventoryProjects, units: inventoryUnits, previewCodes = {}, unassignedUnitCount = 0, canRequestDiscount = false, createBookingAction, releaseUnitAction, isAdmin = false, identity }: { projects: InventoryProject[]; units: InventoryUnit[]; previewCodes?: Record<string, { code: string; label: InventoryStatus | "Unreleased" }[]>; unassignedUnitCount?: number; canRequestDiscount?: boolean; createBookingAction?: (data: FormData) => void | Promise<void>; releaseUnitAction?: (data: FormData) => void | Promise<void>; isAdmin?: boolean; identity?: { name: string; role: string } | null }) {
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [selectedId, setSelectedId] = useState<string | null>(inventoryUnits[0]?.id ?? null);
  const setFilter = (key: keyof Filters, value: string) => setFilters((current) => ({ ...current, [key]: value, ...(key === "project" ? { tower: "All towers", floor: "All floors" } : {}), ...(key === "tower" ? { floor: "All floors" } : {}) }));

  const filteredWithoutStatus = useMemo(() => inventoryUnits.filter((unit) =>
    (filters.project === "All projects" || unit.projectId === filters.project) &&
    (filters.tower === "All towers" || unit.towerId === filters.tower) &&
    (filters.floor === "All floors" || unit.floor === Number(filters.floor)) &&
    (filters.configuration === "All BHK" || unit.configuration === filters.configuration) &&
    (filters.facing === "All facings" || unit.facing === filters.facing) &&
    (filters.view === "All views" || unit.view === filters.view) &&
    (!filters.search || unit.code.toLowerCase().includes(filters.search.trim().toLowerCase())),
  ), [filters, inventoryUnits]);
  const filteredUnits = useMemo(() => filteredWithoutStatus.filter((unit) => filters.status === "All statuses" || unit.status === filters.status), [filteredWithoutStatus, filters.status]);
  const selectedUnit = filteredUnits.find(unit => unit.id === selectedId);

  const projectOptions: FilterOption[] = [{ value: "All projects", label: "All projects" }, ...inventoryProjects.map((project) => ({ value: project.id, label: project.name }))];
  const relevantProjects = filters.project === "All projects" ? inventoryProjects : inventoryProjects.filter((project) => project.id === filters.project);
  const towers = relevantProjects.flatMap((project) => project.towers);
  const towerOptions: FilterOption[] = [{ value: "All towers", label: "All towers" }, ...towers.map((tower) => ({ value: tower.id, label: `${tower.name} Tower` }))];
  const selectedTowers = towers.filter((tower) => filters.tower === "All towers" || tower.id === filters.tower);
  const floors = [...new Set(selectedTowers.flatMap((tower) => Array.from({ length: tower.floors }, (_, index) => index + 1)))].sort((a, b) => a - b).map(String);
  const counts = statuses.reduce<Record<InventoryStatus, number>>((result, status) => {
    result[status] = filteredWithoutStatus.filter((unit) => unit.status === status).length;
    return result;
  }, { Available: 0, Booked: 0, Blocked: 0, "On Hold": 0, Cancelled: 0 });

  const showCodes = filters.status === "All statuses" && filters.configuration === "All BHK"
    && filters.facing === "All facings" && filters.view === "All views" && !filters.search;

  const grouped = relevantProjects.map((project) => ({
    project,
    towers: project.towers.filter((tower) => filters.tower === "All towers" || tower.id === filters.tower).map((tower) => ({
      tower,
      floors: Array.from({ length: tower.floors }, (_, index) => tower.floors - index).map((floor) => ({
        floor,
        codes: showCodes && (filters.floor === "All floors" || Number(filters.floor) === floor)
          ? previewCodes[tower.id + ":" + floor] ?? [] : [],
        units: filteredUnits.filter((unit) => unit.projectId === project.id && unit.towerId === tower.id && unit.floor === floor).sort((a, b) => a.code.localeCompare(b.code)),
      })),
    })),
  }));

  return <><Navigation active="Inventory" identity={identity} /><main className="inventory-shell">
    <div className="inventory-breadcrumb"><Link href="/">PORTFOLIO</Link><span>/</span><strong>INVENTORY</strong></div>
    <section className="inventory-heading"><div><p className="eyebrow">LIVE PORTFOLIO POSITION</p><h1>Inventory availability</h1><p className="subtitle">A floor-by-floor view of every residence across your portfolio.</p></div><div className="inventory-total"><strong>{filteredUnits.length}</strong><span>{Object.keys(previewCodes).length ? "available units" : "units in view"}</span></div></section>
    <section className="inventory-filterbar" aria-label="Inventory filters">
      <FilterSelect label="PROJECT" value={filters.project} values={projectOptions} onChange={(value) => setFilter("project", value)} />
      <FilterSelect label="TOWER" value={filters.tower} values={towerOptions} onChange={(value) => setFilter("tower", value)} />
      <FilterSelect label="FLOOR" value={filters.floor} values={["All floors", ...floors]} onChange={(value) => setFilter("floor", value)} />
      <FilterSelect label="CONFIGURATION" value={filters.configuration} values={["All BHK", "1 BHK", "2 BHK", "3 BHK", "4 BHK"]} onChange={(value) => setFilter("configuration", value)} />
      <FilterSelect label="FACING" value={filters.facing} values={["All facings", "North", "East", "South", "West", "North-East"]} onChange={(value) => setFilter("facing", value)} />
      <FilterSelect label="VIEW" value={filters.view} values={["All views", "Garden", "City skyline", "Pool", "Sea glimpse"]} onChange={(value) => setFilter("view", value)} />
      <FilterSelect label="STATUS" value={filters.status} values={["All statuses", ...statuses]} onChange={(value) => setFilter("status", value)} statusFilter />
      <label className="unit-search"><span>UNIT SEARCH</span><div><span aria-hidden="true">⌕</span><input value={filters.search} onChange={(event) => setFilter("search", event.target.value)} placeholder="Search unit code" aria-label="Search by unit code" /></div></label>
      <button className="clear-filters" type="button" onClick={() => setFilters(emptyFilters)}>Reset filters</button>
    </section>
    <section className="inventory-statusbar" aria-label="Unit status legend and live counts"><div className="status-legend-items">{statuses.map((status) => <span className="legend-item" key={status}><i className={`legend-swatch status-${statusSlug(status)}`} />{status}</span>)}{(!canRequestDiscount || Object.keys(previewCodes).length > 0) && <span className="legend-item"><i className="legend-swatch status-unreleased" />Unreleased</span>}</div><div className="live-counts">{statuses.map((status) => <span className={`status-${statusSlug(status)}`} key={status}><strong>{counts[status]}</strong><small>{status}</small></span>)}</div></section>
    <div className="inventory-workspace"><section className="matrix-content" aria-label="Floor-wise unit availability matrix">
      {grouped.length === 0 ? <div className="inventory-empty"><span>⌕</span><h2>No units match these filters</h2><p>Adjust the selected filters or reset to view the full portfolio.</p><button type="button" className="clear-filters" onClick={() => setFilters(emptyFilters)}>Clear filters</button></div> : grouped.map(({ project, towers: projectTowers }) => <section className="project-group" key={project.id}><header className="project-group-heading"><div><span className="project-marker" /><div><h2>{project.name}</h2><p>{project.location}</p></div></div><span>{projectTowers.reduce((total, tower) => total + tower.floors.reduce((floorTotal, floor) => floorTotal + floor.units.length, 0), 0)} units shown</span></header>
        {projectTowers.map(({ tower, floors: towerFloors }) => <section className="tower-group" key={tower.id}><header className="tower-heading"><div className="tower-monogram">{tower.code}</div><div><h3>{tower.name} Tower</h3><p>{towerFloors.length ? `${towerFloors.length} floors in view · ${tower.unitsPerFloor === null ? "unit counts vary by floor" : `${tower.unitsPerFloor} residences per floor`}` : "No matching residences"}</p></div></header>
          {towerFloors.map(({ floor, units, codes }) => (
            <div className="floor-row" key={tower.id + "-" + floor}>
              <div className="floor-label"><strong>{String(floor).padStart(2, "0")}</strong><span>FLOOR</span></div>
              <div className="floor-units">
                {[...units, ...codes].sort((a, b) => a.code.localeCompare(b.code)).map(unit => "label" in unit ? (
                  <span key={unit.code} className={`unit-tile status-${statusSlug(unit.label)} grid-preview`}
                    aria-label={unit.code + ", " + unit.label} title={unit.code + " - " + unit.label}>
                    <span>{unit.code}</span>
                  </span>
                ) : (
                  <button type="button" key={unit.id}
                    className={`unit-tile status-${statusSlug(unit.displayStatus ?? unit.status)} ${selectedId === unit.id ? "is-selected" : ""}`}
                    onClick={() => setSelectedId(unit.id)} aria-pressed={selectedId === unit.id}
                    aria-label={`${unit.code}, ${unit.displayStatus ?? unit.status}, ${unit.configuration}`}
                    title={`${unit.code} - ${unit.displayStatus ?? unit.status}`}>
                    <span>{unit.code}</span><i aria-hidden="true" />
                  </button>
                ))}
              </div>
              <span className="floor-count">{units.length} <small>{codes.length ? "available" : "units"}</small></span>
            </div>
          ))}
        </section>)}</section>)}
      <p className="matrix-caption">{canRequestDiscount && Object.keys(previewCodes).length ? "Blue units are unreleased. Only available units can be selected and counted." : "Select a unit to inspect specifications, pricing, release phase and status history."}</p>
    </section>{selectedUnit && <UnitDetail unit={selectedUnit} onClose={() => setSelectedId(null)} canRequestDiscount={canRequestDiscount} createBookingAction={createBookingAction} releaseUnitAction={releaseUnitAction} isAdmin={isAdmin} />}</div>
    <footer className="inventory-footer"><span>AURUM PROPERTY GROUP</span><span>Live inventory snapshot</span><span>Project assignments and released phases are enforced on the server.{unassignedUnitCount > 0 ? ` ${unassignedUnitCount} project ${unassignedUnitCount === 1 ? "unit is" : "units are"} not assigned to a tower and excluded from the floor matrix.` : ""}</span></footer>
  </main></>;
}
