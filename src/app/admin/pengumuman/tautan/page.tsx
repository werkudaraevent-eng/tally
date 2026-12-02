"use client";

import { LinkSimple, Plus, Trash, Warning, XCircle } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Banner, Button, ButtonLink, Dialog, EmptyState, ListDetail, MetaSeparator, Pane, PaneBody, PaneFooter, WorkspaceHeader, WorkspacePage } from "@/components/m3";
import { useToast } from "@/components/toast";
import { pesanGalatApi } from "@/lib/api-message";
import { cx } from "@/lib/m3/cx";
import { plural } from "@/lib/plural";
import { akhirHariDi, hariDi, kodeAcak, labelTujuan } from "@/lib/tautan-pendek/aturan";
import { PesanTabs } from "../pesan-tabs";
import { alamatPendek, chipLink, DetailTautan, type GalatKolom } from "./detail";
import type { Data, Draf, Link } from "./jenis";

/**
 * Short links acara ini (tab di Messages). Domainnya disambungkan sekali oleh
 * pemilik di /domains; di sini admin acara membuat tautan, mengunduh QR, dan
 * melihat klik. Pola list-detail sama dengan Announcements.
 */

const keDraf = (link: Link, zona: string): Draf => ({
  id: link.id,
  domain_id: link.domain_id,
  code: link.code,
  target_kind: link.target_kind,
  target_url: link.target_url ?? "",
  utm: { ...link.utm },
  expires_on: link.expires_at ? hariDi(new Date(link.expires_at), zona) : "",
});

const tanpaKosong = (draf: Draf) => JSON.stringify({ ...draf, utm: Object.fromEntries(Object.entries(draf.utm).filter(([, v]) => v?.trim())) });

export default function ShortLinksPage() {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [galatMuat, setGalatMuat] = useState("");
  const [draf, setDraf] = useState<Draf | null>(null);
  const [galat, setGalat] = useState<GalatKolom>({});
  const [sibuk, setSibuk] = useState<"" | "simpan" | "jeda" | "hapus">("");
  const [tanyaHapus, setTanyaHapus] = useState(false);
  const [versiKlik, setVersiKlik] = useState(0);

  const muat = useCallback(async () => {
    const response = await fetch("/api/admin/tautan", { cache: "no-store" }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    if (!response?.ok || !json) { setGalatMuat(pesanGalatApi(json) ?? "Short links could not be loaded."); return; }
    setGalatMuat("");
    setData(json as Data);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void muat(); }, 0); return () => window.clearTimeout(timer); }, [muat]);

  const zona = data?.time_zone ?? "Asia/Jakarta";
  const links = data?.links ?? [];
  const domains = data?.domains ?? [];
  const domainDari = (id: string) => domains.find((d) => d.id === id);
  const terpilih = draf?.id ? links.find((l) => l.id === draf.id) ?? null : null;
  const berubah = useMemo(() => (draf ? !terpilih || tanpaKosong(draf) !== tanpaKosong(keDraf(terpilih, zona)) : false), [draf, terpilih, zona]);
  const totalKlik = links.reduce((n, l) => n + l.clicks_14d, 0);

  function baru() {
    const utama = domains.find((d) => d.status === "aktif") ?? domains[0];
    if (!utama) return;
    setGalat({});
    setDraf({ id: null, domain_id: utama.id, code: kodeAcak(), target_kind: "event_page", target_url: "", utm: {}, expires_on: "" });
  }

  async function kirim(url: string, method: string, body?: unknown) {
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    return { ok: Boolean(response?.ok), json, putus: !response };
  }

  async function simpan() {
    if (!draf) return;
    setSibuk("simpan");
    setGalat({});
    const expires = draf.expires_on ? akhirHariDi(draf.expires_on, zona) : null;
    const body = { domain_id: draf.domain_id, code: draf.code, target_kind: draf.target_kind, target_url: draf.target_kind === "url" ? draf.target_url : null, utm: draf.utm, expires_at: expires };
    const hasil = await kirim(draf.id ? `/api/admin/tautan/${draf.id}` : "/api/admin/tautan", draf.id ? "PATCH" : "POST", body);
    setSibuk("");
    if (!hasil.ok) {
      const pesan = pesanGalatApi(hasil.json) ?? (hasil.putus ? "No connection to Tally. Check the internet, then try again." : "Not saved. Try again.");
      const kolom = hasil.json?.error?.field as keyof GalatKolom | undefined;
      if (kolom) setGalat({ [kolom]: pesan }); else toast.error(pesan);
      return;
    }
    const link = hasil.json.link as Link;
    toast.success(draf.id ? "Changes saved" : `${alamatPendek(domainDari(link.domain_id), link.code)} created`);
    await muat();
    setDraf(keDraf(link, zona));
  }

  async function jeda(paused: boolean) {
    if (!terpilih) return;
    setSibuk("jeda");
    const hasil = await kirim(`/api/admin/tautan/${terpilih.id}`, "PATCH", { paused });
    setSibuk("");
    if (!hasil.ok) { toast.error(pesanGalatApi(hasil.json) ?? "Not saved. Try again."); return; }
    toast.success(paused ? "Link paused" : "Link works again");
    await muat();
  }

  async function hapus() {
    if (!terpilih) return;
    setSibuk("hapus");
    const hasil = await kirim(`/api/admin/tautan/${terpilih.id}`, "DELETE");
    setSibuk("");
    if (!hasil.ok) { toast.error(pesanGalatApi(hasil.json) ?? "Not deleted. Try again."); return; }
    toast.success("Link deleted");
    setTanyaHapus(false);
    setDraf(null);
    await muat();
  }

  const list = (
    <Pane aria-label="Short link list">
      <PaneBody className="overflow-x-auto">
        {galatMuat && !data ? (
          <div className="flex flex-wrap items-center gap-3 px-4 py-4">
            <p role="alert" className="flex min-w-0 flex-1 items-start gap-2 text-body-medium text-error"><XCircle size={16} className="mt-0.5 shrink-0" />{galatMuat}</p>
            <Button variant="outlined" size="sm" onClick={() => void muat()}>Try again</Button>
          </div>
        ) : !data ? (
          <div aria-label="Loading short links">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex items-center gap-4 border-b border-outline-variant px-4 py-4">
                <div className="h-3 w-56 animate-pulse rounded bg-surface-container-high" />
                <div className="h-3 w-16 animate-pulse rounded bg-surface-container-high" />
              </div>
            ))}
          </div>
        ) : data.ready && domains.length === 0 ? (
          <EmptyState
            plain
            icon={<LinkSimple size={40} />}
            title="No short link domain yet"
            description={data.can_manage_domains ? "Connect a domain such as go.yourbrand.com once. Every event can then make short links and QR codes on it." : "The Tally owner connects a domain once in Domains. Then you can make short links here."}
            action={data.can_manage_domains ? <ButtonLink href="/domains" size="sm">Connect a domain</ButtonLink> : undefined}
          />
        ) : links.length === 0 ? (
          <EmptyState
            plain
            icon={<LinkSimple size={40} />}
            title="No short links yet"
            description="Make short, easy-to-type links for posters, WhatsApp and QR codes: the registration form, the agenda, a photo folder or a Zoom meeting."
            action={data.ready ? <Button size="sm" simpan icon={<Plus size={16} weight="bold" />} onClick={baru}>Create short link</Button> : undefined}
          />
        ) : (
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-left text-body-medium">
            <thead className="sticky top-0 z-10 bg-surface-container-high text-body-medium font-medium text-on-surface-variant">
              <tr>
                <th scope="col" className="border-b border-outline-variant px-4 py-2.5 font-medium">Short link</th>
                <th scope="col" className="border-b border-outline-variant px-3 py-2.5 text-right whitespace-nowrap font-medium" title="Clicks in the last 14 days">Clicks<span className="sr-only"> in the last 14 days</span></th>
                <th scope="col" className="border-b border-outline-variant px-3 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {links.map((link) => {
                const aktif = draf?.id === link.id;
                const domain = domainDari(link.domain_id);
                return (
                  <tr key={link.id} onClick={() => { setGalat({}); setDraf(keDraf(link, zona)); }} className={cx("cursor-pointer", aktif ? "bg-secondary-container" : "bg-surface-container-lowest hover:bg-primary-soft")}>
                    <td className="max-w-[420px] border-b border-outline-variant px-4 py-2.5">
                      <button type="button" aria-pressed={aktif} onClick={(event) => { event.stopPropagation(); setGalat({}); setDraf(keDraf(link, zona)); }} className="block w-full min-w-0 truncate rounded-sm text-left font-medium text-on-surface">
                        {alamatPendek(domain, link.code)}
                      </button>
                      <span className="block truncate text-body-small text-on-surface-variant">{link.target_kind === "url" ? link.target_url : labelTujuan(link.target_kind)}</span>
                    </td>
                    <td className="whitespace-nowrap border-b border-outline-variant px-3 py-2.5 text-right tabular-nums">{link.clicks_14d.toLocaleString("en-GB")}</td>
                    <td className="whitespace-nowrap border-b border-outline-variant px-3 py-2.5">{chipLink(link, domain)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </PaneBody>
      {links.length ? <PaneFooter className="bg-surface-container-lowest py-2" note="Newest first. Clicks count people, not link previews in chat apps." /> : null}
    </Pane>
  );

  const detail = draf ? (
    <DetailTautan
      key={draf.id ?? "baru"}
      draf={draf}
      ubah={(patch) => { setDraf({ ...draf, ...patch }); setGalat({}); }}
      link={terpilih}
      domains={domains}
      zona={zona}
      galat={galat}
      sibuk={sibuk}
      berubah={berubah}
      versiKlik={versiKlik}
      onSimpan={() => void simpan()}
      onJeda={(paused) => void jeda(paused)}
      onHapus={() => setTanyaHapus(true)}
      onTutup={() => { setDraf(null); setGalat({}); setVersiKlik((v) => v + 1); }}
    />
  ) : null;

  return (
    <div lang="en" className="contents">
      <WorkspacePage fill>
        <WorkspaceHeader
          meta={data?.ready && domains.length ? (
            <>
              <span className="tabular-nums">{plural(links.length, "short link")}</span>
              <MetaSeparator />
              <span className="tabular-nums">{plural(totalKlik, "click")} in the last 14 days</span>
            </>
          ) : null}
          actions={data?.ready && domains.length ? (
            <Button variant={draf ? "outlined" : "filled"} simpan onClick={baru} icon={<Plus size={16} weight="bold" />}>Create short link</Button>
          ) : undefined}
        />
        <PesanTabs />
        {data && !data.ready ? (
          <Banner tone="warning" icon={<Warning size={18} />}>Short links aren&apos;t available yet: database migration 202612020001 hasn&apos;t been run in Supabase.</Banner>
        ) : null}
        <div className="flex min-h-0 flex-1 flex-col">
          <ListDetail list={list} detail={detail} detailWidth={440} />
        </div>
        <Dialog
          open={tanyaHapus}
          onClose={() => setTanyaHapus(false)}
          dismissible={sibuk !== "hapus"}
          tone="danger"
          icon={<Trash size={22} />}
          title={terpilih ? `Delete ${alamatPendek(domainDari(terpilih.domain_id), terpilih.code)}?` : "Delete this link?"}
          description="Anyone who opens it, including from printed QR codes, will see “This link is not active”. Its clicks are deleted too. To stop it for now, pause it instead."
          actions={
            <>
              <Button variant="outlined" size="sm" disabled={sibuk === "hapus"} onClick={() => setTanyaHapus(false)}>Cancel</Button>
              <Button variant="danger" size="sm" loading={sibuk === "hapus"} onClick={() => void hapus()}>Delete link</Button>
            </>
          }
        />
      </WorkspacePage>
    </div>
  );
}
