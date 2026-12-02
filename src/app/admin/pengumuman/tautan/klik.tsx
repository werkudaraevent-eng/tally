"use client";

import { DownloadSimple } from "@phosphor-icons/react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { Button, DetailSection } from "@/components/m3";
import { hariDi, LABEL_SUMBER, PENANDA_QR, type Sumber } from "@/lib/tautan-pendek/aturan";

/**
 * QR dan klik satu short link (panel detail). QR membawa `?qr` supaya
 * pindaiannya terhitung sebagai QR code; isinya tetap alamat short link, jadi
 * mengubah tujuan tidak membuat QR yang sudah dicetak salah.
 */

function unduh(nama: string, href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = nama;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function BagianQr({ alamat, kode }: { alamat: string; kode: string }) {
  const isi = `${alamat}?${PENANDA_QR}`;
  const [png, setPng] = useState("");
  useEffect(() => {
    let batal = false;
    void QRCode.toDataURL(isi, { errorCorrectionLevel: "M", margin: 2, width: 1024 }).then((data) => { if (!batal) setPng(data); }).catch(() => undefined);
    return () => { batal = true; };
  }, [isi]);
  return (
    <DetailSection title="QR code">
      <div className="flex items-start gap-4">
        {/* QR dibuat di browser sebagai data URL: next/image tidak menambah apa pun. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {png ? <img src={png} alt={`QR code for ${alamat}`} className="size-24 shrink-0 rounded-md border border-outline-variant bg-white p-1" /> : <div className="size-24 shrink-0 animate-pulse rounded-md bg-surface-container-high" />}
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button variant="outlined" size="sm" icon={<DownloadSimple size={16} />} disabled={!png} onClick={() => unduh(`qr-${kode}.png`, png)}>PNG</Button>
            <Button
              variant="outlined"
              size="sm"
              icon={<DownloadSimple size={16} />}
              onClick={() => void QRCode.toString(isi, { type: "svg", errorCorrectionLevel: "M", margin: 2 }).then((svg) => unduh(`qr-${kode}.svg`, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))}
            >
              SVG
            </Button>
          </div>
          <p className="text-body-small text-on-surface-variant">Changing where the link goes keeps this QR code working. Scans count as QR code.</p>
        </div>
      </div>
    </DetailSection>
  );
}

type Baris = { day: string; source: string; device: string; clicks: number };

export function BagianKlik({ linkId, zona, versi }: { linkId: string; zona: string; versi: number }) {
  const [baris, setBaris] = useState<Baris[] | null>(null);
  const [hari, setHari] = useState<string[]>([]);
  const [galat, setGalat] = useState(false);
  useEffect(() => {
    let batal = false;
    void fetch(`/api/admin/tautan/${linkId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((json: { rows: Baris[] }) => {
        if (batal) return;
        const sekarang = Date.now();
        setHari(Array.from({ length: 14 }, (_, i) => hariDi(new Date(sekarang - (13 - i) * 86_400_000), zona)));
        setBaris(json.rows);
        setGalat(false);
      })
      .catch(() => { if (!batal) setGalat(true); });
    return () => { batal = true; };
  }, [linkId, versi, zona]);

  const ringkas = useMemo(() => {
    const perHari = new Map(hari.map((h) => [h, 0]));
    const perSumber = new Map<string, number>();
    let hp = 0, total = 0;
    for (const b of baris ?? []) {
      perHari.set(b.day, (perHari.get(b.day) ?? 0) + b.clicks);
      perSumber.set(b.source, (perSumber.get(b.source) ?? 0) + b.clicks);
      if (b.device === "mobile") hp += b.clicks;
      total += b.clicks;
    }
    return { hari: hari.map((h) => ({ h, n: perHari.get(h) ?? 0 })), sumber: [...perSumber].sort((a, b) => b[1] - a[1]), hp, total };
  }, [baris, hari]);

  const puncak = Math.max(1, ...ringkas.hari.map((x) => x.n));
  const label = (h: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${h}T00:00:00Z`));
  return (
    <DetailSection title={baris ? `Clicks, last 14 days · ${ringkas.total.toLocaleString("en-GB")}` : "Clicks, last 14 days"}>
      {galat ? (
        <p className="text-body-medium text-error">Clicks could not be loaded. Reload the page.</p>
      ) : !baris ? (
        <div className="h-16 animate-pulse rounded bg-surface-container-high" />
      ) : ringkas.total === 0 ? (
        <p className="text-body-medium text-on-surface-variant">No clicks yet. Link previews in WhatsApp and other apps are not counted.</p>
      ) : (
        <>
          <div className="flex h-16 items-end gap-1 border-b border-outline-variant" role="img" aria-label={ringkas.hari.map((x) => `${label(x.h)}: ${x.n}`).join(", ")}>
            {ringkas.hari.map((x) => (
              <span key={x.h} title={`${label(x.h)}: ${x.n}`} className="flex-1 rounded-t-sm bg-primary" style={{ height: `${x.n ? Math.max(4, (x.n / puncak) * 100) : 0}%` }} />
            ))}
          </div>
          <div className="flex justify-between text-body-small text-on-surface-variant tabular-nums">
            <span>{ringkas.hari[0] ? label(ringkas.hari[0].h) : ""}</span>
            <span>{ringkas.hari.at(-1) ? label(ringkas.hari.at(-1)!.h) : ""}</span>
          </div>
          <table className="w-full text-body-medium">
            <tbody>
              {ringkas.sumber.map(([s, n]) => (
                <tr key={s}>
                  <td className="py-1 pr-3">{LABEL_SUMBER[s as Sumber] ?? s}</td>
                  <td className="w-full py-1"><span className="block h-1.5 rounded-full bg-primary" style={{ width: `${(n / ringkas.total) * 100}%` }} /></td>
                  <td className="py-1 pl-3 text-right tabular-nums">{n.toLocaleString("en-GB")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-body-small text-on-surface-variant">
            {ringkas.hp.toLocaleString("en-GB")} of {ringkas.total.toLocaleString("en-GB")} on phones. WhatsApp and email apps often hide where a click came from, so those count as Direct.
          </p>
        </>
      )}
    </DetailSection>
  );
}
