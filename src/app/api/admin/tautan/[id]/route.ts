import { z } from "zod";
import { requireRequestEvent } from "@/lib/auth/request-event";
import { bacaKlik, db, galatKodeDipakai, gagal, KOLOM_LINK, linkSchema, siapkanLink, type LinkRow } from "@/lib/tautan-pendek/admin";
import { lupakanTautan } from "@/lib/tautan-pendek/server";

/**
 * Satu short link acara ini.
 *
 * GET     klik 14 hari terakhir per hari, sumber, dan perangkat
 * PATCH   ubah isian, atau { paused } saja
 * DELETE  hapus (kliknya ikut terhapus)
 */

type Konteks = { params: Promise<{ id: string }> };

async function baca(eventId: string, id: string) {
  if (!z.string().guid().safeParse(id).success) return null;
  const { data } = await db().from("short_links").select(KOLOM_LINK).eq("event_id", eventId).eq("id", id).maybeSingle();
  return (data as LinkRow | null) ?? null;
}

export async function GET(request: Request, { params }: Konteks) {
  const auth = await requireRequestEvent(request, ["admin"]);
  if (auth.response) return auth.response;
  const { id } = await params;
  const link = await baca(auth.scope.event.id, id);
  if (!link) return gagal("NOT_FOUND", "This link no longer exists. Reload the page.", 404);
  const { dari, baris } = await bacaKlik(auth.scope.event.id, auth.scope.event.time_zone, link.id);
  return Response.json({ from: dari, rows: baris.map(({ day, source, device, clicks }) => ({ day, source, device, clicks })) });
}

const jedaSchema = z.object({ paused: z.boolean() }).strict();

export async function PATCH(request: Request, { params }: Konteks) {
  const auth = await requireRequestEvent(request, ["admin"]);
  if (auth.response) return auth.response;
  const event = auth.scope.event;
  const { id } = await params;
  const lama = await baca(event.id, id);
  if (!lama) return gagal("NOT_FOUND", "This link no longer exists. Reload the page.", 404);
  const body = await request.json().catch(() => null);

  const jeda = jedaSchema.safeParse(body);
  let patch: Record<string, unknown>;
  if (jeda.success) {
    patch = { paused: jeda.data.paused };
  } else {
    const parsed = linkSchema.safeParse(body);
    if (!parsed.success) return gagal("VALIDATION_ERROR", "Some of the data sent is not valid. Reload the page and try again.", 422);
    const siap = await siapkanLink(parsed.data);
    if (siap.galat) return siap.galat;
    patch = siap.baris;
  }
  const { data, error } = await db()
    .from("short_links")
    .update({ ...patch, updated_at: new Date().toISOString() } as never)
    .eq("event_id", event.id)
    .eq("id", id)
    .select(KOLOM_LINK)
    .single();
  if (error) {
    if (error.code === "23505") return galatKodeDipakai(String(patch.domain_id), String(patch.code), event.id);
    return gagal("INTERNAL_ERROR", "The link was not saved. Try again.", 500);
  }
  const baru = data as LinkRow;
  lupakanTautan(lama.domain_id, lama.code);
  lupakanTautan(baru.domain_id, baru.code);
  await db().from("audit_logs").insert({
    event_id: event.id, user_id: auth.user.id, action: "short_link_update",
    payload: { code: baru.code, ...(lama.code !== baru.code ? { old_code: lama.code } : {}), ...(jeda.success ? { paused: baru.paused } : { target_kind: baru.target_kind }) },
  } as never);
  return Response.json({ link: baru });
}

export async function DELETE(request: Request, { params }: Konteks) {
  const auth = await requireRequestEvent(request, ["admin"]);
  if (auth.response) return auth.response;
  const event = auth.scope.event;
  const { id } = await params;
  const lama = await baca(event.id, id);
  if (!lama) return gagal("NOT_FOUND", "This link no longer exists. Reload the page.", 404);
  const { error } = await db().from("short_links").delete().eq("event_id", event.id).eq("id", id);
  if (error) return gagal("INTERNAL_ERROR", "The link was not deleted. Try again.", 500);
  lupakanTautan(lama.domain_id, lama.code);
  await db().from("audit_logs").insert({ event_id: event.id, user_id: auth.user.id, action: "short_link_delete", payload: { code: lama.code } } as never);
  return Response.json({ ok: true });
}
