import { z } from "zod";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { bersihkanUtm, cekTujuan, hariDi, normalisasiKode, type JenisTujuan, type Utm } from "./aturan";

/**
 * Bagian bersama route admin short link (/api/admin/tautan dan /[id]).
 * Semua baca dan tulis memakai service role, selalu disaring event_id.
 */

export const db = () => getSupabaseServiceClient();

export const KOLOM_LINK = "id,event_id,domain_id,code,target_kind,target_url,utm,paused,expires_at,created_at,updated_at";

export type LinkRow = {
  id: string; event_id: string; domain_id: string; code: string; target_kind: JenisTujuan; target_url: string | null;
  utm: Utm; paused: boolean; expires_at: string | null; created_at: string; updated_at: string;
};

export function gagal(code: string, message: string, status: number, field?: string) {
  return Response.json({ error: { code, message, ...(field ? { field } : {}) } }, { status });
}

export const PESAN_MIGRASI = "Short links need a database update first (migration 202612020001). Ask the Tally owner to run it.";
export const tabelBelumAda = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";

export const linkSchema = z.object({
  domain_id: z.string().guid(),
  code: z.string().max(200),
  target_kind: z.enum(["url", "event_page", "daftar", "masuk", "rundown"]),
  target_url: z.string().max(2100).nullable().optional(),
  utm: z.record(z.string(), z.unknown()).optional(),
  expires_at: z.string().datetime({ offset: true }).nullable().optional(),
});

/** Rapikan dan periksa isian; hasilnya siap ditulis, atau satu galat per kolom. */
export async function siapkanLink(masukan: z.infer<typeof linkSchema>) {
  const kode = normalisasiKode(masukan.code);
  if (!kode.ok) return { galat: gagal("SHORT_LINK_CODE", kode.message, 422, "code") };
  const { data: domains } = await db().from("short_domains").select("id,domain");
  const semua = (domains ?? []) as { id: string; domain: string }[];
  if (!semua.some((d) => d.id === masukan.domain_id)) return { galat: gagal("SHORT_LINK_DOMAIN", "This domain is no longer connected. Reload the page.", 422, "domain_id") };
  let targetUrl: string | null = null;
  if (masukan.target_kind === "url") {
    const tujuan = cekTujuan(masukan.target_url ?? "", semua.map((d) => d.domain));
    if (!tujuan.ok) return { galat: gagal("SHORT_LINK_TARGET", tujuan.message, 422, "target_url") };
    targetUrl = tujuan.url;
  }
  return {
    baris: {
      domain_id: masukan.domain_id,
      code: kode.kode,
      target_kind: masukan.target_kind,
      target_url: targetUrl,
      utm: bersihkanUtm(masukan.utm),
      expires_at: masukan.expires_at ?? null,
    },
  };
}

/** Kode sudah dipakai: sebut apakah di acara ini atau acara lain, tanpa menyebut acaranya. */
export async function galatKodeDipakai(domainId: string, kode: string, eventId: string) {
  const { data } = await db().from("short_links").select("event_id").eq("domain_id", domainId).eq("code", kode).maybeSingle();
  const diAcaraIni = (data as { event_id: string } | null)?.event_id === eventId;
  return gagal("SHORT_LINK_TAKEN", diAcaraIni ? "This event already has a link with this name. Pick another." : "Another event already uses this name on this domain. Pick another.", 409, "code");
}

/** Klik per tautan dan per hari, 14 hari terakhir di zona acara. */
export async function bacaKlik(eventId: string, zona: string, linkId?: string) {
  const dari = hariDi(new Date(Date.now() - 13 * 86_400_000), zona);
  const baris: { link_id: string; day: string; source: string; device: string; clicks: number }[] = [];
  for (let halaman = 0; halaman < 50; halaman++) {
    let query = db().from("short_link_clicks").select("link_id,day,source,device,clicks").eq("event_id", eventId).gte("day", dari);
    if (linkId) query = query.eq("link_id", linkId);
    const { data, error } = await query.order("link_id").order("day").order("source").order("device").range(halaman * 1000, halaman * 1000 + 999);
    if (error || !data) break;
    baris.push(...(data as typeof baris));
    if (data.length < 1000) break;
  }
  return { dari, baris };
}
