import { z } from "zod";
import { requireUser } from "@/lib/auth/guards";
import { normalizeDomain } from "@/lib/domain-klien/normalisasi";
import { domainReadiness, tallyHosts } from "@/lib/domain-klien/situs";
import { vercelDomains } from "@/lib/domain-klien/vercel";
import { cekTujuan, umurHari } from "@/lib/tautan-pendek/aturan";
import { db, gagal, tabelBelumAda } from "@/lib/tautan-pendek/admin";
import { bacaTanggalDaftar, KOLOM_DOMAIN, lupakanPetaPendek, periksaDomainPendek, type DomainPendekRow } from "@/lib/tautan-pendek/server";

/**
 * Domain short link untuk seluruh workspace (/domains). Pemilik (super admin)
 * saja, eksplisit: satu domain dipakai semua acara. Pola Vercel dan
 * pemeriksaannya sama dengan domain klien; token tidak pernah keluar dari server.
 *
 * GET     daftar domain + jumlah tautan dan acara yang memakainya
 * POST    { domain } sambungkan
 * PATCH   { id, aksi: "periksa" } atau { id, root_url }
 * DELETE  ?id=  lepas dari Vercel dan hapus; ditolak selama masih ada tautan
 */

const PESAN_BELUM_SIAP = "Domains can only be connected on the live Tally server.";

function tampilan(row: DomainPendekRow, pakai?: { links: number; events: number }) {
  const [problem, target] = (row.problem ?? "").split(":");
  return {
    id: row.id,
    domain: row.domain,
    status: row.status,
    root_url: row.root_url,
    registered_at: row.registered_at,
    age_days: umurHari(row.registered_at),
    records: row.records ?? [],
    problem: problem || null,
    target: target || null,
    created_at: row.created_at,
    last_checked_at: row.last_checked_at,
    links: pakai?.links ?? 0,
    events: pakai?.events ?? 0,
  };
}

async function catat(userId: string, action: string, payload: Record<string, unknown>) {
  await db().from("audit_logs").insert({ event_id: null, user_id: userId, action, payload } as never);
}

async function daftar() {
  const [domains, links] = await Promise.all([
    db().from("short_domains").select(KOLOM_DOMAIN).order("created_at"),
    db().from("short_links").select("domain_id,event_id").limit(10000),
  ]);
  if (tabelBelumAda(domains.error)) return null;
  const pakai = new Map<string, { links: number; events: Set<string> }>();
  for (const l of (links.data ?? []) as { domain_id: string; event_id: string }[]) {
    const p = pakai.get(l.domain_id) ?? { links: 0, events: new Set<string>() };
    p.links += 1;
    p.events.add(l.event_id);
    pakai.set(l.domain_id, p);
  }
  return ((domains.data ?? []) as DomainPendekRow[]).map((d) => {
    const p = pakai.get(d.id);
    return tampilan(d, { links: p?.links ?? 0, events: p?.events.size ?? 0 });
  });
}

export async function GET() {
  const auth = await requireUser(["super_admin"]);
  if (auth.response) return auth.response;
  const domains = await daftar();
  return Response.json({ ready: domains !== null && domainReadiness().ready, migrated: domains !== null, domains: domains ?? [] });
}

const tambahSchema = z.object({ domain: z.string().max(300) });

export async function POST(request: Request) {
  const auth = await requireUser(["super_admin"]);
  if (auth.response) return auth.response;
  const kesiapan = domainReadiness();
  if (!kesiapan.ready) return gagal("DOMAIN_NOT_READY", PESAN_BELUM_SIAP, 409);
  const parsed = tambahSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return gagal("DOMAIN_INVALID", "Type the domain only, for example go.yourbrand.com.", 422, "domain");
  const hasil = normalizeDomain(parsed.data.domain, tallyHosts());
  if (!hasil.ok) return gagal(hasil.code, hasil.message.replace("Use the client's own domain.", "Use your own domain."), 422, "domain");

  const [pendek, klien] = await Promise.all([
    db().from("short_domains").select("id").eq("domain", hasil.domain).maybeSingle(),
    db().from("event_domains").select("event_id").eq("domain", hasil.domain).maybeSingle(),
  ]);
  if (tabelBelumAda(pendek.error)) return gagal("NOT_READY", "Short links need a database update first (migration 202612020001).", 409);
  if (pendek.data) return gagal("DOMAIN_EXISTS", "This domain is already connected.", 409, "domain");
  if (klien.data) return gagal("DOMAIN_TAKEN", "An event page already uses this domain. Use a different subdomain, for example go.yourbrand.com.", 409, "domain");

  const tambah = await vercelDomains.add(kesiapan, hasil.domain);
  if (!tambah.ok) {
    if (tambah.code === "taken") return gagal("DOMAIN_TAKEN_ELSEWHERE", "Another site on Vercel uses this domain. Ask its owner to remove it, or use a different subdomain.", 409, "domain");
    if (tambah.code === "invalid") return gagal("DOMAIN_INVALID", "Vercel refused this domain name. Check the spelling.", 422, "domain");
    return gagal("DOMAIN_SERVICE_ERROR", "The domain cannot be added right now. Try again in a moment.", 502);
  }
  const registeredAt = await bacaTanggalDaftar(hasil.domain);
  const { data: baru, error } = await db()
    .from("short_domains")
    .insert({ domain: hasil.domain, status: "menunggu", registered_at: registeredAt, created_by: auth.user.id } as never)
    .select(KOLOM_DOMAIN)
    .single();
  if (error || !baru) {
    await vercelDomains.remove(kesiapan, hasil.domain);
    return gagal("INTERNAL_ERROR", "The domain could not be saved. Try again.", 500);
  }
  await catat(auth.user.id, "short_domain_add", { domain: hasil.domain });
  lupakanPetaPendek();
  const diperiksa = await periksaDomainPendek(kesiapan, baru as DomainPendekRow, auth.user.id);
  return Response.json({ domain: tampilan(diperiksa) }, { status: 201 });
}

const aksiSchema = z.union([
  z.object({ id: z.string().guid(), aksi: z.literal("periksa") }),
  z.object({ id: z.string().guid(), root_url: z.string().max(2100).nullable() }),
]);

export async function PATCH(request: Request) {
  const auth = await requireUser(["super_admin"]);
  if (auth.response) return auth.response;
  const parsed = aksiSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return gagal("VALIDATION_ERROR", "Unknown action.", 422);
  const { data } = await db().from("short_domains").select(KOLOM_DOMAIN).eq("id", parsed.data.id).maybeSingle();
  const row = data as DomainPendekRow | null;
  if (!row) return gagal("NOT_FOUND", "This domain is no longer connected. Reload the page.", 404);

  if ("aksi" in parsed.data) {
    const kesiapan = domainReadiness();
    if (!kesiapan.ready) return gagal("DOMAIN_NOT_READY", PESAN_BELUM_SIAP, 409);
    const baruDicek = row.last_checked_at && Date.now() - Date.parse(row.last_checked_at) < 10_000;
    let hasil = baruDicek ? row : await periksaDomainPendek(kesiapan, row, auth.user.id);
    // Tanggal daftar yang belum terbaca dicoba lagi saat Check now.
    if (!hasil.registered_at) {
      const tanggal = await bacaTanggalDaftar(row.domain);
      if (tanggal) {
        await db().from("short_domains").update({ registered_at: tanggal } as never).eq("id", row.id);
        hasil = { ...hasil, registered_at: tanggal };
      }
    }
    return Response.json({ domain: tampilan(hasil) });
  }

  let rootUrl: string | null = null;
  if (parsed.data.root_url?.trim()) {
    const cek = cekTujuan(parsed.data.root_url, [row.domain]);
    if (!cek.ok) return gagal("ROOT_URL_INVALID", cek.message, 422, "root_url");
    rootUrl = cek.url;
  }
  const { data: baru } = await db().from("short_domains").update({ root_url: rootUrl } as never).eq("id", row.id).select(KOLOM_DOMAIN).single();
  await catat(auth.user.id, "short_domain_root", { domain: row.domain, root_url: rootUrl });
  return Response.json({ domain: tampilan((baru as DomainPendekRow | null) ?? { ...row, root_url: rootUrl }) });
}

export async function DELETE(request: Request) {
  const auth = await requireUser(["super_admin"]);
  if (auth.response) return auth.response;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!z.string().guid().safeParse(id).success) return gagal("VALIDATION_ERROR", "Unknown domain.", 422);
  const { data } = await db().from("short_domains").select(KOLOM_DOMAIN).eq("id", id).maybeSingle();
  const row = data as DomainPendekRow | null;
  if (!row) return gagal("NOT_FOUND", "This domain is no longer connected. Reload the page.", 404);
  const { count } = await db().from("short_links").select("id", { count: "exact", head: true }).eq("domain_id", id);
  if ((count ?? 0) > 0) return gagal("DOMAIN_IN_USE", `${count} short link${count === 1 ? "" : "s"} still use this domain. Delete them in each event first, so printed links don't break without notice.`, 409);
  const kesiapan = domainReadiness();
  if (!kesiapan.ready) return gagal("DOMAIN_NOT_READY", PESAN_BELUM_SIAP, 409);
  const hapus = await vercelDomains.remove(kesiapan, row.domain);
  if (!hapus.ok && hapus.code !== "not_found") return gagal("DOMAIN_SERVICE_ERROR", "The domain cannot be removed right now. Try again in a moment.", 502);
  await db().from("short_domains").delete().eq("id", id);
  await catat(auth.user.id, "short_domain_delete", { domain: row.domain });
  lupakanPetaPendek();
  return Response.json({ ok: true });
}
