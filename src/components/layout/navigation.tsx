import Link from "next/link";
import { logout } from "@/app/login/actions";

const links = ["Overview", "Projects", "Inventory", "Pricing", "Bookings", "Discounts", "Release plan", "Reports"];
const paths: Record<string, string> = { Overview: "/overview", Projects: "/projects", Inventory: "/inventory", Pricing: "/pricing", Bookings: "/bookings", Discounts: "/discounts", "Release plan": "/release-plan", Reports: "/reports" };

export function Navigation({ active = "Overview", identity }: { active?: string; identity?: { name: string; role: string } | null }) {
  const name = identity?.name?.trim() || "Account";
  const roleLabel = identity?.role === "ADMINISTRATOR" ? "Administrator" : identity?.role === "SALES_MANAGER" ? "Sales Manager" : identity?.role === "SALES_REPRESENTATIVE" ? "Sales Representative" : "Signed out";
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
  return (
    <header className="site-header">
      <Link className="brand" href="/overview" aria-label="Aurum home"><span className="brand-mark">A</span><span className="brand-name">AURUM <small>PROPERTY GROUP</small></span></Link>
      <nav className="main-nav" aria-label="Main navigation">
        {links.map((link) => <Link key={link} href={paths[link]} aria-current={active === link ? "page" : undefined}>{link}</Link>)}
      </nav>
      <div className="header-tools"><span className="profile-avatar" aria-hidden="true">{initials}</span><span className="profile-name">{name}<small>{roleLabel}</small></span><form action={logout}><button className="nav-signout" type="submit">Sign out</button></form></div>
    </header>
  );
}
