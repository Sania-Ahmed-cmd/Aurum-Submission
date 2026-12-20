"use client";

import { useState } from "react";
import { PAYMENT_PLANS } from "@/lib/payment-plans";

type UnitOption = { id: string; code: string; project: string; tower: string; floor: number; configuration: string; areaSqFt: number; facing: string; view: string; currentPrice: number };
type DiscountOption = { id: string; unitId: string; code: string; discountPercent: number };
type Props = { units: UnitOption[]; approvedDiscounts: DiscountOption[]; action: (data: FormData) => void | Promise<void> };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export function BookingForm({ units, approvedDiscounts, action }: Props) {
  const [unitId, setUnitId] = useState(units[0]?.id ?? "");
  const [paymentPlan, setPaymentPlan] = useState<keyof typeof PAYMENT_PLANS>("CONSTRUCTION_LINKED");
  const unit = units.find((item) => item.id === unitId);
  const discounts = approvedDiscounts.filter((discount) => discount.unitId === unitId);
  const [discountId, setDiscountId] = useState("");
  const discount = discounts.find((item) => item.id === discountId);
  const price = unit?.currentPrice ?? 0;
  const realised = price * (1 - (discount?.discountPercent ?? 0) / 100);
  return <form action={action} className="management-form">
    <label className="management-field"><span>Available released unit</span><select name="unitId" value={unitId} onChange={(event) => { setUnitId(event.target.value); setDiscountId(""); }} required>
      {units.map((item) => <option key={item.id} value={item.id}>{item.project} · {item.tower} · {item.code} · {money(item.currentPrice)}</option>)}
    </select></label>
    {unit && <div className="booking-price-preview"><div><span>{unit.code} · {unit.project}</span><a href={`/api/cost-sheets/estimate?unitId=${encodeURIComponent(unit.id)}&paymentPlan=${paymentPlan}${discountId ? `&discountRequestId=${encodeURIComponent(discountId)}` : ""}`}>Download cost sheet</a></div><p>{unit.tower} Tower · Floor {unit.floor} · {unit.configuration} · {unit.areaSqFt.toLocaleString("en-IN")} sq ft · {unit.facing} facing · {unit.view} view</p><dl><div><dt>Current list price</dt><dd>{money(price)}</dd></div><div><dt>Discounted realised price</dt><dd>{money(realised)}</dd></div></dl></div>}
    <label className="management-field"><span>Primary buyer</span><input name="buyerName" required /></label>
    <label className="management-field"><span>Buyer email</span><input name="buyerEmail" type="email" required /></label>
    <label className="management-field"><span>Buyer phone</span><input name="buyerPhone" type="tel" required /></label>
    <label className="management-field"><span>Co-applicant name</span><input name="coApplicant" /></label>
    <label className="management-field"><span>Approved discount</span><select name="discountRequestId" value={discountId} onChange={(event) => setDiscountId(event.target.value)}><option value="">No discount</option>{discounts.map((item) => <option key={item.id} value={item.id}>{item.discountPercent}% approved</option>)}</select></label>
    <label className="management-field"><span>Payment plan</span><select name="paymentPlan" value={paymentPlan} onChange={(event) => setPaymentPlan(event.target.value as keyof typeof PAYMENT_PLANS)} required>{Object.entries(PAYMENT_PLANS).map(([key, plan]) => <option key={key} value={key}>{plan.label}</option>)}</select></label>
    <button className="management-button" disabled={!unit}>Confirm booking and lock price</button>
    {!unit && <p className="empty-note">No released and available units are assigned to your projects.</p>}
  </form>;
}
