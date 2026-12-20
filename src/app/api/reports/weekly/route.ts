import { requireUser } from "@/lib/auth";
import { getVisibleBookings } from "@/lib/portfolio-data";
import { getMondayWeekRange } from "@/lib/week-range";

function csvCell(value: string | number) { return `"${String(value).replaceAll('"','""')}"`; }

export async function GET(request: Request) {
  const user = await requireUser();
  const params = new URL(request.url).searchParams;
  const range = getMondayWeekRange(params.get("week") ?? undefined);
  if (!range) return new Response("Invalid week date; use YYYY-MM-DD.", { status: 400 });
  const bookings=await getVisibleBookings(user,{status:"CONFIRMED",bookedAt:{gte:range.start,lt:range.end}});
  bookings.sort((a,b)=>a.bookedAt.getTime()-b.bookedAt.getTime());
  const lines=[["Booking date","Reference","Project","Unit","Tower","Buyer","Representative","List price","Realised price","Discount percent","Discount amount","Discount reason"],...bookings.map(b=>[b.bookedAt.toISOString().slice(0,10),b.reference,b.project.name,b.unit.code,b.unit.tower?.name??"",b.applicants.find(a=>a.isPrimary)?.name??"",b.representative.name,b.listPrice.toString(),b.realisedPrice.toString(),b.approvedDiscountPercent.toString(),(b.listPrice.toNumber()-b.realisedPrice.toNumber()).toFixed(2),b.discountReason??""])];
  return new Response(lines.map(row=>row.map(csvCell).join(",")).join("\r\n"),{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=aurum-weekly-realised-price.csv","Cache-Control":"private, no-store"}});
}
