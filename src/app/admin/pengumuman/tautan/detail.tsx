"use client";

import { Copy, Trash, X } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, DetailSection, IconButton, Pane, PaneBody, PaneFooter, SelectField, StatusChip, Switch, TextField } from "@/components/m3";
import { useToast } from "@/components/toast";
import { HALAMAN_ACARA, hariDi, labelTujuan, type JenisTujuan } from "@/lib/tautan-pendek/aturan";
import { BagianKlik, BagianQr } from "./klik";
import { statusLink, type Domain, type Draf, type Link } from "./jenis";

export type GalatKolom = Partial<Record<"code" | "target_url" | "domain_id", string>>;

type Props = {
  draf: Draf;
  ubah: (patch: Partial<Draf>) => void;
  link: Link | null;
  domains: Domain[];
  zona: string;
  galat: GalatKolom;
  sibuk: "" | "simpan" | "jeda" | "hapus";
  berubah: boolean;
  versiKlik: number;
  onSimpan: () => void;
  onJeda: (paused: boolean) => void;
  onHapus: () => void;
  onTutup: () => void;
};

export const alamatPendek = (domain: Domain | undefined, kode: string) => (domain ? `${domain.domain}/${kode}` : kode);

const CHIP = {
  aktif: <StatusChip tone="success" dot>Active</StatusChip>,
  jeda: <StatusChip tone="neutral" dot>Paused</StatusChip>,
  kedaluwarsa: <StatusChip tone="neutral" dot>Expired</StatusChip>,
  domain: <StatusChip tone="warning" dot>Domain not ready</StatusChip>,
};
export const chipLink = (link: Link, domain: Domain | undefined) => CHIP[statusLink(link, domain)];

/** Panel kanan: alamat, QR, klik, dan isian satu short link (atau isian tautan baru). */
export function DetailTautan({ draf, ubah, link, domains, zona, galat, sibuk, berubah, versiKlik, onSimpan, onJeda, onHapus, onTutup }: Props) {
  const toast = useToast();
  const [utmBuka, setUtmBuka] = useState(Boolean(draf.utm.source || draf.utm.medium || draf.utm.campaign));
  const domain = domains.find((d) => d.id === (link?.domain_id ?? draf.domain_id));
  const alamat = link ? `https://${alamatPendek(domain, link.code)}` : "";
  const baru = !link;
  const [besok] = useState(() => hariDi(new Date(Date.now() + 86_400_000), zona));

  async function salin() {
    try {
      await navigator.clipboard.writeText(alamat);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy", "Copy the link by hand.");
    }
  }

  return (
    <Pane as="aside" aria-label={baru ? "New short link" : `Short link ${alamatPendek(domain, link.code)}`}>
      <div className="flex shrink-0 items-start gap-3 border-b border-outline-variant px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 className="min-w-0 break-all text-title-medium font-semibold leading-6">{baru ? "New short link" : alamatPendek(domain, link.code)}</h2>
          <p className="text-body-medium text-on-surface-variant">{baru ? "Works as soon as you create it." : labelTujuan(link.target_kind)}</p>
        </div>
        {link ? chipLink(link, domain) : null}
        <IconButton size="sm" label="Close details" onClick={onTutup} disabled={sibuk !== ""}>
          <X size={16} />
        </IconButton>
      </div>

      <PaneBody>
        {link ? (
          <>
            <DetailSection title="Link">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-all text-body-medium">{alamat}</span>
                <Button variant="outlined" size="sm" icon={<Copy size={16} />} onClick={() => void salin()}>Copy</Button>
              </div>
              <Switch
                label="Paused"
                description="People who open it see “This link is not active”. Turn off to make it work again."
                checked={link.paused}
                disabled={sibuk !== ""}
                simpan
                onChange={(nyala) => onJeda(nyala)}
              />
            </DetailSection>
            <BagianQr alamat={alamat} kode={link.code} />
            <BagianKlik linkId={link.id} zona={zona} versi={versiKlik} />
          </>
        ) : null}

        <form
          id="form-tautan"
          onSubmit={(event) => { event.preventDefault(); onSimpan(); }}
        >
          <DetailSection title={baru ? undefined : "Settings"}>
            <SelectField label="Goes to" value={draf.target_kind} onChange={(event) => ubah({ target_kind: event.target.value as JenisTujuan })}>
              {HALAMAN_ACARA.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
              <option value="url">Other link</option>
            </SelectField>
            {draf.target_kind === "url" ? (
              <TextField
                label="Address"
                value={draf.target_url}
                onChange={(event) => ubah({ target_url: event.target.value })}
                placeholder="https://"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                error={galat.target_url}
                hint="Google Drive folder, Zoom meeting, form, or any web page."
              />
            ) : (
              <p className="text-body-small text-on-surface-variant">Follows this event&apos;s address, also after the client domain or event address changes.</p>
            )}
            {domains.length > 1 ? (
              <SelectField label="Domain" value={draf.domain_id} error={galat.domain_id} onChange={(event) => ubah({ domain_id: event.target.value })}>
                {domains.map((d) => <option key={d.id} value={d.id}>{d.domain}</option>)}
              </SelectField>
            ) : null}
            <TextField
              label="Short link"
              value={draf.code}
              onChange={(event) => ubah({ code: event.target.value })}
              autoComplete="off"
              spellCheck={false}
              maxLength={64}
              error={galat.code}
              hint={`${domains.find((d) => d.id === draf.domain_id)?.domain ?? ""}/${draf.code.trim().toLowerCase().replace(/[\s_]+/g, "-") || "…"}. Letters, numbers and dashes.`}
            />
            {utmBuka ? (
              <div className="flex flex-col gap-3">
                <TextField label="UTM source" optional value={draf.utm.source ?? ""} onChange={(event) => ubah({ utm: { ...draf.utm, source: event.target.value } })} placeholder="whatsapp" maxLength={100} />
                <TextField label="UTM medium" optional value={draf.utm.medium ?? ""} onChange={(event) => ubah({ utm: { ...draf.utm, medium: event.target.value } })} placeholder="chat" maxLength={100} />
                <TextField label="UTM campaign" optional value={draf.utm.campaign ?? ""} onChange={(event) => ubah({ utm: { ...draf.utm, campaign: event.target.value } })} placeholder="invitation-1" maxLength={100} hint="Added to the address so the website's own analytics can tell where visitors came from." />
              </div>
            ) : (
              <div>
                <Button type="button" variant="text" size="sm" onClick={() => setUtmBuka(true)}>Add UTM tags</Button>
              </div>
            )}
            <TextField
              label="Stops working after"
              optional
              type="date"
              min={baru ? besok : undefined}
              value={draf.expires_on}
              onChange={(event) => ubah({ expires_on: event.target.value })}
              hint="End of that day, event time. Leave empty to keep it working."
            />
          </DetailSection>
        </form>
      </PaneBody>

      <PaneFooter>
        {link ? (
          <Button type="button" variant="text" size="sm" icon={<Trash size={16} />} disabled={sibuk !== ""} simpan onClick={onHapus} className="mr-auto">Delete</Button>
        ) : null}
        <Button type="button" variant="outlined" size="sm" disabled={sibuk !== ""} onClick={onTutup}>Cancel</Button>
        <Button type="submit" form="form-tautan" size="sm" simpan loading={sibuk === "simpan"} disabled={!berubah || !draf.code.trim() || (draf.target_kind === "url" && !draf.target_url.trim())}>
          {baru ? "Create short link" : "Save changes"}
        </Button>
      </PaneFooter>
    </Pane>
  );
}
