/**
 * Halaman kecil di domain short link untuk tautan yang tidak ada, dijeda, atau
 * kedaluwarsa. Dua bahasa karena domainnya dipakai banyak acara; tanpa merek
 * acara, karena tautan yang tidak dikenal tidak boleh membocorkan acara mana pun.
 */
export function halamanTidakAktif(status: 404 | 410 | 503) {
  const judul = status === 503 ? "Coba lagi sebentar" : "Tautan ini tidak aktif";
  const isi = status === 503
    ? "Tautan ini tidak bisa dibuka sekarang. Muat ulang halaman sebentar lagi.<br><span lang=\"en\">This link can't be opened right now. Reload in a moment.</span>"
    : "Tautan ini sudah tidak aktif atau salah ketik. Hubungi panitia acara untuk alamat yang benar.<br><span lang=\"en\">This link is no longer active or was mistyped. Ask the event organiser for the right address.</span>";
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${judul}</title><style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#f6f6f6;color:#2f2f2f;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}main{max-width:420px}h1{font-size:22px;line-height:28px;margin:0 0 8px;font-weight:600}p{margin:0;color:#5b5b5b}</style></head><body><main><h1>${judul}</h1><p>${isi}</p></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
