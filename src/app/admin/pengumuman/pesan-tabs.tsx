"use client";

import { LinkTabs } from "@/components/m3";
import { useIzinKustom } from "@/components/admin/page-context";

/**
 * Tab menu Pesan peserta. Satu baris menu untuk keduanya, supaya sidebar
 * tidak bertambah dan lipatan layar 1280x588 tidak bergeser:
 *
 *   Kiriman      email (dan nanti WhatsApp) ke kotak masuk peserta
 *   Pengumuman   kabar di lonceng halaman acara dan Dashboard saya (#52)
 *   Email otomatis  email Konfirmasi pendaftaran (nanti juga pengingat H-1)
 *   Short links  tautan pendek dan QR di domain workspace (/domains)
 *
 * Alamat menu tetap /admin/pengumuman, jadi Terakhir dibuka dan Ctrl K yang
 * menyimpan alamat lama tetap sampai.
 */
export function PesanTabs() {
  // Email otomatis tetap milik panitia (lihat HALAMAN_PEMILIK di izin-modul).
  const kustom = Boolean(useIzinKustom());
  return (
    <LinkTabs
      label="Messages"
      tabs={[
        { href: "/admin/pengumuman", label: "Blasts" },
        { href: "/admin/pengumuman/lonceng", label: "Announcements" },
        ...(kustom ? [] : [{ href: "/admin/pengumuman/otomatis", label: "Automated emails" }, { href: "/admin/pengumuman/tautan", label: "Short links" }]),
      ]}
    />
  );
}
