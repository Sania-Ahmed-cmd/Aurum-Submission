"use client";

import { useMemo, useState } from "react";
import { DISCOUNT_REASONS } from "@/lib/discount-policy";

type DiscountUnit = { id: string; code: string; currentPrice: number; projectName: string; towerName: string };
type Props = { units: DiscountUnit[]; action: (formData: FormData) => void | Promise<void>; approvalLimit: number; initialUnitId?: string };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export function DiscountRequestForm({ units, action, approvalLimit, initialUnitId }: Props) {
  const [unitId, setUnitId] = useState(units.some((unit) => unit.id === initialUnitId) ? initialUnitId! : units[0]?.id ?? "");
  const [percent, setPercent] = useState("");
  const unit = units.find((item) => item.id === unitId);
  const amount = useMemo(() => unit ? unit.currentPrice * (Number(percent) || 0) / 100 : 0, [percent, unit]);
  return <form action={action} className="management-form">
    <label className="management-field"><span>Released unit</span><select name="unitId" value={unitId} onChange={(event) => setUnitId(event.target.value)} required>
      {units.map((item) => <option key={item.id} value={item.id}>{item.projectName} · {item.towerName} · {item.code}</option>)}
    </select></label>
    {unit && <div className="discount-price-preview" aria-live="polite"><span>{unit.projectName} · {unit.code}</span><div><small>Original list price</small><strong>{money(unit.currentPrice)}</strong></div><div><small>Requested discount</small><strong>{money(amount)} · {Number(percent || 0).toFixed(2)}%</strong></div><div><small>Proposed final price</small><strong>{money(unit.currentPrice - amount)}</strong></div></div>}
    <label className="management-field"><span>Requested discount (%)</span><select name="discountPercent" value={percent} onChange={(event) => setPercent(event.target.value)} required><option value="">Select a percentage</option>{[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5].map((value) => <option key={value} value={value}>{value}%</option>)}</select></label>
    <label className="management-field"><span>Reason for request</span><select name="reason" required defaultValue=""><option value="" disabled>Select a reason</option>{DISCOUNT_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label>
    <p className="empty-note">Discounts up to {approvalLimit}% are approved within your authority. Larger requests go to a manager for review.</p>
    <button className="management-button" disabled={!unit}>Submit discount request</button>
  </form>;
}
