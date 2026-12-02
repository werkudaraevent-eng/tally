import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/login";
import { roleRedirects } from "@/lib/auth/roles";

export const metadata: Metadata = { title: "Domains" };

/**
 * Gerbang server untuk /domains: pemilik (super admin) saja, sama dengan /ai.
 * Admin acara membuat short link di Messages > Short links; yang diatur di
 * sini hanya domain yang dipakai bersama oleh semua acara.
 */
export default async function DomainsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin") redirect(user.role === "admin" ? "/events" : roleRedirects[user.role]);
  return children;
}
