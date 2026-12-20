"use server";

import "server-only";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createSession, roleDashboard } from "@/lib/auth";

export type LoginState = { error?: string };

export async function login(_previousState: LoginState, formData: FormData): Promise<LoginState> {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  if (typeof emailValue !== "string" || typeof passwordValue !== "string") return { error: "Enter your email and password." };
  const email = emailValue.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || passwordValue.length < 1 || passwordValue.length > 128) {
    return { error: "Enter a valid email and password." };
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await bcrypt.compare(passwordValue, user.passwordHash))) {
    return { error: "Email or password is incorrect." };
  }
  await createSession(user.id);
  redirect(roleDashboard(user.role));
}

export async function logout() {
  const { destroySession } = await import("@/lib/auth");
  await destroySession();
  redirect("/login");
}

