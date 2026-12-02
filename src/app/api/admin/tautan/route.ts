import { requireRequestEvent } from "@/lib/auth/request-event";
import { bacaKlik, db, galatKodeDipakai, gagal, KOLOM_LINK, linkSchema, PESAN_MIGRASI, siapkanLink, tabelBelumAda, type LinkRow } from "@/lib/tautan-pendek/admin";
import { lupakanTautan } from "@/lib/tautan-pendek/server";
import { umurHari } from "@/lib/tautan-pendek/aturan";

/**
 * Short links satu acara (Messages > Short links). Admin acara saja; peran
 * kustom tidak tercantum di izin-modul, jadi ditolak.
 *
 * GET   domain yang tersambung, tautan acara ini, dan klik 14 hari per tautan
 * POST  buat tautan
 */

export async function GET(request: Request) {
  const auth = await requireRequestEvent(request, ["admin"]);
  if (auth.response) return auth.response;
  const event = auth.scope.event;
  const [domains, links] = await Promise.all([
    db().from("short_domains").select("id,domain,status,registered_at").order("created_at"),
    db().from("short_links").select(KOLOM_LINK).eq("event_id", event.id).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (tabelBelumAda(domains.error) || tabelBelumAda(links.error)) return Response.json({ ready: false, domains: [], links: [] });
  if (domains.error || links.error) return gagal("INTERNAL_ERROR", "Short links could not be loaded. Reload the page.", 500);
  const { baris } = await bacaKlik(event.id, event.time_zone);
  const total = new Map<string, number>();
  for (const b of baris) total.set(b.link_id, (total.get(b.link_id) ?? 0) + b.clicks);
  return Response.json({
    ready: true,
    can_manage_domains: auth.user.role === "super_admin",
    slug: event.slug,
    time_zone: event.time_zone,
    domains: ((domains.data ?? []) as { id: string; domain: string; status: string; registered_at: string | null }[]).map((d) => ({ ...d, age_days: umurHari(d.registered_at) })),
    links: ((links.data ?? []) as LinkRow[]).map((l) => ({ ...l, clicks_14d: total.get(l.id) ?? 0 })),
  });
}

export async function POST(request: Request) {
  const auth = await requireRequestEvent(request, ["admin"]);
  if (auth.response) return auth.response;
  const event = auth.scope.event;
  const parsed = linkSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return gagal("VALIDATION_ERROR", "Some of the data sent is not valid. Reload the page and try again.", 422);
  const siap = await siapkanLink(parsed.data);
  if (siap.galat) return siap.galat;
  const { data, error } = await db()
    .from("short_links")
    .insert({ ...siap.baris, event_id: event.id, created_by: auth.user.id } as never)
    .select(KOLOM_LINK)
    .single();
  if (error) {
    if (tabelBelumAda(error)) return gagal("NOT_READY", PESAN_MIGRASI, 409);
    if (error.code === "23505") return galatKodeDipakai(siap.baris.domain_id, siap.baris.code, event.id);
    return gagal("INTERNAL_ERROR", "The link was not saved. Try again.", 500);
  }
  lupakanTautan(siap.baris.domain_id, siap.baris.code);
  await db().from("audit_logs").insert({ event_id: event.id, user_id: auth.user.id, action: "short_link_create", payload: { code: siap.baris.code, target_kind: siap.baris.target_kind } } as never);
  return Response.json({ link: { ...(data as LinkRow), clicks_14d: 0 } }, { status: 201 });
}
