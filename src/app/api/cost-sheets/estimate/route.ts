import { costLines } from "@/lib/sales-policy";
import { Role, UnitStatus } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { assertProjectAccess } from "@/lib/access-control";
import { prisma } from "@/lib/prisma";
import { getPaymentPlan, PAYMENT_PLANS } from "@/lib/payment-plans";

const safe = (value: string) => value.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
const line = (text: string, x: number, y: number, size = 11, font = "F1") => `BT /${font} ${size} Tf ${x} ${y} Td (${safe(text)}) Tj ET\n`;

export async function GET(request: Request) {
  const user = await requireUser();
  if (user.role !== Role.SALES_REPRESENTATIVE) return new Response("Not found", { status: 404 });
  const unitId = new URL(request.url).searchParams.get("unitId");
  if (!unitId) return new Response("A unitId is required", { status: 400 });
  const params = new URL(request.url).searchParams;
  const paymentPlanKey = params.get("paymentPlan") ?? "CONSTRUCTION_LINKED";
  if (!Object.hasOwn(PAYMENT_PLANS, paymentPlanKey)) return new Response("Unknown payment plan", { status: 400 });
  const unit = await prisma.unit.findFirst({ where: { id: unitId, project: { active: true }, status: UnitStatus.AVAILABLE, releasePhase: { is: { released: true } } }, include: { project: true, tower: true, releasePhase: true } });
  if (!unit) return new Response("Unit not found or unavailable", { status: 404 });
  await assertProjectAccess(unit.projectId);
  const discountRequestId = params.get("discountRequestId");
  const approvedDiscount = discountRequestId ? await prisma.discountRequest.findFirst({ where: { id: discountRequestId, unitId: unit.id, requesterId: user.id, status: "APPROVED" }, select: { discountPercent: true, reason: true } }) : null;
  if (discountRequestId && !approvedDiscount) return new Response("Approved discount not found for this unit", { status: 400 });
  const paymentPlan = getPaymentPlan(paymentPlanKey);
  const listPrice = unit.currentPrice.toNumber();
  const percent = approvedDiscount?.discountPercent.toNumber() ?? 0;
  const discountAmount = listPrice * percent / 100;
  const realisedPrice = listPrice - discountAmount;
  let content = "";
  content += line("AURUM PROPERTY GROUP", 50, 780, 18, "F2");
  content += line("PRE-BOOKING COST ESTIMATE", 50, 750, 13, "F2");
  content += line(`Project: ${unit.project.name} - ${unit.project.location}`, 50, 712);
  content += line(`Residence: ${unit.code} | ${unit.tower?.name ?? "Tower"} | Floor ${unit.floor}`, 50, 690);
  content += line(`Configuration: ${unit.configuration} | ${unit.areaSqFt} sq ft | ${unit.facing} | ${unit.view}`, 50, 668);
  content += line(`Release phase: ${unit.releasePhase?.name ?? "Not assigned"}`, 50, 646);
  content += line("PRICE SUMMARY", 50, 600, 12, "F2");
  content += line(`List price: INR ${listPrice.toLocaleString("en-IN")}`, 50, 574);
  content += line(`Approved discount: ${percent}% - INR ${discountAmount.toLocaleString("en-IN")}`, 50, 552);
  content += line(`Proposed realised price: INR ${realisedPrice.toLocaleString("en-IN")}`, 50, 530, 13, "F2");
  content += line(`Payment plan: ${paymentPlan.label}`, 50, 496, 11, "F2");
  paymentPlan.milestones.forEach((milestone, index) => content += line(`${milestone.name}: ${milestone.duePercent}% - INR ${(realisedPrice * milestone.duePercent / 100).toLocaleString("en-IN")}`, 50, 470 - index * 22));
  content += line(`Discount reason: ${approvedDiscount?.reason ?? "No discount selected"}`, 50, 370, 9);
  content += line("Estimate only. Final list price is locked at booking.", 50, 350, 9);
  content += line("Illustrative charges (separate from instalments)", 50, 320, 10, "F2");
  costLines(realisedPrice).forEach(([label, amount], index) => {
    content += line(label + ": INR " + amount.toLocaleString("en-IN"), 50, 300 - index * 20, 11, index === 4 ? "F2" : "F1");
  });
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>", `<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let pdf = "%PDF-1.4\n"; const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length; pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${unit.code}-estimate.pdf"`, "Cache-Control": "private, no-store" } });
}
