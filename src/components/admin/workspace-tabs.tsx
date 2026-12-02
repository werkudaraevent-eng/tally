"use client";

import { useEffect, useRef } from "react";
import { CalendarDots, LinkSimple, ShieldCheck, Sparkle } from "@phosphor-icons/react";
import Link from "next/link";

// Ikon tab disembunyikan di bawah 640px: di 390px label "Users & roles" patah
// dua baris di sebelah avatar bila ikonnya ikut.
const TAB = "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-body-medium";
const AKTIF = "bg-[var(--press-active)] font-medium text-on-surface";
const DIAM = "text-on-surface-variant hover:bg-[var(--press-hover)]";

/**
 * Dua halaman tingkat workspace, di luar acara mana pun: daftar acara dan akun
 * panitia. Akun berlaku untuk semua acara, jadi ia duduk di sebelah Events,
 * bukan di dalam salah satu acara (pola yang sama dengan Stripe dan Shopify:
 * tim dikelola di tingkat akun, bukan per toko atau per produk).
 *
 * Hanya untuk admin dan super admin. Peran lain tidak bisa membuka /users, dan
 * tab yang mengantar ke penolakan lebih buruk daripada tidak ada tab. Tab AI
 * (kunci, model, dan biaya AI untuk seluruh Tally) hanya untuk pemilik, dengan
 * alasan yang sama. Tab Domains (domain short link untuk semua acara) juga
 * milik pemilik: satu domain dipakai bersama oleh setiap acara.
 */
export function WorkspaceTabs({ current, owner = false }: { current: "events" | "users" | "ai" | "domains"; owner?: boolean }) {
  // Di 390 px tab pemilik lebih lebar dari layar: strip menggulir sendiri
  // supaya menu akun tetap terlihat, dan tab yang aktif digulir ke pandangan.
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = strip.current;
    const aktif = nav?.querySelector<HTMLElement>("[aria-current=page]");
    if (nav && aktif && aktif.offsetLeft + aktif.offsetWidth > nav.clientWidth) nav.scrollLeft = aktif.offsetLeft - 8;
  }, [current]);
  return (
    <nav ref={strip} aria-label="Workspace" className="ml-2 flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] sm:ml-4">
      <Link href="/events" aria-current={current === "events" ? "page" : undefined} className={`${TAB} ${current === "events" ? AKTIF : DIAM}`}>
        <CalendarDots size={16} className="max-sm:hidden" /> Events
      </Link>
      <Link href="/users" aria-current={current === "users" ? "page" : undefined} className={`${TAB} ${current === "users" ? AKTIF : DIAM}`}>
        <ShieldCheck size={16} className="max-sm:hidden" /> Users &amp; roles
      </Link>
      {owner ? (
        <Link href="/ai" aria-current={current === "ai" ? "page" : undefined} className={`${TAB} ${current === "ai" ? AKTIF : DIAM}`}>
          <Sparkle size={16} className="max-sm:hidden" /> AI
        </Link>
      ) : null}
      {owner ? (
        <Link href="/domains" aria-current={current === "domains" ? "page" : undefined} className={`${TAB} ${current === "domains" ? AKTIF : DIAM}`}>
          <LinkSimple size={16} className="max-sm:hidden" /> Domains
        </Link>
      ) : null}
    </nav>
  );
}
