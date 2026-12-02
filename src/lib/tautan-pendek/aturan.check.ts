import assert from "node:assert/strict";
import { akhirHariDi, alamatTujuan, bukanOrang, cekTujuan, denganUtm, domainInduk, hariDi, kodeAcak, normalisasiKode, perangkat, sumberKlik, tanggalRdap, umurHari } from "./aturan.ts";

// Kode dirapikan diam-diam, yang tersisa harus aman di alamat.
assert.deepEqual(normalisasiKode("  Daftar Sekarang "), { ok: true, kode: "daftar-sekarang" });
assert.deepEqual(normalisasiKode("foto_hari__1"), { ok: true, kode: "foto-hari-1" });
for (const salah of ["", "  ", "---", "kode/lain", "héllo", "a".repeat(65)]) assert.equal(normalisasiKode(salah).ok, false, salah);
assert.match(kodeAcak(), /^[a-z2-9]{6}$/);
assert.equal(/[01ilo]/.test(Array.from({ length: 50 }, () => kodeAcak()).join("")), false);

// Tujuan: http(s) saja, tanpa kredensial, tanpa putaran ke domain sendiri.
assert.deepEqual(cekTujuan("drive.google.com/drive/folders/1"), { ok: true, url: "https://drive.google.com/drive/folders/1" });
assert.equal(cekTujuan("https://zoom.us/j/1?pwd=x").ok, true);
for (const salah of ["", "javascript:alert(1)", "data:text/html,hi", "ftp://a.com/x", "https://user:pw@a.com", "https://localhost/x", "halo dunia"]) assert.equal(cekTujuan(salah).ok, false, salah);
assert.equal(cekTujuan("https://go.brand.id/daftar", ["go.brand.id"]).ok, false);

// UTM: ditambahkan, tetapi yang sudah ada di alamat menang.
assert.equal(denganUtm("https://a.com/x?y=1", { source: "whatsapp", medium: "chat" }), "https://a.com/x?y=1&utm_source=whatsapp&utm_medium=chat");
assert.equal(denganUtm("https://a.com/?utm_source=ig", { source: "whatsapp" }), "https://a.com/?utm_source=ig");
assert.equal(denganUtm("https://a.com/", {}), "https://a.com/");

// Halaman acara dibangun dari asal dan slug saat diklik.
const acara = { asal: "https://event.klien.com", slug: "gathering-2027" };
assert.equal(alamatTujuan({ target_kind: "daftar", target_url: null, utm: { source: "wa" } }, acara), "https://event.klien.com/e/gathering-2027/daftar?utm_source=wa");
assert.equal(alamatTujuan({ target_kind: "event_page", target_url: null, utm: {} }, acara), "https://event.klien.com/e/gathering-2027");
assert.equal(alamatTujuan({ target_kind: "url", target_url: "https://forms.gle/x", utm: {} }, acara), "https://forms.gle/x");
assert.equal(alamatTujuan({ target_kind: "url", target_url: null, utm: {} }, acara), null);

// Sumber, perangkat, dan bot.
assert.equal(sumberKlik({ referer: null, qr: true }), "qr");
assert.equal(sumberKlik({ referer: null, qr: false }), "direct");
assert.equal(sumberKlik({ referer: "https://l.instagram.com/?u=x", qr: false }), "instagram");
assert.equal(sumberKlik({ referer: "https://web.whatsapp.com/", qr: false }), "whatsapp");
assert.equal(sumberKlik({ referer: "https://mail.google.com/mail/u/0", qr: false }), "email");
assert.equal(sumberKlik({ referer: "https://contoh.com/", qr: false }), "other");
assert.equal(sumberKlik({ referer: "bukan url", qr: false }), "direct");
assert.equal(perangkat("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), "mobile");
assert.equal(perangkat("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "desktop");
assert.equal(bukanOrang("WhatsApp/2.23.20.0 A"), true);
assert.equal(bukanOrang("facebookexternalhit/1.1"), true);
assert.equal(bukanOrang(null), true);
assert.equal(bukanOrang("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), false);

// Hari mengikuti zona acara: 23:30 UTC sudah besok di WIB.
assert.equal(hariDi(new Date("2026-12-02T23:30:00Z"), "Asia/Jakarta"), "2026-12-03");
assert.equal(hariDi(new Date("2026-12-02T23:30:00Z"), "zona/salah"), "2026-12-02");

// Umur domain: induk yang didaftarkan, tanggal RDAP, hari.
assert.equal(domainInduk("go.folur.coffee"), "folur.coffee");
assert.equal(domainInduk("go.brand.co.id"), "brand.co.id");
assert.equal(domainInduk("brand.co.id"), "brand.co.id");
assert.equal(tanggalRdap({ events: [{ eventAction: "expiration", eventDate: "2027-01-01T00:00:00Z" }, { eventAction: "registration", eventDate: "2026-11-26T08:00:00Z" }] }), "2026-11-26T08:00:00.000Z");
assert.equal(tanggalRdap({ events: [] }), null);
assert.equal(tanggalRdap(null), null);
assert.equal(umurHari("2026-11-26T08:00:00.000Z", Date.parse("2026-12-02T09:00:00Z")), 6);
assert.equal(umurHari(null), null);

// Kedaluwarsa: akhir hari di zona acara.
assert.equal(akhirHariDi("2027-01-14", "Asia/Jakarta"), "2027-01-14T16:59:59.000Z");
assert.equal(akhirHariDi("2027-01-14", "Asia/Jayapura"), "2027-01-14T14:59:59.000Z");
assert.equal(akhirHariDi("14/01/2027", "Asia/Jakarta"), null);

console.log("tautan-pendek/aturan ok");
