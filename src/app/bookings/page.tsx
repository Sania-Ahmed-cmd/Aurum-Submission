import Link from "next/link";
import { BookingStatus, Prisma } from "@prisma/client";
import { cancelBooking } from "@/app/management-actions";
import { DataTable, Field, ModulePage, Panel, money } from "@/components/management/module-ui";
import { requireUser } from "@/lib/auth";
import { getVisibleBookings } from "@/lib/portfolio-data";
import { PAYMENT_PLANS } from "@/lib/payment-plans";

export default async function BookingsPage({ searchParams }: PageProps<"/bookings">) {
  const user = await requireUser();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const status: BookingStatus | undefined = params.status === "CONFIRMED" ? BookingStatus.CONFIRMED : params.status === "CANCELLED" ? BookingStatus.CANCELLED : undefined;
  const where: Prisma.BookingWhereInput = {
    ...(status ? { status } : {}),
    ...(query ? { OR: [
      { reference: { contains: query, mode: "insensitive" } },
      { unit: { code: { contains: query, mode: "insensitive" } } },
      { project: { name: { contains: query, mode: "insensitive" } } },
      { applicants: { some: { name: { contains: query, mode: "insensitive" } } } },
    ] } : {}),
  };
  const bookings = await getVisibleBookings(user, where);
  return <ModulePage active="Bookings" eyebrow="SALES OPERATIONS" title="Bookings" intro="Confirmed sales, buyer records, locked prices and payment schedules.">
    <Panel title="Booking register" note={`${bookings.length} records`}><form method="get" className="booking-search"><Field label="Search reference, unit or buyer" name="q" defaultValue={query}/><Field label="Booking status" name="status" options={[{value:"",label:"All statuses"},{value:"CONFIRMED",label:"Confirmed"},{value:"CANCELLED",label:"Cancelled"}]} defaultValue={status ?? ""}/><button className="management-button">Apply filters</button></form><DataTable headers={["Reference", "Unit / project", "Buyer", "Representative", "Booked", "List price", "Discount", "Realised", "Status", "Documents / actions"]} rows={bookings.map(booking=>[<Link key="ref" className="table-action" href={`/bookings/${booking.id}`}>{booking.reference}</Link>,<span key="unit-project">{booking.unit.code} · {booking.unit.tower?.name ?? "—"}<br/>{booking.project.name}</span>,booking.applicants.find(a=>a.isPrimary)?.name ?? "—",booking.representative.name,booking.bookedAt.toLocaleDateString("en-IN"),money(booking.listPrice.toNumber()),`${booking.approvedDiscountPercent.toString()}%`,money(booking.realisedPrice.toNumber()),booking.status,<span key="actions" className="booking-actions"><a className="table-action" href={`/api/bookings/${booking.id}/cost-sheet`}>Cost sheet PDF</a>{booking.status==="CONFIRMED"&&<form action={cancelBooking}><input type="hidden" name="bookingId" value={booking.id}/><button className="booking-cancel">Cancel booking</button></form>}</span>])} /></Panel>
    <Panel title="Payment plans" note="Milestones are stored per booking"><DataTable headers={["Booking", "Unit", "Buyer", "Realised price", "Payment plan", "Payment schedule"]} rows={bookings.map(booking=>[booking.reference,booking.unit.code,booking.applicants.find(a=>a.isPrimary)?.name ?? "—",money(booking.realisedPrice.toNumber()),PAYMENT_PLANS[booking.paymentPlan as keyof typeof PAYMENT_PLANS]?.label ?? booking.paymentPlan,booking.paymentMilestones.map((milestone)=>`${milestone.duePercent.toString()}% ${milestone.name}`).join(" · ")])} /></Panel>
  </ModulePage>;
}
