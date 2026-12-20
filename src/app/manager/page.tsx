import { Role } from "@prisma/client";
import OverviewPage from "@/app/overview/page";
import { requireRole } from "@/lib/auth";

export default async function ManagerPage() { await requireRole([Role.SALES_MANAGER, Role.ADMINISTRATOR]); return <OverviewPage />; }
