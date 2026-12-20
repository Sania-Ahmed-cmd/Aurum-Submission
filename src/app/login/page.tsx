import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser, roleDashboard } from "@/lib/auth";
import { LoginForm } from "@/app/login/login-form";
import { LoginHero } from "@/app/login/login-hero";

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(roleDashboard(user.role));
  return <main className="auth-shell"><section className="auth-panel">
    <Link className="brand auth-brand" href="/"><span className="brand-mark">A</span><span className="brand-name">AURUM <small>PROPERTY GROUP</small></span></Link>
    <p className="eyebrow">SECURE PORTAL</p><h1>Welcome back</h1><p className="auth-intro">Sign in with your assigned account to continue.</p>
    <LoginForm />
  </section><LoginHero /></main>;
}
