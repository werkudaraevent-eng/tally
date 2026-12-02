"use client";

import { Info, LinkSimple, Plus, Storefront, Warning } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { Banner, Button, CONTAINER_PADDING, EmptyState, StatusChip, TextField } from "@/components/m3";
import { cakupanAkses, UserMenu } from "@/components/admin/user-menu";
import { WorkspaceTabs } from "@/components/admin/workspace-tabs";
import { useToast } from "@/components/toast";
import { pesanGalatApi } from "@/lib/api-message";
import { KartuDomain, type DomainPendek } from "./kartu-domain";

type Data = { ready: boolean; migrated: boolean; domains: DomainPendek[] };

/**
 * Domains (/domains): domain short link untuk semua acara. Bilah atas sama
 * dengan /events, /users, dan /ai. Short link-nya sendiri dibuat per acara di
 * Messages > Short links.
 */
export function DomainsWorkspace({ username, role }: { username: string | null; role: string | null }) {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState("");
  const [keluar, setKeluar] = useState(false);
  const [masukan, setMasukan] = useState("");
  const [galatMasukan, setGalatMasukan] = useState("");
  const [menyambung, setMenyambung] = useState(false);

  const muat = useCallback(async () => {
    const response = await fetch("/api/admin/domain-pendek", { cache: "no-store" }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    if (!response?.ok || !json) { setGalat(pesanGalatApi(json) ?? "Domains could not be loaded. Reload the page."); return; }
    setGalat("");
    setData(json as Data);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void muat(); }, 0); return () => window.clearTimeout(timer); }, [muat]);

  async function sambungkan(event: React.FormEvent) {
    event.preventDefault();
    setGalatMasukan("");
    setMenyambung(true);
    const response = await fetch("/api/admin/domain-pendek", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: masukan }) }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    setMenyambung(false);
    if (!response?.ok) {
      const pesan = pesanGalatApi(json) ?? (response ? "The domain was not connected. Try again." : "No connection to Tally. Check the internet, then try again.");
      if (json?.error?.field === "domain") setGalatMasukan(pesan); else toast.error(pesan);
      return;
    }
    toast.success(`${json.domain.domain} added. Now add the DNS record below.`);
    setMasukan("");
    await muat();
  }

  async function logout() {
    setKeluar(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.href = "/login";
  }

  const domains = data?.domains ?? [];

  return (
    <div lang="en" className="press flex min-h-dvh flex-col bg-surface text-on-surface">
      <header className={`sticky top-0 z-topbar border-b border-outline-variant bg-surface ${CONTAINER_PADDING}`}>
        <div className="m3-topbar-row mx-auto flex min-h-14 w-full max-w-[1280px] items-center gap-2">
          <Storefront size={18} className="shrink-0 text-on-surface-variant max-sm:hidden" />
          <span className="text-body-medium font-medium max-sm:hidden">Tally</span>
          <WorkspaceTabs current="domains" owner />
          <div className="ml-auto flex items-center gap-1">
            <UserMenu username={username} role={role} scope={cakupanAkses(role, null)} onLogout={() => void logout()} loggingOut={keluar} />
          </div>
        </div>
      </header>

      <main className={`mx-auto flex w-full max-w-[1280px] flex-col gap-6 py-6 ${CONTAINER_PADDING}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-headline-small font-medium">Domains</h1>
            <p className="max-w-[70ch] text-body-medium text-on-surface-variant">
              Domains for short links. Connect a domain once, then every event can make short links on it in Messages &gt; Short links.
            </p>
          </div>
          <StatusChip tone="neutral">Owner only</StatusChip>
        </div>

        {galat ? <Banner tone="error" icon={<Warning size={18} />}>{galat}</Banner> : null}
        {data && !data.migrated ? (
          <Banner tone="warning" icon={<Warning size={18} />}>Short links need a database update first: run migration 202612020001, then reload this page.</Banner>
        ) : data && !data.ready ? (
          <Banner tone="info" icon={<Info size={18} />}>Domains can only be connected on the live Tally server. Domains already connected are listed below.</Banner>
        ) : null}

        {data?.ready ? (
          <form onSubmit={(event) => void sambungkan(event)} className="flex flex-col gap-3 rounded-[10px] border border-outline-variant bg-surface-container-lowest px-5 py-4">
            <h2 className="text-title-medium font-medium">Connect a domain</h2>
            <div className="flex flex-wrap items-start gap-3">
              <TextField
                className="min-w-0 flex-1 basis-72"
                label="Domain"
                value={masukan}
                onChange={(event) => { setMasukan(event.target.value); setGalatMasukan(""); }}
                placeholder="go.yourbrand.com"
                autoComplete="off"
                spellCheck={false}
                error={galatMasukan || undefined}
                hint="Best: a subdomain of a domain you have had for a while. Company networks often block domains younger than 30 days."
              />
              <Button type="submit" className="sm:mt-7" icon={<Plus size={16} weight="bold" />} loading={menyambung} disabled={masukan.trim().length < 4}>Connect domain</Button>
            </div>
          </form>
        ) : null}

        {!data && !galat ? (
          <div aria-label="Loading domains" className="flex flex-col gap-4">
            {[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-[10px] bg-surface-container-high" />)}
          </div>
        ) : data && domains.length === 0 && data.migrated ? (
          <EmptyState
            icon={<LinkSimple size={40} />}
            title="No domains yet"
            description="Connect a domain such as go.yourbrand.com. Event admins can then make short links and QR codes on it."
          />
        ) : (
          <div className="flex flex-col gap-4">
            {domains.map((domain) => <KartuDomain key={domain.id} domain={domain} siap={Boolean(data?.ready)} onBerubah={muat} />)}
          </div>
        )}
      </main>
    </div>
  );
}
