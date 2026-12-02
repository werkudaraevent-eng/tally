import { dnsProblem, recordsFor, type MasalahDns, type RecordDns } from "@/lib/domain-klien/diagnosa";
import { domainMap } from "@/lib/domain-klien/simpan";
import { fixedSiteOrigin, productionSiteOrigin, type KesiapanDomain } from "@/lib/domain-klien/situs";
import { vercelDomains } from "@/lib/domain-klien/vercel";
import { messagingAllowlist } from "@/lib/pesan/alamat";
import { getSupabaseServiceClient } from "@/lib/supabase/service";
import { domainInduk, tanggalRdap, type JenisTujuan, type Utm } from "./aturan";

/**
 * Short link di server: peta domain untuk proxy, pencarian tautan saat diklik,
 * dan pemeriksaan domain (Vercel + penanda). Pola dan umur cache sama dengan
 * domain klien (src/lib/domain-klien/simpan.ts).
 */

export type StatusDomainPendek = "menunggu" | "aktif" | "bermasalah";

export type DomainPendekRow = {
  id: string;
  domain: string;
  status: StatusDomainPendek;
  root_url: string | null;
  registered_at: string | null;
  records: RecordDns[];
  problem: string | null;
  fail_count: number;
  created_by: string | null;
  created_at: string;
  status_since: string;
  last_checked_at: string | null;
  activated_at: string | null;
};

export const KOLOM_DOMAIN = "id,domain,status,root_url,registered_at,records,problem,fail_count,created_by,created_at,status_since,last_checked_at,activated_at";

/** Penanda di host short link, terpisah dari penanda domain klien. */
export const PENANDA_PENDEK = "/.well-known/tally-short";
/** Header yang hanya ditulis proxy: id domain short link host ini. Salinan dari browser dibuang. */
export const HEADER_DOMAIN_PENDEK = "x-tally-short-domain";
/** Kode dan penanda QR ikut lewat header: route hasil rewrite membaca URL asli. */
export const HEADER_KODE_PENDEK = "x-tally-short-code";
export const HEADER_QR_PENDEK = "x-tally-short-qr";

const db = () => getSupabaseServiceClient();
const tabelBelumAda = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";

// ---------------------------------------------------------------------------
// Peta host -> domain, untuk proxy di setiap permintaan.

export type PetaPendek = Map<string, { id: string; status: StatusDomainPendek }>;

const UMUR_PETA_MS = 15_000;
const BATAS_BACA_MS = 1_500;
const JEDA_GAGAL_MS = 5_000;
let peta: { nilai: PetaPendek; sampai: number } | null = null;
let memuat: Promise<PetaPendek> | null = null;
let terakhirBaik: PetaPendek | null = null;

async function muatPeta(): Promise<PetaPendek | null> {
  const { data, error } = await db().from("short_domains").select("id,domain,status").abortSignal(AbortSignal.timeout(BATAS_BACA_MS));
  if (error) return tabelBelumAda(error) ? new Map() : null;
  return new Map(((data ?? []) as { id: string; domain: string; status: StatusDomainPendek }[]).map((r) => [r.domain, { id: r.id, status: r.status }]));
}

/** Baca gagal tidak disimpan sebagai "tidak ada domain": peta terakhir yang baik tetap dipakai. */
export async function petaPendek(): Promise<PetaPendek> {
  if (peta && peta.sampai > Date.now()) return peta.nilai;
  memuat ??= muatPeta()
    .catch(() => null)
    .then((nilai) => {
      if (nilai) {
        terakhirBaik = nilai;
        peta = { nilai, sampai: Date.now() + UMUR_PETA_MS };
        return nilai;
      }
      const cadangan = terakhirBaik ?? new Map();
      peta = { nilai: cadangan, sampai: Date.now() + JEDA_GAGAL_MS };
      return cadangan;
    })
    .finally(() => { memuat = null; });
  return memuat;
}

export function lupakanPetaPendek() {
  peta = null;
}

/** Id domain untuk host ini, dibaca langsung (penanda harus benar tepat setelah Connect). */
export async function idDomainPendek(host: string): Promise<string | null> {
  const { data, error } = await db().from("short_domains").select("id").eq("domain", host).abortSignal(AbortSignal.timeout(BATAS_BACA_MS)).maybeSingle();
  if (error || !data) return null;
  return (data as { id: string }).id;
}

// ---------------------------------------------------------------------------
// Tautan saat diklik

export type TautanKlik = {
  id: string;
  event_id: string;
  target_kind: JenisTujuan;
  target_url: string | null;
  utm: Utm;
  paused: boolean;
  expires_at: string | null;
  slug: string;
  time_zone: string;
};

/**
 * Cache singkat per instans: tujuan yang diubah admin berlaku paling lambat
 * setelah umur ini (route admin juga melupakannya di instansnya sendiri).
 */
const UMUR_TAUTAN_MS = 10_000;
const tautanCache = new Map<string, { nilai: TautanKlik | null; sampai: number }>();

export async function cariTautan(domainId: string, kode: string): Promise<TautanKlik | null | "galat"> {
  const kunci = `${domainId}/${kode}`;
  const ada = tautanCache.get(kunci);
  if (ada && ada.sampai > Date.now()) return ada.nilai;
  const { data, error } = await db()
    .from("short_links")
    .select("id,event_id,target_kind,target_url,utm,paused,expires_at,events(slug,time_zone)")
    .eq("domain_id", domainId)
    .eq("code", kode)
    .abortSignal(AbortSignal.timeout(3_000))
    .maybeSingle();
  if (error) return "galat";
  const baris = data as (Omit<TautanKlik, "slug" | "time_zone"> & { events: { slug: string; time_zone: string | null } | null }) | null;
  const nilai = baris?.events ? { ...baris, slug: baris.events.slug, time_zone: baris.events.time_zone || "Asia/Jakarta", events: undefined } as TautanKlik : null;
  if (tautanCache.size > 2_000) tautanCache.clear();
  tautanCache.set(kunci, { nilai, sampai: Date.now() + UMUR_TAUTAN_MS });
  return nilai;
}

export function lupakanTautan(domainId: string, kode: string) {
  tautanCache.delete(`${domainId}/${kode}`);
}

/** Root domain short link: tujuan pilihan super admin, atau null. */
export async function tujuanAkar(domainId: string): Promise<string | null> {
  const { data } = await db().from("short_domains").select("root_url").eq("id", domainId).maybeSingle();
  return (data as { root_url: string | null } | null)?.root_url ?? null;
}

/**
 * Asal halaman acara untuk tujuan "Event page", "Registration form", dst.:
 * domain klien AKTIF, lalu alamat Tally, lalu asal permintaan (lokal/preview).
 */
export async function asalAcara(eventId: string, asalPermintaan: string): Promise<string> {
  if (messagingAllowlist().mode === "off") {
    const klien = (await domainMap().catch(() => null))?.byEvent.get(eventId);
    if (klien?.status === "aktif") return `https://${klien.domain}`;
  }
  return fixedSiteOrigin() ?? productionSiteOrigin() ?? asalPermintaan;
}

export async function catatKlik(linkId: string, hari: string, sumber: string, alat: string) {
  await db().rpc("short_link_click" as never, { p_link: linkId, p_day: hari, p_source: sumber, p_device: alat } as never);
}

// ---------------------------------------------------------------------------
// Pemeriksaan domain

type Siap = Extract<KesiapanDomain, { ready: true }>;

async function cekPenanda(domain: string, id: string): Promise<"ok" | "https" | "tidak_terbuka"> {
  try {
    const response = await fetch(`https://${domain}${PENANDA_PENDEK}`, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return "tidak_terbuka";
    const data = await response.json().catch(() => null) as { domain_id?: string } | null;
    return data?.domain_id === id ? "ok" : "tidak_terbuka";
  } catch (error) {
    const pesan = String((error as { cause?: { code?: string } })?.cause?.code ?? error);
    return /CERT|TLS|SSL|ALTNAME|SELF_SIGNED/i.test(pesan) ? "https" : "tidak_terbuka";
  }
}

/** Tanya Vercel, lalu buka domainnya sendiri; simpan hasil dan perpindahan status. */
export async function periksaDomainPendek(siap: Siap, row: DomainPendekRow, actorId: string | null): Promise<DomainPendekRow> {
  let proyek = await vercelDomains.get(siap, row.domain);
  if (proyek.ok && !proyek.data.verified) {
    const verifikasi = await vercelDomains.verify(siap, row.domain);
    if (verifikasi.ok) proyek = verifikasi;
  }
  const config = await vercelDomains.config(siap, row.domain);
  const records = recordsFor(row.domain, config.ok ? config.data : null, proyek.ok ? proyek.data : null);
  const { masalah, tujuanLain } = dnsProblem(config.ok ? config.data : null, proyek.ok ? proyek.data : null);
  let problem: MasalahDns | null = masalah;
  if (!problem) {
    const penanda = await cekPenanda(row.domain, row.id);
    problem = penanda === "ok" ? null : penanda;
  }
  const ok = problem === null;
  let status = row.status;
  let failCount = row.fail_count;
  if (ok) {
    failCount = 0;
    status = "aktif";
  } else if (row.status !== "menunggu") {
    failCount += 1;
    if (failCount >= 2) status = "bermasalah";
  }
  const sekarang = new Date().toISOString();
  const berubah = status !== row.status;
  const patch = {
    records,
    problem: problem ? (tujuanLain ? `${problem}:${tujuanLain}` : problem) : null,
    fail_count: failCount,
    last_checked_at: sekarang,
    status,
    ...(berubah ? { status_since: sekarang } : {}),
    ...(berubah && status === "aktif" && !row.activated_at ? { activated_at: sekarang } : {}),
  };
  const { data } = await db().from("short_domains").update(patch as never).eq("id", row.id).select(KOLOM_DOMAIN).maybeSingle();
  if (berubah) {
    lupakanPetaPendek();
    await db().from("audit_logs").insert({ event_id: null, user_id: actorId, action: "short_domain_status", payload: { domain: row.domain, from: row.status, to: status, problem: patch.problem } } as never);
  }
  return (data as DomainPendekRow | null) ?? ({ ...row, ...patch } as DomainPendekRow);
}

/**
 * Tanggal pendaftaran domain induk lewat RDAP (rdap.org meneruskan ke registri
 * yang benar). Null bila registri tidak menyediakan RDAP atau tidak menjawab:
 * layar lalu tidak memberi peringatan umur, bukan menebak.
 */
export async function bacaTanggalDaftar(domain: string): Promise<string | null> {
  try {
    const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(domainInduk(domain))}`, {
      headers: { Accept: "application/rdap+json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    return tanggalRdap(await response.json().catch(() => null));
  } catch {
    return null;
  }
}
