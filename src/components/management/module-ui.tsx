import type { ReactNode } from "react";
import { Navigation } from "@/components/layout/navigation";
import { requireUser } from "@/lib/auth";

export const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
export async function ModulePage({ active, eyebrow, title, intro, children }: { active: string; eyebrow: string; title: string; intro: string; children: ReactNode }) {
  const user = await requireUser();
  return <><Navigation active={active} identity={{ name: user.name, role: user.role }} /><main className="dashboard-shell management-shell"><header className="management-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="subtitle">{intro}</p></div></header>{children}</main></>;
}
export function Metrics({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return <section className="management-metrics">{items.map((item) => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong>{item.note && <small>{item.note}</small>}</div>)}</section>;
}
export function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="section-panel management-panel"><div className="section-heading"><div><p className="eyebrow">AURUM PROPERTY GROUP</p><h2>{title}</h2></div>{note && <span className="muted-label">{note}</span>}</div>{children}</section>;
}
export function DataTable({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return <div className="table-scroll management-table"><table><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>) : <tr><td colSpan={headers.length}>No records available for this view.</td></tr>}</tbody></table></div>;
}
export function Field({ label, name, type = "text", required = false, defaultValue, options, multiple = false, min, max, step }: { label: string; name: string; type?: string; required?: boolean; defaultValue?: string | number; options?: { value: string; label: string }[]; multiple?: boolean; min?: number | string; max?: number | string; step?: number | string }) {
  return <label className="management-field"><span>{label}</span>{options ? <select name={name} required={required} defaultValue={defaultValue} multiple={multiple}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input name={name} type={type} required={required} defaultValue={defaultValue} min={min} max={max} step={step} />}</label>;
}
