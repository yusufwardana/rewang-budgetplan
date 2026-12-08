-- RewangOS Supabase PostgreSQL schema
-- Run this file in Supabase SQL Editor before deploying the application.
-- The service-role key is used only by the server. Never expose it to browser code.

create table if not exists public.rab_settings (
  id smallint primary key check (id = 1),
  judul text not null,
  periode text not null,
  ppn double precision not null,
  contingency double precision not null,
  kurs_usd_idr double precision not null,
  catatan_kurs text not null default '',
  hosting_terpilih text not null default '',
  hosting_override double precision,
  updated_at timestamptz not null default now()
);

create table if not exists public.rab_items (
  id text primary key,
  kode text not null,
  status text not null check (status in ('Aktif', 'Nonaktif')),
  kategori text not null,
  item text not null,
  keterangan text not null default '',
  volume double precision not null default 0,
  satuan text not null default '',
  harga_satuan double precision not null default 0,
  kelompok text not null check (kelompok in ('Inti', 'Opsional')),
  pola_biaya text not null default '',
  basis_harga text not null default '',
  sumber text not null default '',
  url_sumber text not null default '',
  ppn text not null check (ppn in ('Ya', 'Tidak')),
  is_hosting boolean not null default false,
  varian_terpilih text not null default '',
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.app_auth (
  id smallint primary key check (id = 1),
  passcode_salt text not null,
  passcode_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists rab_items_sort_order_idx
  on public.rab_items (sort_order, id);

alter table public.rab_settings enable row level security;
alter table public.rab_items enable row level security;
alter table public.app_auth enable row level security;

-- No anon/authenticated policies are intentionally created.
-- Only the server-side service_role key can access these tables.
