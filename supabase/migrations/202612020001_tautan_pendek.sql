-- Short links: domain sekali di workspace (/domains), tautan dibuat per acara
-- (Messages > Short links). Aditif: tiga tabel baru, satu fungsi, dan job
-- pg_cron tally-domain dijadwalkan ulang supaya ikut memeriksa domain short
-- link. Tidak mengubah baris yang ada.
--
-- short_domains          domain short link milik workspace (super admin).
--   status sama dengan event_domains: menunggu, aktif, bermasalah.
--   root_url: tujuan saat domainnya sendiri dibuka (null = halaman "tidak aktif").
--   registered_at: tanggal domain didaftarkan (RDAP), untuk peringatan
--   "domain baru sering diblokir jaringan kantor"; null bila tidak terbaca.
-- short_links            satu tautan, milik satu acara. Kode unik per domain.
--   target_kind: url (alamat bebas) atau halaman acara (event_page, daftar,
--   masuk, rundown), yang dibangun saat diklik supaya ikut slug dan domain
--   klien terbaru.
-- short_link_clicks      hitungan klik per tautan per hari, sumber, perangkat.
--   Tanpa IP, tanpa user agent, tanpa data pribadi.
-- short_link_click(...)  tambah satu klik (atomik). Hanya service role.
-- Semua tabel hanya dibaca dan ditulis server (service role).
begin;
set local lock_timeout = '5s';

create table if not exists public.short_domains (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique
    check (domain = lower(domain) and char_length(domain) between 4 and 253 and domain ~ '^[a-z0-9.-]+$'),
  status text not null default 'menunggu' check (status in ('menunggu', 'aktif', 'bermasalah')),
  root_url text check (root_url is null or (char_length(root_url) <= 2000 and root_url ~ '^https?://')),
  registered_at timestamptz,
  records jsonb not null default '[]'::jsonb check (jsonb_typeof(records) = 'array'),
  problem text,
  fail_count integer not null default 0 check (fail_count >= 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  status_since timestamptz not null default now(),
  last_checked_at timestamptz,
  activated_at timestamptz
);

create table if not exists public.short_links (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  domain_id uuid not null references public.short_domains(id) on delete restrict,
  code text not null check (char_length(code) between 1 and 64 and code ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'),
  target_kind text not null default 'url' check (target_kind in ('url', 'event_page', 'daftar', 'masuk', 'rundown')),
  target_url text check (target_url is null or (char_length(target_url) <= 2000 and target_url ~ '^https?://')),
  utm jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object'),
  paused boolean not null default false,
  expires_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint short_links_target_ok check ((target_kind = 'url') = (target_url is not null)),
  constraint short_links_domain_code_key unique (domain_id, code),
  constraint short_links_event_id_id_key unique (event_id, id)
);
create index if not exists short_links_event_idx on public.short_links (event_id, created_at desc);

create table if not exists public.short_link_clicks (
  event_id uuid not null,
  link_id uuid not null,
  day date not null,
  source text not null check (source in ('direct', 'qr', 'whatsapp', 'instagram', 'facebook', 'linkedin', 'x', 'email', 'other')),
  device text not null check (device in ('mobile', 'desktop')),
  clicks integer not null default 0 check (clicks >= 0),
  primary key (link_id, day, source, device),
  foreign key (event_id, link_id) references public.short_links (event_id, id) on delete cascade
);
create index if not exists short_link_clicks_event_day_idx on public.short_link_clicks (event_id, day);

alter table public.short_domains enable row level security;
alter table public.short_links enable row level security;
alter table public.short_link_clicks enable row level security;
revoke all on table public.short_domains from public, anon, authenticated;
revoke all on table public.short_links from public, anon, authenticated;
revoke all on table public.short_link_clicks from public, anon, authenticated;

create or replace function public.short_link_click(p_link uuid, p_day date, p_source text, p_device text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.short_link_clicks (event_id, link_id, day, source, device, clicks)
  select l.event_id, l.id, p_day, p_source, p_device, 1
    from public.short_links l
   where l.id = p_link
  on conflict (link_id, day, source, device)
  do update set clicks = public.short_link_clicks.clicks + 1;
$$;
revoke all on function public.short_link_click(uuid, date, text, text) from public, anon, authenticated;
grant execute on function public.short_link_click(uuid, date, text, text) to service_role;

commit;

-- Penjadwal (di luar transaksi: cron.schedule mengganti job bernama sama).
-- Sama dengan 202610040001, ditambah syarat short_domains: /api/cron/domain
-- kini memeriksa domain klien dan domain short link.
select cron.schedule(
  'tally-domain',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'tally_site_url' limit 1) || '/api/cron/domain',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'tally_cron_secret' limit 1),
        'Content-Type', 'application/json'
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 5000
    )
    where exists (select 1 from vault.decrypted_secrets where name = 'tally_site_url')
      and exists (select 1 from vault.decrypted_secrets where name = 'tally_cron_secret')
      and (
        exists (
          select 1 from public.event_domains
           where (status = 'menunggu' and created_at > now() - interval '72 hours')
              or status in ('aktif', 'bermasalah')
        )
        or exists (
          select 1 from public.short_domains
           where (status = 'menunggu' and created_at > now() - interval '72 hours')
              or status in ('aktif', 'bermasalah')
        )
      );
  $job$
);

notify pgrst, 'reload schema';
