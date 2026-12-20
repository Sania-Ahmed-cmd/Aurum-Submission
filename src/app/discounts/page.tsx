import { Role, UnitStatus } from "@prisma/client";
import { decideDiscount, setApprovalLimit, submitDiscount } from "@/app/management-actions";
import { DiscountRequestForm } from "@/components/management/discount-request-form";
import { DataTable, Field, ModulePage, Panel, money } from "@/components/management/module-ui";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function DiscountsPage({ searchParams }: PageProps<"/discounts">) {
  const user = await requireUser();
  const params = await searchParams;
  const initialUnitId = typeof params.unitId === "string" ? params.unitId : undefined;
  const projectIds = user.role === Role.ADMINISTRATOR ? undefined : user.projectAssignments.map((assignment) => assignment.projectId);
  const scope = projectIds ? { projectId: { in: projectIds } } : {};
  const [requests, available, managers, users] = await Promise.all([
    prisma.discountRequest.findMany({
      where: { ...scope, project: { active: true }, ...(user.role === Role.SALES_REPRESENTATIVE ? { requesterId: user.id } : {}) },
      include: { unit: { include: { tower: true } }, project: true, requester: { select: { name: true, approvalLimitPercent: true } }, decidedBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    user.role === Role.SALES_REPRESENTATIVE ? prisma.unit.findMany({
      where: { project: { active: true }, ...(projectIds ? { projectId: { in: projectIds } } : {}), status: UnitStatus.AVAILABLE, releasePhase: { is: { released: true } } },
      include: { project: true, tower: true }, orderBy: [{ project: { name: "asc" } }, { code: "asc" }],
    }) : Promise.resolve([]),
    user.role === Role.ADMINISTRATOR || user.role === Role.SALES_MANAGER ? prisma.user.findMany({
      where: { role: Role.SALES_MANAGER, active: true, ...(projectIds ? { projectAssignments: { some: { projectId: { in: projectIds } } } } : {}) },
      orderBy: { name: "asc" }, select: { id: true, name: true, approvalLimitPercent: true, projectAssignments: { select: { projectId: true } } },
    }) : Promise.resolve([]),
    user.role === Role.ADMINISTRATOR ? prisma.user.findMany({
      where: { role: { in: [Role.SALES_REPRESENTATIVE, Role.SALES_MANAGER] }, active: true }, orderBy: { name: "asc" },
      select: { id: true, name: true, role: true, approvalLimitPercent: true },
    }) : Promise.resolve([]),
  ]);
  const managerLimit = user.role === Role.SALES_MANAGER ? user.approvalLimitPercent?.toNumber() ?? 3 : 0;
  const needsAdministrator = (request: typeof requests[number]) => {
    const projectLimit = Math.max(0, ...managers.filter((manager) => manager.projectAssignments.some((assignment) => assignment.projectId === request.projectId)).map((manager) => manager.approvalLimitPercent?.toNumber() ?? 0));
    return request.discountPercent.toNumber() > projectLimit;
  };
  const reviewable = requests.filter((request) => {
    if (request.status !== "PENDING") return false;
    if (user.role === Role.SALES_MANAGER) return request.discountPercent.toNumber() <= managerLimit;
    if (user.role === Role.ADMINISTRATOR) {
      return needsAdministrator(request);
    }
    return false;
  });
  const escalatedCount = requests.filter((request) => request.status === "PENDING" && needsAdministrator(request)).length;
  return <ModulePage active="Discounts" eyebrow="APPROVAL WORKFLOW" title="Discounts" intro="Requests show their price snapshot, calculated discount and the approval level required.">
    {user.role === Role.SALES_REPRESENTATIVE && <Panel title="Request a discount" note={`Authority up to ${user.approvalLimitPercent?.toString() ?? "1"}%`}>
      <DiscountRequestForm units={available.map((unit) => ({ id: unit.id, code: unit.code, currentPrice: unit.currentPrice.toNumber(), projectName: unit.project.name, towerName: unit.tower?.name ?? "Tower" }))} action={submitDiscount} approvalLimit={user.approvalLimitPercent?.toNumber() ?? 1} initialUnitId={initialUnitId} />
    </Panel>}
    {user.role === Role.ADMINISTRATOR && <Panel title="Discount approval guardrails" note="Administrator controlled"><div className="limit-list">{users.map((account) => <form key={account.id} action={setApprovalLimit} className="management-form compact-form"><input type="hidden" name="userId" value={account.id}/><span>{account.name} · {account.role === Role.SALES_MANAGER ? "Manager" : "Sales representative"}</span><Field label="Maximum self / manager approval (%)" name="approvalLimitPercent" type="number" defaultValue={account.approvalLimitPercent?.toString() ?? 0}/><button className="management-button">Update limit</button></form>)}</div></Panel>}
    <Panel title={user.role === Role.SALES_REPRESENTATIVE ? "My requests" : "Discount requests"} note={user.role === Role.SALES_REPRESENTATIVE ? `${requests.filter((request) => request.status === "PENDING").length} awaiting review` : `${requests.filter((request) => request.status === "PENDING").length} pending · ${escalatedCount} requiring administrator`}>
      <DataTable headers={["Submitted", "Unit / project", "Representative", "Reason", "Original list price", "Discount amount", "Proposed price", "Status", "Decision"]} rows={requests.map((request) => {
        const snapshot = request.unitPriceSnapshot.toNumber();
        const amount = snapshot * request.discountPercent.toNumber() / 100;
        return [request.createdAt.toLocaleDateString("en-IN"), <>{request.unit.code} · {request.unit.tower?.name ?? "—"}<br/>{request.project.name}</>, request.requester.name, request.reason, money(snapshot), `${money(amount)} · ${request.discountPercent.toString()}%`, money(snapshot - amount), request.status, <>{request.decidedBy?.name ?? request.decisionComment ?? "Awaiting review"}{request.decidedAt && <><br/>{request.decidedAt.toLocaleDateString("en-IN")}</>}</>];
      })}/>
    </Panel>
    {(user.role === Role.SALES_MANAGER || user.role === Role.ADMINISTRATOR) && <Panel title={user.role === Role.SALES_MANAGER ? "Manager review queue" : "Administrator escalation queue"} note={user.role === Role.SALES_MANAGER ? `Maximum authority · ${managerLimit}%` : `${reviewable.length} escalated requests`}>
      <div className="approval-worklist">{reviewable.map((request) => <article key={request.id}><div><strong>{request.unit.code} · {request.unit.tower?.name ?? ""}</strong><span>{request.project.name} · {request.requester.name} requested {request.discountPercent.toString()}%</span><span>{money(request.unitPriceSnapshot.toNumber())} list · {money(request.unitPriceSnapshot.toNumber() * request.discountPercent.toNumber() / 100)} discount · {money(request.unitPriceSnapshot.toNumber() * (1 - request.discountPercent.toNumber() / 100))} proposed</span><span>{request.reason}</span></div><form action={decideDiscount} className="decision-form"><input type="hidden" name="requestId" value={request.id}/><Field label="Decision comment" name="comment" required/><Field label="Decision" name="decision" options={[{value:"APPROVED",label:"Approve"},{value:"REJECTED",label:"Reject"}]}/><button className="management-button">Record decision</button></form></article>)}</div>{!reviewable.length&&<p className="empty-note">No pending requests are within this approval queue.</p>}
    </Panel>}
  </ModulePage>;
}
