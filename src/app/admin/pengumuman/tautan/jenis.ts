import type { JenisTujuan, Utm } from "@/lib/tautan-pendek/aturan";

/** Bentuk data layar Short links, sama dengan jawaban /api/admin/tautan. */

export type Domain = { id: string; domain: string; status: "menunggu" | "aktif" | "bermasalah"; registered_at: string | null; age_days: number | null };

export type Link = {
  id: string; domain_id: string; code: string; target_kind: JenisTujuan; target_url: string | null; utm: Utm;
  paused: boolean; expires_at: string | null; created_at: string; updated_at: string; clicks_14d: number;
};

export type Data = { ready: boolean; can_manage_domains?: boolean; slug?: string; time_zone?: string; domains: Domain[]; links: Link[] };

export type Draf = { id: string | null; domain_id: string; code: string; target_kind: JenisTujuan; target_url: string; utm: Utm; expires_on: string };

export type StatusLink = "aktif" | "jeda" | "kedaluwarsa" | "domain";

export function statusLink(link: Link, domain: Domain | undefined, sekarang = Date.now()): StatusLink {
  if (link.paused) return "jeda";
  if (link.expires_at && Date.parse(link.expires_at) <= sekarang) return "kedaluwarsa";
  if (domain?.status !== "aktif") return "domain";
  return "aktif";
}
