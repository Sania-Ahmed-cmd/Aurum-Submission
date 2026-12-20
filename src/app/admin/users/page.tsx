import { Role } from "@prisma/client";
import { updateUserAccess } from "@/app/management-actions";
import { DataTable, Field, ModulePage } from "@/components/management/module-ui";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AdminUsersPage() {
  await requireRole([Role.ADMINISTRATOR]);
  const users = await prisma.user.findMany({ orderBy: [{ role: "asc" }, { name: "asc" }], include: { projectAssignments: { include: { project: { select: { name: true } } } } } });
  return <ModulePage active="Overview" eyebrow="ADMINISTRATION" title="Users and access" intro="Manage account roles and activation. Project assignments are retained and converted to the matching sales role when a role changes.">
    <DataTable headers={["Account", "Email", "Current role", "Project assignments", "Access settings"]} rows={users.map((account) => [account.name, account.email, account.role.replaceAll("_", " "), account.projectAssignments.map((assignment) => assignment.project.name).join(", ") || (account.role === Role.ADMINISTRATOR ? "All projects" : "No projects assigned"), <form key={account.id} action={updateUserAccess} className="management-form compact-form"><input type="hidden" name="userId" value={account.id}/><Field label="Role" name="role" options={Object.values(Role).map((role) => ({ value: role, label: role.replaceAll("_", " ") }))} defaultValue={account.role}/><Field label="Account status" name="active" options={[{value:"true",label:"Active"},{value:"false",label:"Disabled"}]} defaultValue={String(account.active)}/><button className="management-button">Save access</button></form>])}/>
  </ModulePage>;
}
