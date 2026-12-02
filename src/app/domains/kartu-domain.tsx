"use client";

import { Trash, Warning } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { Button, Dialog, StatusChip, TextField } from "@/components/m3";
import { Catatan, KartuRecord } from "@/components/admin/domain-panel";
import { useToast } from "@/components/toast";
import { pesanGalatApi } from "@/lib/api-message";
import { plural } from "@/lib/plural";
import { HARI_DOMAIN_BARU } from "@/lib/tautan-pendek/aturan";

type RecordDns = { purpose: "arah" | "kepemilikan"; type: "CNAME" | "A" | "TXT"; name: string; value: string };

export type DomainPendek = {
  id: string; domain: string; status: "menunggu" | "aktif" | "bermasalah"; root_url: string | null;
  registered_at: string | null; age_days: number | null; records: RecordDns[]; problem: string | null; target: string | null;
  created_at: string; last_checked_at: string | null; links: number; events: number;
};

const tanggal = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

function masalah(domain: DomainPendek): ReactNode {
  switch (domain.problem) {
    case "mengarah_lain":
      return <>This domain still points to <code className="font-mono">{domain.target}</code>, not to Tally. Change the <span className="font-medium">Value</span> to exactly the one above.</>;
    case "record_lama":
      return <>The right record is in place, but an old record still points to <code className="font-mono">{domain.target}</code>. Delete the old one and keep only the record above.</>;
    case "cloudflare":
      return <>This domain goes through the Cloudflare proxy (orange cloud). Set the record to <span className="font-medium">DNS only</span> (grey cloud).</>;
    case "caa":
      return <>A CAA record on this domain does not allow Let&apos;s Encrypt, so HTTPS cannot be set up. Add <code className="font-mono">0 issue &quot;letsencrypt.org&quot;</code>.</>;
    default:
      return null;
  }
}

function chip(domain: DomainPendek) {
  if (domain.status === "aktif") return <StatusChip tone="success" dot>Active</StatusChip>;
  if (domain.status === "bermasalah") return <StatusChip tone="warning" dot>Problem</StatusChip>;
  if (masalah(domain)) return <StatusChip tone="error" dot>DNS not right yet</StatusChip>;
  if (domain.problem === "https" || domain.problem === "tidak_terbuka") return <StatusChip tone="primary" dot>Setting up HTTPS</StatusChip>;
  return <StatusChip tone="warning" dot>Waiting for DNS</StatusChip>;
}

/** Satu domain short link: status, DNS, umur domain, alamat akar, dan Hapus. */
export function KartuDomain({ domain, siap, onBerubah }: { domain: DomainPendek; siap: boolean; onBerubah: () => Promise<void> }) {
  const toast = useToast();
  const [sibuk, setSibuk] = useState<"" | "periksa" | "akar" | "hapus">("");
  const [akar, setAkar] = useState(domain.root_url ?? "");
  const [galatAkar, setGalatAkar] = useState("");
  const [tanyaHapus, setTanyaHapus] = useState(false);
  const baru = domain.age_days !== null && domain.age_days < HARI_DOMAIN_BARU;

  async function kirim(method: "PATCH" | "DELETE", body: unknown, kunci: typeof sibuk, berhasil: string, onGalat?: (pesan: string) => void) {
    setSibuk(kunci);
    const url = method === "DELETE" ? `/api/admin/domain-pendek?id=${domain.id}` : "/api/admin/domain-pendek";
    const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    const json = response ? await response.json().catch(() => null) : null;
    setSibuk("");
    if (!response?.ok) {
      const pesan = pesanGalatApi(json) ?? (response ? "Not saved. Try again." : "No connection to Tally. Check the internet, then try again.");
      if (onGalat) onGalat(pesan); else toast.error(pesan);
      return false;
    }
    toast.success(berhasil);
    await onBerubah();
    return true;
  }

  async function salin(teks: string, judul: string) {
    try {
      await navigator.clipboard.writeText(teks);
      toast.success(judul);
    } catch {
      toast.error("Could not copy", "Copy the text by hand.");
    }
  }

  const teksMasalah = masalah(domain);
  return (
    <section aria-label={domain.domain} className="flex min-w-0 flex-col gap-4 rounded-[10px] border border-outline-variant bg-surface-container-lowest px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="min-w-0 break-all text-title-medium font-medium">{domain.domain}</h2>
        {chip(domain)}
      </div>
      <p className="text-body-medium text-on-surface-variant">
        {domain.links ? `${plural(domain.links, "short link")} in ${plural(domain.events, "event")}` : "No short links yet"}
        {domain.registered_at ? ` · Registered ${tanggal(domain.registered_at)}` : ""}
      </p>

      {baru ? (
        <Catatan tone="warning">
          <span className="font-medium">Registered {domain.age_days === 0 ? "today" : `${plural(domain.age_days ?? 0, "day")} ago.`}</span>{" "}
          Many company networks block domains younger than {HARI_DOMAIN_BARU} days or with no web category, so links may not open on an office laptop. Wait until {tanggal(new Date(Date.parse(domain.registered_at ?? "") + HARI_DOMAIN_BARU * 86_400_000).toISOString())} before sharing links widely, point the domain itself to a real page below, and ask the security vendors to categorise it (Zscaler, Palo Alto Networks, Cisco Talos, Fortinet, Broadcom). Test one link from a client&apos;s office laptop first.
        </Catatan>
      ) : null}

      {domain.status !== "aktif" ? (
        <div className="flex flex-col gap-3">
          <p className="text-body-medium">Add {domain.records.length > 1 ? "these records" : "this record"} at your domain provider. Tally checks every 5 minutes and turns on HTTPS by itself.</p>
          {domain.records.map((record) => <KartuRecord key={`${record.type}-${record.name}`} record={record} onCopy={(label, nilai) => void salin(nilai, `${label} copied`)} />)}
          {teksMasalah ? <Catatan tone="error">{teksMasalah}</Catatan> : null}
          {siap ? (
            <div>
              <Button variant="outlined" size="sm" loading={sibuk === "periksa"} onClick={() => void kirim("PATCH", { id: domain.id, aksi: "periksa" }, "periksa", "Checked")}>Check now</Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <form
        className="flex flex-wrap items-start gap-3 border-t border-outline-variant pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          setGalatAkar("");
          void kirim("PATCH", { id: domain.id, root_url: akar.trim() || null }, "akar", akar.trim() ? "Saved" : "Saved. The domain itself now shows “This link is not active”.", setGalatAkar);
        }}
      >
        <TextField
          className="min-w-0 flex-1 basis-72"
          label={`When someone opens ${domain.domain} itself`}
          value={akar}
          onChange={(event) => { setAkar(event.target.value); setGalatAkar(""); }}
          placeholder="https://yourbrand.com"
          autoComplete="off"
          spellCheck={false}
          optional
          error={galatAkar || undefined}
          hint="Send them to your website. Left empty, they see a short “This link is not active” page."
        />
        <Button type="submit" variant="outlined" className="sm:mt-7" loading={sibuk === "akar"} disabled={akar.trim() === (domain.root_url ?? "")}>Save</Button>
      </form>

      <div className="flex justify-end">
        <Button variant="text" size="sm" icon={<Trash size={16} />} onClick={() => setTanyaHapus(true)}>Remove domain</Button>
      </div>

      <Dialog
        open={tanyaHapus}
        onClose={() => setTanyaHapus(false)}
        dismissible={sibuk !== "hapus"}
        icon={<Warning size={22} />}
        tone="danger"
        title={`Remove ${domain.domain}?`}
        description={domain.links ? `${plural(domain.links, "short link")} still use this domain. Delete them in each event first, so printed links don't stop working without notice.` : "Tally stops answering on this domain. You can connect it again later."}
        actions={
          <>
            <Button variant="outlined" size="sm" disabled={sibuk === "hapus"} onClick={() => setTanyaHapus(false)}>Cancel</Button>
            <Button size="sm" variant="danger" loading={sibuk === "hapus"} disabled={domain.links > 0} onClick={() => void kirim("DELETE", null, "hapus", `${domain.domain} removed`).then((ok) => { if (ok) setTanyaHapus(false); })}>Remove domain</Button>
          </>
        }
      />
    </section>
  );
}
