import crypto from 'node:crypto';
import { CATEGORIES, DEFAULT_DATA, getVariantsForItem } from '../defaultData.js';
import type { CategoryName, ItemKelompok, ItemPpn, ItemStatus, RabItem, RabState } from '../types.js';

export class SupabaseConfigError extends Error {
  constructor(message = 'Supabase belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.') {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

function requireSupabaseConfig(): { url: string; key: string } {
  const rawUrl = process.env.SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!rawUrl || !key) {
    throw new SupabaseConfigError();
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SupabaseConfigError('SUPABASE_URL tidak valid.');
  }
  const isLoopback = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new SupabaseConfigError('SUPABASE_URL harus menggunakan protokol HTTPS.');
  }
  return { url: parsed.origin, key };
}

async function tableRequest<T>(
  table: string,
  query = '',
  init: RequestInit = {}
): Promise<T> {
  const { url, key } = requireSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/${table}${query ? `?${query}` : ''}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {})
    }
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase ${table} request failed (${response.status}): ${body.slice(0, 500)}`);
  }
  return (body ? JSON.parse(body) : null) as T;
}

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  return (raw.length === 0 ? fallback : raw).slice(0, maxLen);
}

function clampNum(value: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function safeHttpUrl(value: unknown): string {
  const s = clampStr(value, 500, '');
  return s && /^https?:\/\//i.test(s) ? s : '';
}

export function sanitizeItemId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `item_${Date.now().toString(36)}`;
}

function normalizeKategori(val: unknown): CategoryName {
  return CATEGORIES.includes(val as CategoryName) ? (val as CategoryName) : 'Infrastruktur & Platform';
}
function normalizeStatus(val: unknown): ItemStatus {
  return val === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
}
function normalizeKelompok(val: unknown): ItemKelompok {
  return val === 'Opsional' ? 'Opsional' : 'Inti';
}
function normalizePpn(val: unknown): ItemPpn {
  return val === 'Ya' ? 'Ya' : 'Tidak';
}

type SettingsRow = {
  judul: string; periode: string; ppn: number; contingency: number; kurs_usd_idr: number;
  catatan_kurs: string; hosting_terpilih: string; hosting_override: number | null;
};
type ItemRow = {
  id: string; kode: string; status: string; kategori: string; item: string; keterangan: string;
  volume: number; satuan: string; harga_satuan: number; kelompok: string; pola_biaya: string;
  basis_harga: string; sumber: string; url_sumber: string; ppn: string; is_hosting: boolean;
  varian_terpilih: string; sort_order: number;
};

function baselineSettings(): Record<string, unknown> {
  return {
    id: 1,
    judul: DEFAULT_DATA.meta.judul,
    periode: DEFAULT_DATA.meta.periode,
    ppn: DEFAULT_DATA.pengaturan.ppn,
    contingency: DEFAULT_DATA.pengaturan.contingency,
    kurs_usd_idr: DEFAULT_DATA.pengaturan.kurs_usd_idr,
    catatan_kurs: DEFAULT_DATA.pengaturan.catatan_kurs,
    hosting_terpilih: DEFAULT_DATA.hosting_terpilih ?? '',
    hosting_override: DEFAULT_DATA.hosting_override ?? null,
    updated_at: new Date().toISOString()
  };
}

function baselineItems(): Record<string, unknown>[] {
  const now = new Date().toISOString();
  return DEFAULT_DATA.items.map((it, idx) => ({
    id: sanitizeItemId(it.id || it.kode), kode: it.kode, status: it.status, kategori: it.kategori,
    item: it.item, keterangan: it.keterangan, volume: it.volume, satuan: it.satuan,
    harga_satuan: it.harga_satuan, kelompok: it.kelompok, pola_biaya: it.pola_biaya,
    basis_harga: it.basis_harga, sumber: it.sumber, url_sumber: it.url_sumber,
    ppn: it.ppn, is_hosting: Boolean(it.is_hosting), varian_terpilih: it.varian_terpilih ?? '',
    sort_order: idx, updated_at: now
  }));
}

let seedPromise: Promise<void> | null = null;
async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      const settings = await tableRequest<SettingsRow[]>('rab_settings', 'select=id&id=eq.1');
      if (!settings.length) {
        await tableRequest('rab_settings', 'on_conflict=id', {
          method: 'POST',
          headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify([baselineSettings()])
        });
      }
      await tableRequest('rab_items', 'on_conflict=id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify(baselineItems())
      });
    })().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  await seedPromise;
}

async function writeBaselineData(): Promise<void> {
  await tableRequest('rab_items', 'id=not.is.null', { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  await tableRequest('rab_settings', 'id=eq.1', {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(baselineSettings())
  });
  await tableRequest('rab_items', 'on_conflict=id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(baselineItems())
  });
}

export function getBaselineRabState(): RabState {
  const cloned = structuredClone(DEFAULT_DATA);
  cloned.items = cloned.items.map((it) => ({
    ...it,
    id: sanitizeItemId(it.id || it.kode),
    url_sumber: safeHttpUrl(it.url_sumber),
    varian_terpilih: it.varian_terpilih ?? '',
    opsi_varian: getVariantsForItem(it.kode, cloned.opsi_hosting)
  }));
  return cloned;
}

export async function getRabState(): Promise<RabState> {
  if (!isSupabaseConfigured()) {
    return getBaselineRabState();
  }
  await ensureSeeded();
  const [settingsRows, rows] = await Promise.all([
    tableRequest<SettingsRow[]>('rab_settings', 'select=*&id=eq.1&limit=1'),
    tableRequest<ItemRow[]>('rab_items', 'select=*&order=sort_order.asc,id.asc')
  ]);
  const settings = settingsRows[0];
  const cloned = structuredClone(DEFAULT_DATA);
  if (settings) {
    cloned.meta.judul = settings.judul;
    cloned.meta.periode = settings.periode;
    cloned.pengaturan.ppn = Number(settings.ppn);
    cloned.pengaturan.contingency = Number(settings.contingency);
    cloned.pengaturan.kurs_usd_idr = Number(settings.kurs_usd_idr);
    cloned.pengaturan.catatan_kurs = settings.catatan_kurs;
    cloned.hosting_terpilih = settings.hosting_terpilih;
    cloned.hosting_override = settings.hosting_override == null ? null : Number(settings.hosting_override);
  }
  cloned.items = rows.map((r) => {
    const opsiVarian = getVariantsForItem(r.kode, cloned.opsi_hosting);
    let varianTerpilih = r.varian_terpilih ?? '';
    let itemTitle = r.item;
    let itemKeterangan = r.keterangan;
    let itemSumber = r.sumber;
    let itemUrl = safeHttpUrl(r.url_sumber);
    if (r.kode === 'A2') {
      varianTerpilih = cloned.hosting_override != null ? '' : (cloned.hosting_terpilih || varianTerpilih);
      const matched = cloned.opsi_hosting.find((h) => h.nama === cloned.hosting_terpilih);
      if (matched && varianTerpilih) {
        itemTitle = matched.nama;
        itemKeterangan = `${matched.jenis} — ${matched.spesifikasi}. ${matched.catatan}`;
        itemSumber = matched.sumber;
        itemUrl = safeHttpUrl(matched.sumber);
      }
    } else if (varianTerpilih) {
      const matched = opsiVarian.find((v) => v.nama === varianTerpilih);
      if (matched?.item_title) itemTitle = matched.item_title;
    }
    return {
      id: r.id, kode: r.kode, status: normalizeStatus(r.status), kategori: normalizeKategori(r.kategori),
      item: itemTitle, keterangan: itemKeterangan, volume: Number(r.volume), satuan: r.satuan,
      harga_satuan: Number(r.harga_satuan), kelompok: normalizeKelompok(r.kelompok),
      pola_biaya: r.pola_biaya, basis_harga: r.basis_harga, sumber: itemSumber, url_sumber: itemUrl,
      ppn: normalizePpn(r.ppn), is_hosting: Boolean(r.is_hosting), varian_terpilih: varianTerpilih,
      opsi_varian: opsiVarian
    };
  });
  return cloned;
}

export async function updateSettings(input: { ppn?: unknown; contingency?: unknown; kurs_usd_idr?: unknown }): Promise<RabState> {
  const current = await getRabState();
  const next = {
    ppn: input.ppn !== undefined ? clampNum(input.ppn, 0, 1, current.pengaturan.ppn) : current.pengaturan.ppn,
    contingency: input.contingency !== undefined ? clampNum(input.contingency, 0, 1, current.pengaturan.contingency) : current.pengaturan.contingency,
    kurs_usd_idr: input.kurs_usd_idr !== undefined ? clampNum(input.kurs_usd_idr, 0, 1000000, current.pengaturan.kurs_usd_idr) : current.pengaturan.kurs_usd_idr,
    updated_at: new Date().toISOString()
  };
  await tableRequest('rab_settings', 'id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(next) });
  return getRabState();
}

export async function updateHosting(input: { hosting_terpilih?: unknown; hosting_override?: unknown; a2_harga_satuan?: unknown }): Promise<RabState> {
  const current = await getRabState();
  const nextHosting = input.hosting_terpilih !== undefined ? clampStr(input.hosting_terpilih, 120, '') : (current.hosting_terpilih ?? '');
  const nextOverride = input.hosting_override === null ? null : input.hosting_override !== undefined
    ? clampNum(input.hosting_override, 0, 10000000000, 0) : (current.hosting_override ?? null);
  const now = new Date().toISOString();
  await tableRequest('rab_settings', 'id=eq.1', {
    method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ hosting_terpilih: nextHosting, hosting_override: nextOverride, updated_at: now })
  });
  const variant = nextOverride !== null ? '' : nextHosting;
  const matched = current.opsi_hosting.find((h) => h.nama === nextHosting);
  const patch: Record<string, unknown> = { varian_terpilih: variant, updated_at: now };
  if (input.a2_harga_satuan !== undefined) patch.harga_satuan = clampNum(input.a2_harga_satuan, 0, 100000000000, 0);
  if (matched) {
    patch.item = nextOverride !== null ? `${matched.nama} (Custom)` : matched.nama;
    patch.keterangan = `${matched.jenis} — ${matched.spesifikasi}. ${matched.catatan}`;
    patch.sumber = matched.sumber;
    patch.url_sumber = safeHttpUrl(matched.sumber);
  }
  await tableRequest('rab_items', 'kode=eq.A2', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
  return getRabState();
}

export async function createItem(input: Record<string, unknown>): Promise<RabState> {
  const kode = clampStr(input.kode, 24, '');
  const item = clampStr(input.item, 200, '');
  if (!kode || !item) throw new Error('Kode dan nama item wajib diisi.');
  const current = await tableRequest<ItemRow[]>('rab_items', 'select=sort_order&order=sort_order.desc&limit=1');
  const now = new Date().toISOString();
  await tableRequest('rab_items', '', {
    method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([{
      id: sanitizeItemId(`${kode}_${Date.now().toString(36)}`), kode, status: normalizeStatus(input.status),
      kategori: normalizeKategori(input.kategori), item, keterangan: clampStr(input.keterangan, 1000, 'Item tambahan (input manual).'),
      volume: clampNum(input.volume, 0, 1000000000, 1), satuan: clampStr(input.satuan, 40, 'paket'),
      harga_satuan: clampNum(input.harga_satuan, 0, 100000000000, 0), kelompok: normalizeKelompok(input.kelompok),
      pola_biaya: clampStr(input.pola_biaya, 60, 'Sekali bayar'), basis_harga: clampStr(input.basis_harga, 80, 'Estimasi internal'),
      sumber: clampStr(input.sumber, 500, 'Ditambahkan manual di dashboard.'), url_sumber: safeHttpUrl(input.url_sumber),
      ppn: normalizePpn(input.ppn), is_hosting: Boolean(input.is_hosting),
      varian_terpilih: clampStr(input.varian_terpilih, 120, ''), sort_order: (current[0]?.sort_order ?? -1) + 1, updated_at: now
    }])
  });
  return getRabState();
}

export async function patchItem(
  rawId: string,
  patch: {
    kode?: unknown;
    status?: unknown;
    kategori?: unknown;
    item?: unknown;
    keterangan?: unknown;
    volume?: unknown;
    satuan?: unknown;
    harga_satuan?: unknown;
    kelompok?: unknown;
    pola_biaya?: unknown;
    basis_harga?: unknown;
    sumber?: unknown;
    url_sumber?: unknown;
    ppn?: unknown;
    varian_terpilih?: unknown;
  }
): Promise<RabState | null> {
  const id = sanitizeItemId(rawId);
  const rows = await tableRequest<ItemRow[]>('rab_items', `select=*&id=eq.${encodeURIComponent(id)}&limit=1`);
  const existing = rows[0];
  if (!existing) return null;
  const nextKode = patch.kode !== undefined ? clampStr(patch.kode, 24, existing.kode) : existing.kode;
  const nextStatus = patch.status !== undefined ? normalizeStatus(patch.status) : existing.status;
  const nextKategori = patch.kategori !== undefined ? normalizeKategori(patch.kategori) : normalizeKategori(existing.kategori);
  const nextItem = patch.item !== undefined ? clampStr(patch.item, 200, existing.item) : existing.item;
  const nextKeterangan = patch.keterangan !== undefined ? clampStr(patch.keterangan, 1000, '') : existing.keterangan;
  const nextVolume = patch.volume !== undefined ? clampNum(patch.volume, 0, 1000000000, existing.volume) : existing.volume;
  const nextSatuan = patch.satuan !== undefined ? clampStr(patch.satuan, 40, existing.satuan) : existing.satuan;
  const nextHarga = patch.harga_satuan !== undefined ? clampNum(patch.harga_satuan, 0, 100000000000, existing.harga_satuan) : existing.harga_satuan;
  const nextKelompok = patch.kelompok !== undefined ? normalizeKelompok(patch.kelompok) : normalizeKelompok(existing.kelompok);
  const nextPola = patch.pola_biaya !== undefined ? clampStr(patch.pola_biaya, 60, existing.pola_biaya) : existing.pola_biaya;
  const nextBasis = patch.basis_harga !== undefined ? clampStr(patch.basis_harga, 80, existing.basis_harga) : existing.basis_harga;
  const nextSumber = patch.sumber !== undefined ? clampStr(patch.sumber, 500, existing.sumber) : existing.sumber;
  const nextUrl = patch.url_sumber !== undefined ? safeHttpUrl(patch.url_sumber) : safeHttpUrl(existing.url_sumber);
  const nextPpn = patch.ppn !== undefined ? normalizePpn(patch.ppn) : existing.ppn;
  const nextVarian = patch.varian_terpilih !== undefined ? (typeof patch.varian_terpilih === 'string' ? patch.varian_terpilih.trim().slice(0, 120) : '') : existing.varian_terpilih;
  const update: Record<string, unknown> = {
    kode: nextKode,
    status: nextStatus,
    kategori: nextKategori,
    item: nextItem,
    keterangan: nextKeterangan,
    volume: nextVolume,
    satuan: nextSatuan,
    harga_satuan: nextHarga,
    kelompok: nextKelompok,
    pola_biaya: nextPola,
    basis_harga: nextBasis,
    sumber: nextSumber,
    url_sumber: nextUrl,
    ppn: nextPpn,
    varian_terpilih: nextVarian,
    updated_at: new Date().toISOString()
  };
  if (patch.varian_terpilih !== undefined && nextVarian) {
    const chosen = getVariantsForItem(existing.kode, DEFAULT_DATA.opsi_hosting).find((v) => v.nama === nextVarian);
    if (chosen?.item_title && patch.item === undefined) update.item = chosen.item_title;
    if (existing.kode === 'A2' && chosen) {
      if (chosen.keterangan && patch.keterangan === undefined) update.keterangan = chosen.keterangan;
      if (chosen.sumber && patch.sumber === undefined) update.sumber = chosen.sumber;
      if (chosen.sumber && patch.url_sumber === undefined) update.url_sumber = safeHttpUrl(chosen.sumber);
    }
  }
  await tableRequest('rab_items', `id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(update)
  });
  if (existing.kode === 'A2' && (patch.varian_terpilih !== undefined || patch.harga_satuan !== undefined)) {
    const settingsPatch = patch.varian_terpilih !== undefined && nextVarian
      ? { hosting_terpilih: nextVarian, hosting_override: null, updated_at: new Date().toISOString() }
      : patch.harga_satuan !== undefined ? { hosting_override: nextHarga, updated_at: new Date().toISOString() } : null;
    if (settingsPatch) await tableRequest('rab_settings', 'id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(settingsPatch) });
  }
  return getRabState();
}

export async function deleteItem(rawId: string): Promise<{ deleted: boolean; state: RabState }> {
  const id = sanitizeItemId(rawId);
  const rows = await tableRequest<ItemRow[]>('rab_items', `select=id&id=eq.${encodeURIComponent(id)}`);
  if (rows.length) await tableRequest('rab_items', `id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  return { deleted: rows.length > 0, state: await getRabState() };
}

export async function resetToBaseline(): Promise<RabState> {
  await writeBaselineData();
  return getRabState();
}

export async function getAuthStatusInfo(): Promise<{ claimed: boolean; envManaged: boolean; supabaseConfigured: boolean }> {
  const envManaged = Boolean(process.env.ADMIN_PASSCODE?.trim());
  if (!isSupabaseConfigured()) {
    return { claimed: envManaged, envManaged, supabaseConfigured: false };
  }
  if (envManaged) return { claimed: true, envManaged: true, supabaseConfigured: true };
  await ensureSeeded();
  const rows = await tableRequest<{ id: number }[]>('app_auth', 'select=id&id=eq.1&limit=1');
  return { claimed: rows.length > 0, envManaged: false, supabaseConfigured: true };
}

export async function claimInitialPasscode(passcode: string): Promise<boolean> {
  if (process.env.ADMIN_PASSCODE?.trim()) return false;
  await ensureSeeded();
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const rows = await tableRequest<{ id: number }[]>('app_auth', 'select=id&id=eq.1&limit=1');
  if (rows.length) return false;
  await tableRequest('app_auth', 'on_conflict=id', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify([{ id: 1, passcode_salt: salt, passcode_hash: hash, created_at: new Date().toISOString() }])
  });
  const check = await tableRequest<{ id: number }[]>('app_auth', 'select=id&id=eq.1&limit=1');
  return check.length > 0;
}

export async function verifyPasscode(passcode: string): Promise<boolean> {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const expected = crypto.createHash('sha256').update(envPass).digest();
    const actual = crypto.createHash('sha256').update(passcode).digest();
    return crypto.timingSafeEqual(expected, actual);
  }
  await ensureSeeded();
  const rows = await tableRequest<{ passcode_salt: string; passcode_hash: string }[]>('app_auth', 'select=passcode_salt,passcode_hash&id=eq.1&limit=1');
  const row = rows[0];
  if (!row) return false;
  const candidate = crypto.scryptSync(passcode, row.passcode_salt, 64);
  const stored = Buffer.from(row.passcode_hash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

export async function getDbInfo(): Promise<{ dbPath: string; itemsCount: number; projectRef: string | null; configured: boolean }> {
  if (!isSupabaseConfigured()) {
    return { dbPath: 'preview-baseline', itemsCount: DEFAULT_DATA.items.length, projectRef: null, configured: false };
  }
  await ensureSeeded();
  const rows = await tableRequest<{ id: string }[]>('rab_items', 'select=id');
  const { url } = requireSupabaseConfig();
  const projectRef = new URL(url).hostname.split('.')[0];
  return { dbPath: 'supabase-postgres', itemsCount: rows.length, projectRef, configured: true };
}

export type { RabItem };
