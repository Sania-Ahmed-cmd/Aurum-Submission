"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PAYMENT_PLANS } from "@/lib/payment-plans";
import type { InventoryUnit } from "@/types/inventory";

export function UnitBookingModal({ unit, action }: { unit: InventoryUnit; action: (data: FormData) => void | Promise<void> }) {
  const [discount, setDiscount] = useState("");
  const [plan, setPlan] = useState("CONSTRUCTION_LINKED");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = ""; };
  }, [open]);
  return <>
    <button type="button" className="management-button" onClick={() => setOpen(true)}>Book Now</button>
    {open && typeof document !== "undefined" && createPortal(<div className="booking-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}><section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
      <h2 id="booking-modal-title">Confirm Unit Booking</h2><p>{unit.projectName} · {unit.towerName} Tower · Floor {unit.floor} · {unit.code}</p>
      <form action={async (data) => { await action(data); setOpen(false); }} className="management-form"><input type="hidden" name="unitId" value={unit.id}/>
        <label className="management-field"><span>Buyer full name</span><input name="buyerName" minLength={2} required autoComplete="name"/></label>
        <label className="management-field"><span>Buyer phone</span><input name="buyerPhone" type="tel" required autoComplete="tel"/></label>
        <label className="management-field"><span>Buyer email</span><input name="buyerEmail" type="email" required autoComplete="email"/></label>
        <label className="management-field"><span>Co-applicant name (optional)</span><input name="coApplicant"/></label>
        <label className="management-field"><span>Approved discount</span>
          <select name="discountRequestId" value={discount} onChange={e => setDiscount(e.target.value)}>
            <option value="">No discount</option>
            {unit.approvals?.map(a => <option key={a.id} value={a.id}>{a.percent}% approved</option>)}
          </select>
        </label>
        <a href={"/api/cost-sheets/estimate?" + new URLSearchParams({ unitId: unit.id, paymentPlan: plan, discountRequestId: discount })}>Download cost sheet</a>
        <label className="management-field"><span>Payment plan</span><select name="paymentPlan" value={plan} onChange={e => setPlan(e.target.value)}>{Object.entries(PAYMENT_PLANS).map(([key, plan]) => <option key={key} value={key}>{plan.label}</option>)}</select></label>
        <div className="booking-modal-actions"><button type="button" className="management-secondary-button" onClick={() => setOpen(false)}>Cancel</button><button className="management-button">Confirm Booking</button></div>
      </form>
    </section></div>, document.body)}
  </>;
}
