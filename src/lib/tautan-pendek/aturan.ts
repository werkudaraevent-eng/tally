import { isApex } from "../domain-klien/normalisasi.ts";

/**
 * Aturan short link: kode, tujuan, UTM, dan cara klik dihitung. Fungsi murni
 * (aturan.check.ts), dipakai server dan layar admin.
 */

export type JenisTujuan = "url" | "event_page" | "daftar" | "masuk" | "rundown";

/** Halaman acara yang bisa dipilih sebagai tujuan. Path relatif ke /e/<slug>. */
export const HALAMAN_ACARA: { value: Exclude<JenisTujuan, "url">; label: string; path: string }[] = [
  { value: "event_page", label: "Event page", path: "" },
  { value: "daftar", label: "Registration form", path: "/daftar" },
  { value: "masuk", label: "Participant sign-in", path: "/masuk" },
  { value: "rundown", label: "Agenda", path: "/rundown" },
];

export const labelTujuan = (jenis: JenisTujuan) => HALAMAN_ACARA.find((h) => h.value === jenis)?.label ?? "Other link";

export const KODE_MAKS = 64;

/**
 * Kode yang diketik admin dirapikan diam-diam: huruf kecil, spasi dan garis
 * bawah jadi tanda hubung. Yang tersisa harus huruf, angka, atau tanda hubung
 * di tengah. Huruf kecil saja, karena orang mengetik ulang kode dari poster.
 */
export function normalisasiKode(teks: string): { ok: true; kode: string } | { ok: false; message: string } {
  const kode = teks.trim().toLowerCase().replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (!kode) return { ok: false, message: "Type the part after the slash, for example daftar." };
  if (kode.length > KODE_MAKS) return { ok: false, message: `Keep it under ${KODE_MAKS} characters.` };
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(kode)) return { ok: false, message: "Use letters, numbers and dashes only." };
  return { ok: true, kode };
}

/** Kode acak 6 karakter tanpa huruf yang mirip angka (0/o, 1/l/i). */
export function kodeAcak(acak: () => number = Math.random) {
  const huruf = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 6 }, () => huruf[Math.floor(acak() * huruf.length)]).join("");
}

/**
 * Alamat tujuan bebas: http(s) saja, tanpa nama pengguna/sandi di alamat
 * (cara lama menyamarkan tujuan), dan tidak menunjuk ke domain short link
 * sendiri (putaran pengalihan).
 */
export function cekTujuan(teks: string, hostPendek: string[] = []): { ok: true; url: string } | { ok: false; message: string } {
  const mentah = teks.trim();
  if (!mentah) return { ok: false, message: "Paste the full address, starting with https://." };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(mentah) ? mentah : `https://${mentah}`);
  } catch {
    return { ok: false, message: "This isn't a web address. Paste the full address, starting with https://." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: "Only web addresses (https://) can be shortened." };
  if (url.username || url.password) return { ok: false, message: "Remove the name and password from the address." };
  if (!url.hostname.includes(".")) return { ok: false, message: "This isn't a web address. Paste the full address, starting with https://." };
  if (hostPendek.includes(url.hostname.toLowerCase())) return { ok: false, message: "This already is a short link. Paste the address it should go to." };
  const hasil = url.toString();
  if (hasil.length > 2000) return { ok: false, message: "This address is too long (over 2,000 characters)." };
  return { ok: true, url: hasil };
}

export const KUNCI_UTM = ["source", "medium", "campaign"] as const;
export type Utm = Partial<Record<(typeof KUNCI_UTM)[number], string>>;

export function bersihkanUtm(masukan: unknown): Utm {
  const hasil: Utm = {};
  if (!masukan || typeof masukan !== "object") return hasil;
  for (const kunci of KUNCI_UTM) {
    const nilai = (masukan as Record<string, unknown>)[kunci];
    if (typeof nilai === "string" && nilai.trim()) hasil[kunci] = nilai.trim().slice(0, 100);
  }
  return hasil;
}

/** Tambahkan utm_* yang belum ada di alamat. Nilai yang sudah ada di alamat menang. */
export function denganUtm(alamat: string, utm: Utm): string {
  const kunci = KUNCI_UTM.filter((k) => utm[k]);
  if (!kunci.length) return alamat;
  const url = new URL(alamat);
  for (const k of kunci) if (!url.searchParams.has(`utm_${k}`)) url.searchParams.set(`utm_${k}`, utm[k] as string);
  return url.toString();
}

/** Alamat akhir saat tautan dibuka. `asal` = asal halaman acara (domain klien aktif atau Tally). */
export function alamatTujuan(link: { target_kind: JenisTujuan; target_url: string | null; utm: Utm }, acara: { asal: string; slug: string }): string | null {
  const halaman = HALAMAN_ACARA.find((h) => h.value === link.target_kind);
  const dasar = halaman ? `${acara.asal}/e/${encodeURIComponent(acara.slug)}${halaman.path}` : link.target_url;
  if (!dasar) return null;
  try {
    return denganUtm(dasar, link.utm ?? {});
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Klik

export type Sumber = "direct" | "qr" | "whatsapp" | "instagram" | "facebook" | "linkedin" | "x" | "email" | "other";
export const LABEL_SUMBER: Record<Sumber, string> = {
  direct: "Direct", qr: "QR code", whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", x: "X", email: "Email", other: "Other sites",
};

/** QR yang diunduh dari Tally membawa `?qr`, supaya pindaian terhitung sebagai QR. */
export const PENANDA_QR = "qr";

const RUJUKAN: [RegExp, Sumber][] = [
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(facebook\.com|fb\.com|messenger\.com)$/, "facebook"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"],
  [/(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|outlook\.office365\.com|mail\.yahoo\.com)$/, "email"],
];

/**
 * Sumber klik dari Referer. WhatsApp dan aplikasi email di HP umumnya tidak
 * mengirim Referer, jadi mereka terhitung Direct: angka WhatsApp adalah batas
 * bawah, bukan jumlah pasti.
 */
export function sumberKlik(input: { referer: string | null; qr: boolean }): Sumber {
  if (input.qr) return "qr";
  if (!input.referer) return "direct";
  let host: string;
  try {
    host = new URL(input.referer).hostname.toLowerCase();
  } catch {
    return "direct";
  }
  return RUJUKAN.find(([pola]) => pola.test(host))?.[1] ?? "other";
}

export function perangkat(ua: string | null): "mobile" | "desktop" {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(ua ?? "") ? "mobile" : "desktop";
}

/** Pratinjau tautan (WhatsApp, Telegram, Slack...) dan perayap tidak dihitung sebagai klik. */
export function bukanOrang(ua: string | null): boolean {
  if (!ua) return true;
  return /bot|crawl|spider|preview|facebookexternalhit|WhatsApp\/|TelegramBot|Slack|Discord|Twitterbot|LinkedInBot|Google-|curl\/|wget|python-requests|HeadlessChrome/i.test(ua);
}

/** Tanggal (YYYY-MM-DD) di zona waktu acara. */
export function hariDi(waktu: Date, zona: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(waktu);
  } catch {
    return waktu.toISOString().slice(0, 10);
  }
}

// ---------------------------------------------------------------------------
// Umur domain

/** Batas umur domain yang lazim diblokir gateway kantor ("newly registered domain"). */
export const HARI_DOMAIN_BARU = 30;

/** Domain yang didaftarkan di registrar: go.brand.co.id -> brand.co.id. Tebakan, lihat normalisasi.ts. */
export function domainInduk(domain: string): string {
  const bagian = domain.split(".");
  for (let i = 0; i < bagian.length - 1; i++) {
    const calon = bagian.slice(i).join(".");
    if (isApex(calon)) return calon;
  }
  return domain;
}

/** Tanggal pendaftaran dari jawaban RDAP (RFC 9083), atau null. */
export function tanggalRdap(json: unknown): string | null {
  const events = (json as { events?: { eventAction?: string; eventDate?: string }[] } | null)?.events;
  const daftar = Array.isArray(events) ? events.find((e) => e?.eventAction === "registration")?.eventDate : null;
  if (!daftar || Number.isNaN(Date.parse(daftar))) return null;
  return new Date(daftar).toISOString();
}

/** Umur domain dalam hari, atau null bila tanggalnya tidak diketahui. */
export function umurHari(terdaftar: string | null, sekarang = Date.now()): number | null {
  if (!terdaftar) return null;
  return Math.max(0, Math.floor((sekarang - Date.parse(terdaftar)) / 86_400_000));
}

/** Akhir hari (23:59:59) tanggal YYYY-MM-DD di zona acara, sebagai ISO UTC. Null bila tanggal tidak sah. */
export function akhirHariDi(tanggal: string, zona: string): string | null {
  const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggal);
  if (!cocok) return null;
  const tebakan = Date.UTC(Number(cocok[1]), Number(cocok[2]) - 1, Number(cocok[3]), 23, 59, 59);
  if (Number.isNaN(tebakan)) return null;
  let geser = 0;
  try {
    const bagian = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(tebakan)).map((p) => [p.type, p.value]));
    geser = Date.UTC(Number(bagian.year), Number(bagian.month) - 1, Number(bagian.day), Number(bagian.hour), Number(bagian.minute), Number(bagian.second)) - tebakan;
  } catch {
    geser = 0;
  }
  return new Date(tebakan - geser).toISOString();
}
