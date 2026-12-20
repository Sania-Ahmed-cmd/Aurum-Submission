import { redirect } from "next/navigation";
import { getCurrentUser, roleDashboard } from "@/lib/auth";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect(roleDashboard(user.role));
}
