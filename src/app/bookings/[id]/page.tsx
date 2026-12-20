import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelBooking } from "@/app/management-actions";
import { ModulePage, Panel, money } from "@/components/management/module-ui";
import { requireUser } from "@/lib/auth";
import { getVisibleBooking } from "@/lib/portfolio-data";
import { PAYMENT_PLANS } from "@/lib/payment-plans";

export default async function BookingDetailsPage({ params }: PageProps<"/bookings/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const booking = await getVisibleBooking(user, id);
  if (!booking) notFound();
  const applicantRows = booking.applicants.map(applicant=><article key={applicant.id}><strong>{applicant.name}</strong><span>{applicant.isPrimary?"Primary applicant":"Co-applicant"} · {applicant.email??"No email provided"} · {applicant.phone??"No phone provided"}</span></article>);
  return <ModulePage active="Bookings" eyebrow="BOOKING DETAILS" title={booking.reference} intro={`${booking.project.name} · ${booking.unit.code} · ${booking.status.toLowerCase()}`}>
    <div className="overview-controls"><Link href="/bookings" className="management-primary-link">← Booking register</Link><div className="booking-detail-actions"><a href={`/api/bookings/${booking.id}/cost-sheet`} className="management-primary-link">Booking confirmation / cost sheet PDF</a>{booking.status==="CONFIRMED"&&<form action={cancelBooking}><input type="hidden" name="bookingId" value={booking.id}/><button className="booking-cancel">Cancel booking</button></form>}</div></div>
    <div className="management-columns"><Panel title="Residence and price snapshot"><div className="detail-list"><div><span>Project</span><strong>{booking.project.name} · {booking.project.location}</strong></div><div><span>Tower / floor</span><strong>{booking.unit.tower?.name??"—"} ({booking.unit.tower?.code??"—"}) · {booking.unit.floor}</strong></div><div><span>Configuration</span><strong>{booking.unit.configuration} · {booking.unit.areaSqFt.toLocaleString("en-IN")} sq ft · {booking.unit.view}</strong></div><div><span>Representative</span><strong>{booking.representative.name}</strong></div><div><span>Booking date</span><strong>{booking.bookedAt.toLocaleString("en-IN")}</strong></div><div><span>Current status</span><strong>{booking.status}</strong></div><div><span>Original list price</span><strong>{money(booking.listPrice.toNumber())}</strong></div><div><span>Approved discount</span><strong>{booking.approvedDiscountPercent.toString()}% · {booking.discountReason??"No discount"}</strong></div><div><span>Locked realised price</span><strong>{money(booking.realisedPrice.toNumber())}</strong></div></div></Panel>
      <Panel title="Buyer and co-applicants"><div className="applicant-list">{applicantRows.length?applicantRows:<p className="empty-note">No applicant details saved.</p>}</div></Panel></div>
    <Panel title="Payment plan" note={PAYMENT_PLANS[booking.paymentPlan as keyof typeof PAYMENT_PLANS]?.label ?? booking.paymentPlan}><div className="payment-plan-list">{booking.paymentMilestones.map(item=><article key={item.id}><div><strong>{item.name}</strong><span>{item.dueDate?.toLocaleDateString("en-IN")??"Schedule date to be confirmed"}</span></div><strong>{item.duePercent.toString()}% · {money(booking.realisedPrice.toNumber()*item.duePercent.toNumber()/100)}</strong></article>)}</div></Panel>
  </ModulePage>;
}
