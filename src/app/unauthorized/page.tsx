import Link from "next/link";

export default function UnauthorizedPage() {
  return <main className="auth-shell"><section className="auth-panel"><p className="eyebrow">ACCESS RESTRICTED</p><h1>Access unavailable</h1><p className="auth-intro">Your account does not have permission to open this workspace.</p><Link className="role-inventory-link" href="/">Return to your dashboard</Link></section></main>;
}
