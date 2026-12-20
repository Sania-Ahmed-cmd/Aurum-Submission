"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/app/login/actions";

const initialState: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);
  return <form className="auth-form" action={action}>
    <label>Email address<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
    <label>Password<input type="password" name="password" autoComplete="current-password" required maxLength={128} /></label>
    {state.error && <p className="auth-error" role="alert">{state.error}</p>}
    <button type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
  </form>;
}
