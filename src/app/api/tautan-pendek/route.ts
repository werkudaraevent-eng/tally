import { after } from "next/server";
import { alamatTujuan, bukanOrang, hariDi, normalisasiKode, perangkat, sumberKlik } from "@/lib/tautan-pendek/aturan";
import { halamanTidakAktif } from "@/lib/tautan-pendek/halaman";
import { asalAcara, cariTautan, catatKlik, HEADER_DOMAIN_PENDEK, HEADER_KODE_PENDEK, HEADER_QR_PENDEK, tujuanAkar } from "@/lib/tautan-pendek/server";

/**
 * Membuka short link. Sengaja publik: siapa pun yang memegang tautan boleh
 * membukanya. Hanya dicapai lewat proxy di host domain short link, yang
 * menulis HEADER_DOMAIN_PENDEK; salinan header dari browser dibuang proxy,
 * jadi di host Tally route ini selalu 404.
 *
 * 302 (bukan 301) tanpa cache: tujuan boleh diubah setelah QR dicetak, dan
 * setiap klik harus sampai ke sini untuk dihitung. Klik dicatat sesudah
 * jawaban terkirim (after), tanpa IP dan tanpa user agent; pratinjau tautan
 * dan perayap tidak dihitung.
 */

export const dynamic = "force-dynamic";

function alihkan(ke: string) {
  return new Response(null, {
    status: 302,
    headers: { Location: ke, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer-when-downgrade" },
  });
}

async function buka(request: Request, hitung: boolean) {
  const domainId = request.headers.get(HEADER_DOMAIN_PENDEK);
  if (!domainId) return halamanTidakAktif(404);
  const url = new URL(request.url);
  let mentah: string;
  try {
    mentah = decodeURIComponent(request.headers.get(HEADER_KODE_PENDEK) ?? "");
  } catch {
    return halamanTidakAktif(404);
  }

  if (mentah === "") {
    const akar = await tujuanAkar(domainId).catch(() => null);
    return akar ? alihkan(akar) : halamanTidakAktif(404);
  }
  // Kode dicari persis seperti diketik di poster, tetapi huruf besar dan
  // garis miring di ujung dimaafkan.
  const kode = normalisasiKode(mentah.replace(/\/+$/, ""));
  if (!kode.ok || kode.kode !== mentah.replace(/\/+$/, "").toLowerCase()) return halamanTidakAktif(404);

  const link = await cariTautan(domainId, kode.kode);
  if (link === "galat") return halamanTidakAktif(503);
  if (!link) return halamanTidakAktif(404);
  if (link.paused || (link.expires_at && Date.parse(link.expires_at) <= Date.now())) return halamanTidakAktif(410);

  const tujuan = alamatTujuan(link, { asal: await asalAcara(link.event_id, url.origin), slug: link.slug });
  if (!tujuan) return halamanTidakAktif(404);

  const ua = request.headers.get("user-agent");
  if (hitung && !bukanOrang(ua)) {
    const hari = hariDi(new Date(), link.time_zone);
    const sumber = sumberKlik({ referer: request.headers.get("referer"), qr: request.headers.get(HEADER_QR_PENDEK) === "1" });
    after(() => catatKlik(link.id, hari, sumber, perangkat(ua)).catch(() => undefined));
  }
  return alihkan(tujuan);
}

export async function GET(request: Request) {
  return buka(request, true);
}

export async function HEAD(request: Request) {
  return buka(request, false);
}
