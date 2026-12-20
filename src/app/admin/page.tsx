import { Role } from "@prisma/client";
import OverviewPage from "@/app/overview/page";
import { requireRole } from "@/lib/auth";

export default async function AdminPage() { await requireRole([Role.ADMINISTRATOR]); return <OverviewPage />; }
