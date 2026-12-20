import { Role } from "@prisma/client";
import OverviewPage from "@/app/overview/page";
import { requireRole } from "@/lib/auth";

export default async function SalesPage() { await requireRole([Role.SALES_REPRESENTATIVE]); return <OverviewPage />; }
