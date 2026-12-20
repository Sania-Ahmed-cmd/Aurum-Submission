import { costLines } from "@/lib/sales-policy";
import { requireUser } from "@/lib/auth";
import { getVisibleBooking } from "@/lib/portfolio-data";
import { PAYMENT_PLANS } from "@/lib/payment-plans";

const safe = (value: string) => value.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
const line = (text: string, x: number, y: number, size = 11, font = "F1") => `BT /${font} ${size} Tf ${x} ${y} Td (${safe(text)}) Tj ET\n`;

export async function GET(_request: Request, { params }: RouteContext<"/api/bookings/[id]/cost-sheet">) {
  const user = await requireUser();
  const { id } = await params;
  const booking = await getVisibleBooking(user, id);
  if (!booking) return new Response("Not found", { status: 404 });
  const buyer=booking.applicants.find(a=>a.isPrimary);
  const list=booking.listPrice.toNumber(), realised=booking.realisedPrice.toNumber();
  let content="";
  content+=line("AURUM PROPERTY GROUP",50,780,18,"F2");
  content+=line("BOOKING COST SHEET",50,750,13,"F2");
  content+=line(`Booking reference: ${booking.reference}`,50,716,11);
  content+=line(`Date: ${booking.bookedAt.toLocaleDateString("en-IN")}`,50,696);
  content+=line(`Project: ${booking.project.name} - ${booking.project.location}`,50,672);
  content+=line(`Residence: ${booking.unit.code} | ${booking.unit.tower?.name??"Tower"} | Floor ${booking.unit.floor}`,50,652);
  content+=line(`Configuration: ${booking.unit.configuration} | ${booking.unit.areaSqFt} sq ft`,50,632);
  content+=line(`Primary applicant: ${buyer?.name??"-"}`,50,602);
  content+=line(`Co-applicants: ${booking.applicants.filter(a=>!a.isPrimary).map(a=>a.name).join(", ")||"-"}`,50,582);
  content+=line("PRICE SUMMARY",50,542,12,"F2");
  content+=line(`List price: INR ${list.toLocaleString("en-IN")}`,50,516);
  content+=line(`Approved discount: ${booking.approvedDiscountPercent.toString()}%`,50,494);
  content+=line(`Discount reason: ${booking.discountReason??"No discount"}`,50,472);
  content+=line(`Realised price: INR ${realised.toLocaleString("en-IN")}`,50,444,14,"F2");
  content+=line(`PAYMENT PLAN: ${PAYMENT_PLANS[booking.paymentPlan as keyof typeof PAYMENT_PLANS]?.label ?? booking.paymentPlan}`,50,400,12,"F2");
  let y=374;
  for(const milestone of booking.paymentMilestones){content+=line(`${milestone.name}: ${milestone.duePercent.toString()}% - INR ${(realised*milestone.duePercent.toNumber()/100).toLocaleString("en-IN")}`,50,y);y-=22;}
  content+=line(`Sales representative: ${booking.representative.name}`,50,80);
  content+=line("Prepared from the recorded booking price snapshot. Subject to the signed agreement.",50,54,9);
  content += line("Illustrative charges (separate from instalments)", 50, 288, 10, "F2");
  costLines(realised).forEach(([label, amount], index) => {
    content += line(label + ": INR " + amount.toLocaleString("en-IN"), 50, 268 - index * 20, 11, index === 4 ? "F2" : "F1");
  });
  const objects =["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",`<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let pdf="%PDF-1.4\n"; const offsets=[0];
  for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${objects[i]}\nendobj\n`;}
  const xref=pdf.length;pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,"0")} 00000 n \n`).join("")+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Response(new TextEncoder().encode(pdf),{headers:{"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${booking.reference}-cost-sheet.pdf"`,"Cache-Control":"private, no-store"}});
}
