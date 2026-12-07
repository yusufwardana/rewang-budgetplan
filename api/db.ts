// NOTE (Vercel fix): self-contained copy for the serverless entry point.
// Vercel compiles api/*.ts but does not bundle files outside api/, so the API must not
// import outside api/. Keep in sync with the matching file under src/.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CATEGORIES, DEFAULT_DATA, getVariantsForItem } from './defaultData.js';
import type { CategoryName, ItemKelompok, ItemPpn, ItemStatus, RabItem, RabState } from './types.js';

// Vercel serverless filesystem is read-only except /tmp, and even /tmp
// has proven unreliable for node:sqlite in this deployment
// (SQLITE_CANTOPEN on every cold start). So try candidates in order and
// fall back to an in-memory DB seeded from DEFAULT_DATA — the dashboard
// then always shows the 24 baseline items. Edits live only as long as
// the function instance stays warm (same limitation as /tmp); durable
// storage needs a persistent database, which is out of scope here.
let DB_PATH = ':memory:';

function openDb(): DatabaseSync {
  const candidates: string[] = [];
  const configured = process.env.SQLITE_PATH?.trim();
  if (configured) candidates.push(path.resolve(configured));
  candidates.push('/tmp/rab.db');
  candidates.push(path.resolve(process.cwd(), 'data', 'rab.db'));
  for (const candidate of candidates) {
    try {
      fs.mkdirSync(path.dirname(candidate), { recursive: true });
      DB_PATH = candidate;
      return new DatabaseSync(candidate);
    } catch {
      // try the next candidate
    }
  }
  return new DatabaseSync(':memory:');
}

const db = openDb();
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS rab_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    judul TEXT NOT NULL,
    periode TEXT NOT NULL,
    ppn REAL NOT NULL,
    contingency REAL NOT NULL,
    kurs_usd_idr REAL NOT NULL,
    catatan_kurs TEXT NOT NULL,
    hosting_terpilih TEXT NOT NULL,
    hosting_override REAL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rab_items (
    id TEXT PRIMARY KEY,
    kode TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Aktif', 'Nonaktif')),
    kategori TEXT NOT NULL,
    item TEXT NOT NULL,
    keterangan TEXT NOT NULL,
    volume REAL NOT NULL,
    satuan TEXT NOT NULL,
    harga_satuan REAL NOT NULL,
    kelompok TEXT NOT NULL CHECK (kelompok IN ('Inti', 'Opsional')),
    pola_biaya TEXT NOT NULL,
    basis_harga TEXT NOT NULL,
    sumber TEXT NOT NULL,
    url_sumber TEXT NOT NULL,
    ppn TEXT NOT NULL CHECK (ppn IN ('Ya', 'Tidak')),
    is_hosting INTEGER NOT NULL DEFAULT 0,
    varian_terpilih TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    passcode_salt TEXT NOT NULL,
    passcode_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

function migrateSchema(): void {
  const cols = db.prepare('PRAGMA table_info(rab_items)').all() as Array<{ name?: string }>;
  const hasVariantCol = cols.some((c) => c.name === 'varian_terpilih');
  if (!hasVariantCol) {
    db.exec("ALTER TABLE rab_items ADD COLUMN varian_terpilih TEXT NOT NULL DEFAULT ''");
    const backfill = db.prepare(
      "UPDATE rab_items SET varian_terpilih = ? WHERE id = ? AND varian_terpilih = '' AND ABS(harga_satuan - ?) < 0.001"
    );
    for (const it of DEFAULT_DATA.items) {
      if (it.varian_terpilih) {
        backfill.run(it.varian_terpilih, sanitizeItemId(it.id || it.kode), it.harga_satuan);
      }
    }
  }
}

migrateSchema();

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const raw = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  const safe = raw.length === 0 ? fallback : raw;
  return safe.slice(0, maxLen);
}

function clampNum(value: unknown, min: number, max: number, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function safeHttpUrl(value: unknown): string {
  const s = clampStr(value, 500, '');
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : '';
}

export function sanitizeItemId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `item_${Date.now().toString(36)}`;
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

function runInTransaction(fn: () => void): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    fn();
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

function writeBaselineData(): void {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM rab_items').run();
  db.prepare('DELETE FROM rab_settings').run();

  db.prepare(`
    INSERT INTO rab_settings (
      id, judul, periode, ppn, contingency, kurs_usd_idr,
      catatan_kurs, hosting_terpilih, hosting_override, updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    DEFAULT_DATA.meta.judul,
    DEFAULT_DATA.meta.periode,
    DEFAULT_DATA.pengaturan.ppn,
    DEFAULT_DATA.pengaturan.contingency,
    DEFAULT_DATA.pengaturan.kurs_usd_idr,
    DEFAULT_DATA.pengaturan.catatan_kurs,
    DEFAULT_DATA.hosting_terpilih ?? '',
    DEFAULT_DATA.hosting_override ?? null,
    now
  );

  const insertItem = db.prepare(`
    INSERT INTO rab_items (
      id, kode, status, kategori, item, keterangan, volume, satuan,
      harga_satuan, kelompok, pola_biaya, basis_harga, sumber, url_sumber,
      ppn, is_hosting, varian_terpilih, sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  DEFAULT_DATA.items.forEach((it, idx) => {
    insertItem.run(
      sanitizeItemId(it.id || it.kode),
      it.kode,
      it.status,
      it.kategori,
      it.item,
      it.keterangan,
      it.volume,
      it.satuan,
      it.harga_satuan,
      it.kelompok,
      it.pola_biaya,
      it.basis_harga,
      it.sumber,
      it.url_sumber,
      it.ppn,
      it.is_hosting ? 1 : 0,
      it.varian_terpilih ?? '',
      idx,
      now
    );
  });
}

function ensureSeeded(): void {
  const row = db.prepare('SELECT id FROM rab_settings WHERE id = 1').get();
  if (!row) {
    runInTransaction(() => {
      const check = db.prepare('SELECT id FROM rab_settings WHERE id = 1').get();
      if (!check) {
        writeBaselineData();
      }
    });
  }
}

ensureSeeded();

interface SettingsRow {
  judul: string;
  periode: string;
  ppn: number;
  contingency: number;
  kurs_usd_idr: number;
  catatan_kurs: string;
  hosting_terpilih: string;
  hosting_override: number | null;
}

interface ItemRow {
  id: string;
  kode: string;
  status: string;
  kategori: string;
  item: string;
  keterangan: string;
  volume: number;
  satuan: string;
  harga_satuan: number;
  kelompok: string;
  pola_biaya: string;
  basis_harga: string;
  sumber: string;
  url_sumber: string;
  ppn: string;
  is_hosting: number;
  varian_terpilih: string;
  sort_order: number;
}

export function getRabState(): RabState {
  ensureSeeded();
  const settings = db
    .prepare(
      `SELECT judul, periode, ppn, contingency, kurs_usd_idr, catatan_kurs,
              hosting_terpilih, hosting_override
       FROM rab_settings WHERE id = 1`
    )
    .get() as SettingsRow | undefined;

  const rows = db
    .prepare(
      `SELECT id, kode, status, kategori, item, keterangan, volume, satuan,
              harga_satuan, kelompok, pola_biaya, basis_harga, sumber, url_sumber,
              ppn, is_hosting, varian_terpilih, sort_order
       FROM rab_items ORDER BY sort_order ASC, rowid ASC`
    )
    .all() as unknown as ItemRow[];

  const cloned = structuredClone(DEFAULT_DATA);
  if (settings) {
    cloned.meta.judul = settings.judul;
    cloned.meta.periode = settings.periode;
    cloned.pengaturan.ppn = Number(settings.ppn);
    cloned.pengaturan.contingency = Number(settings.contingency);
    cloned.pengaturan.kurs_usd_idr = Number(settings.kurs_usd_idr);
    cloned.pengaturan.catatan_kurs = settings.catatan_kurs;
    cloned.hosting_terpilih = settings.hosting_terpilih;
    cloned.hosting_override =
      settings.hosting_override === null || settings.hosting_override === undefined
        ? null
        : Number(settings.hosting_override);
  }

  cloned.items = rows.map((r) => {
    const opsiVarian = getVariantsForItem(r.kode, cloned.opsi_hosting);
    let varianTerpilih = r.varian_terpilih ?? '';
    let itemTitle = r.item;
    let itemKeterangan = r.keterangan;
    let itemSumber = r.sumber;
    let itemUrl = safeHttpUrl(r.url_sumber);

    if (r.kode === 'A2') {
      varianTerpilih =
        cloned.hosting_override !== null && cloned.hosting_override !== undefined
          ? ''
          : (cloned.hosting_terpilih || varianTerpilih);
      const matchedHosting = cloned.opsi_hosting.find((h) => h.nama === cloned.hosting_terpilih);
      if (matchedHosting) {
        itemTitle =
          cloned.hosting_override !== null && cloned.hosting_override !== undefined
            ? `${matchedHosting.nama} (Custom)`
            : matchedHosting.nama;
        itemKeterangan = `${matchedHosting.jenis} — ${matchedHosting.spesifikasi}. ${matchedHosting.catatan}`;
        itemSumber = matchedHosting.sumber;
        itemUrl = safeHttpUrl(matchedHosting.sumber);
      }
    } else if (varianTerpilih) {
      const matchedVar = opsiVarian.find((v) => v.nama === varianTerpilih);
      if (matchedVar?.item_title) {
        itemTitle = matchedVar.item_title;
      }
    }

    return {
      id: r.id,
      kode: r.kode,
      status: normalizeStatus(r.status),
      kategori: normalizeKategori(r.kategori),
      item: itemTitle,
      keterangan: itemKeterangan,
      volume: Number(r.volume),
      satuan: r.satuan,
      harga_satuan: Number(r.harga_satuan),
      kelompok: normalizeKelompok(r.kelompok),
      pola_biaya: r.pola_biaya,
      basis_harga: r.basis_harga,
      sumber: itemSumber,
      url_sumber: itemUrl,
      ppn: normalizePpn(r.ppn),
      is_hosting: Boolean(r.is_hosting),
      varian_terpilih: varianTerpilih,
      opsi_varian: opsiVarian
    };
  });

  return cloned;
}

export function updateSettings(input: {
  ppn?: unknown;
  contingency?: unknown;
  kurs_usd_idr?: unknown;
}): RabState {
  const current = getRabState();
  const nextPpn =
    input.ppn !== undefined ? clampNum(input.ppn, 0, 1, current.pengaturan.ppn) : current.pengaturan.ppn;
  const nextCont =
    input.contingency !== undefined
      ? clampNum(input.contingency, 0, 1, current.pengaturan.contingency)
      : current.pengaturan.contingency;
  const nextKurs =
    input.kurs_usd_idr !== undefined
      ? clampNum(input.kurs_usd_idr, 0, 1000000, current.pengaturan.kurs_usd_idr)
      : current.pengaturan.kurs_usd_idr;

  db.prepare(
    `UPDATE rab_settings
     SET ppn = ?, contingency = ?, kurs_usd_idr = ?, updated_at = ?
     WHERE id = 1`
  ).run(nextPpn, nextCont, nextKurs, new Date().toISOString());

  return getRabState();
}

export function updateHosting(input: {
  hosting_terpilih?: unknown;
  hosting_override?: unknown;
  a2_harga_satuan?: unknown;
}): RabState {
  const current = getRabState();
  const nextHosting =
    input.hosting_terpilih !== undefined
      ? clampStr(input.hosting_terpilih, 120, '')
      : (current.hosting_terpilih ?? '');
  const nextOverride =
    input.hosting_override === null
      ? null
      : input.hosting_override !== undefined
        ? clampNum(input.hosting_override, 0, 10000000000, 0)
        : (current.hosting_override ?? null);

  const now = new Date().toISOString();
  runInTransaction(() => {
    db.prepare(
      `UPDATE rab_settings
       SET hosting_terpilih = ?, hosting_override = ?, updated_at = ?
       WHERE id = 1`
    ).run(nextHosting, nextOverride, now);

    const nextA2Variant = nextOverride !== null ? '' : nextHosting;
    const matchedHosting = current.opsi_hosting.find((h) => h.nama === nextHosting);

    if (input.a2_harga_satuan !== undefined) {
      const nextPrice = clampNum(input.a2_harga_satuan, 0, 100000000000, 0);
      if (matchedHosting) {
        const nextA2Title =
          nextOverride !== null ? `${matchedHosting.nama} (Custom)` : matchedHosting.nama;
        const nextA2Ket = `${matchedHosting.jenis} — ${matchedHosting.spesifikasi}. ${matchedHosting.catatan}`;
        const nextA2Sumber = matchedHosting.sumber;
        const nextA2Url = safeHttpUrl(matchedHosting.sumber);
        db.prepare(
          `UPDATE rab_items
           SET item = ?, keterangan = ?, sumber = ?, url_sumber = ?, harga_satuan = ?, varian_terpilih = ?, updated_at = ?
           WHERE kode = 'A2'`
        ).run(nextA2Title, nextA2Ket, nextA2Sumber, nextA2Url, nextPrice, nextA2Variant, now);
      } else {
        db.prepare(
          `UPDATE rab_items SET harga_satuan = ?, varian_terpilih = ?, updated_at = ? WHERE kode = 'A2'`
        ).run(nextPrice, nextA2Variant, now);
      }
    } else if (matchedHosting) {
      const nextA2Title =
        nextOverride !== null ? `${matchedHosting.nama} (Custom)` : matchedHosting.nama;
      const nextA2Ket = `${matchedHosting.jenis} — ${matchedHosting.spesifikasi}. ${matchedHosting.catatan}`;
      const nextA2Sumber = matchedHosting.sumber;
      const nextA2Url = safeHttpUrl(matchedHosting.sumber);
      db.prepare(
        `UPDATE rab_items
         SET item = ?, keterangan = ?, sumber = ?, url_sumber = ?, varian_terpilih = ?, updated_at = ?
         WHERE kode = 'A2'`
      ).run(nextA2Title, nextA2Ket, nextA2Sumber, nextA2Url, nextA2Variant, now);
    } else {
      db.prepare(
        `UPDATE rab_items SET varian_terpilih = ?, updated_at = ? WHERE kode = 'A2'`
      ).run(nextA2Variant, now);
    }
  });

  return getRabState();
}

export function createItem(input: Record<string, unknown>): RabState {
  const kode = clampStr(input.kode, 24, '');
  const item = clampStr(input.item, 200, '');
  if (!kode || !item) {
    throw new Error('Kode dan nama item wajib diisi.');
  }

  const id = sanitizeItemId(`${kode}_${Date.now().toString(36)}`);
  const maxOrderRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM rab_items')
    .get() as { max_order: number } | undefined;
  const sortOrder = (maxOrderRow?.max_order ?? -1) + 1;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO rab_items (
      id, kode, status, kategori, item, keterangan, volume, satuan,
      harga_satuan, kelompok, pola_biaya, basis_harga, sumber, url_sumber,
      ppn, is_hosting, varian_terpilih, sort_order, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(
    id,
    kode,
    normalizeStatus(input.status),
    normalizeKategori(input.kategori),
    item,
    clampStr(input.keterangan, 1000, 'Item tambahan (input manual).'),
    clampNum(input.volume, 0, 1000000000, 1),
    clampStr(input.satuan, 40, 'paket'),
    clampNum(input.harga_satuan, 0, 100000000000, 0),
    normalizeKelompok(input.kelompok),
    clampStr(input.pola_biaya, 60, 'Sekali bayar'),
    clampStr(input.basis_harga, 80, 'Estimasi internal'),
    clampStr(input.sumber, 500, 'Ditambahkan manual di dashboard.'),
    safeHttpUrl(input.url_sumber),
    normalizePpn(input.ppn),
    clampStr(input.varian_terpilih, 120, ''),
    sortOrder,
    now
  );

  return getRabState();
}

export function patchItem(
  rawId: string,
  patch: {
    status?: unknown;
    volume?: unknown;
    harga_satuan?: unknown;
    ppn?: unknown;
    varian_terpilih?: unknown;
  }
): RabState | null {
  const id = sanitizeItemId(rawId);
  const existing = db
    .prepare(
      'SELECT id, kode, item, keterangan, sumber, url_sumber, status, volume, harga_satuan, ppn, varian_terpilih FROM rab_items WHERE id = ?'
    )
    .get(id) as
    | {
        id: string;
        kode: string;
        item: string;
        keterangan: string;
        sumber: string;
        url_sumber: string;
        status: string;
        volume: number;
        harga_satuan: number;
        ppn: string;
        varian_terpilih: string;
      }
    | undefined;

  if (!existing) return null;

  const nextStatus = patch.status !== undefined ? normalizeStatus(patch.status) : existing.status;
  const nextVolume =
    patch.volume !== undefined ? clampNum(patch.volume, 0, 1000000000, existing.volume) : existing.volume;
  const nextHarga =
    patch.harga_satuan !== undefined
      ? clampNum(patch.harga_satuan, 0, 100000000000, existing.harga_satuan)
      : existing.harga_satuan;
  const nextPpn = patch.ppn !== undefined ? normalizePpn(patch.ppn) : existing.ppn;
  const nextVarian =
    patch.varian_terpilih !== undefined
      ? typeof patch.varian_terpilih === 'string'
        ? patch.varian_terpilih.trim().slice(0, 120)
        : ''
      : existing.varian_terpilih;

  let nextItemTitle = existing.item;
  let nextKet = existing.keterangan;
  let nextSumber = existing.sumber;
  let nextUrl = existing.url_sumber;

  if (patch.varian_terpilih !== undefined && nextVarian) {
    const variants = getVariantsForItem(existing.kode, DEFAULT_DATA.opsi_hosting);
    const chosen = variants.find((v) => v.nama === nextVarian);
    if (chosen) {
      if (chosen.item_title) nextItemTitle = chosen.item_title;
      if (existing.kode === 'A2') {
        if (chosen.keterangan) nextKet = chosen.keterangan;
        if (chosen.sumber) {
          nextSumber = chosen.sumber;
          nextUrl = safeHttpUrl(chosen.sumber);
        }
      }
    }
  }

  const now = new Date().toISOString();
  runInTransaction(() => {
    db.prepare(
      `UPDATE rab_items
       SET item = ?, keterangan = ?, sumber = ?, url_sumber = ?, status = ?, volume = ?, harga_satuan = ?, ppn = ?, varian_terpilih = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextItemTitle,
      nextKet,
      nextSumber,
      nextUrl,
      nextStatus,
      nextVolume,
      nextHarga,
      nextPpn,
      nextVarian,
      now,
      id
    );

    if (existing.kode === 'A2' && (patch.varian_terpilih !== undefined || patch.harga_satuan !== undefined)) {
      if (nextVarian) {
        db.prepare(
          `UPDATE rab_settings SET hosting_terpilih = ?, hosting_override = NULL, updated_at = ? WHERE id = 1`
        ).run(nextVarian, now);
      } else if (patch.harga_satuan !== undefined) {
        db.prepare(
          `UPDATE rab_settings SET hosting_override = ?, updated_at = ? WHERE id = 1`
        ).run(nextHarga, now);
      }
    }
  });

  return getRabState();
}

export function deleteItem(rawId: string): { deleted: boolean; state: RabState } {
  const id = sanitizeItemId(rawId);
  const result = db.prepare('DELETE FROM rab_items WHERE id = ?').run(id);
  return { deleted: result.changes > 0, state: getRabState() };
}

export function resetToBaseline(): RabState {
  runInTransaction(() => {
    writeBaselineData();
  });
  return getRabState();
}

export function getAuthStatusInfo(): { claimed: boolean; envManaged: boolean } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return { claimed: true, envManaged: true };
  }
  const row = db.prepare('SELECT id FROM app_auth WHERE id = 1').get();
  return { claimed: Boolean(row), envManaged: false };
}

export function claimInitialPasscode(passcode: string): boolean {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    return false;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  const now = new Date().toISOString();

  let inserted = false;
  runInTransaction(() => {
    const existing = db.prepare('SELECT id FROM app_auth WHERE id = 1').get();
    if (!existing) {
      db.prepare(
        'INSERT INTO app_auth (id, passcode_salt, passcode_hash, created_at) VALUES (1, ?, ?, ?)'
      ).run(salt, hash, now);
      inserted = true;
    }
  });
  return inserted;
}

export function verifyPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    const expectedDigest = crypto.createHash('sha256').update(envPass).digest();
    const actualDigest = crypto.createHash('sha256').update(passcode).digest();
    return crypto.timingSafeEqual(expectedDigest, actualDigest);
  }

  const row = db
    .prepare('SELECT passcode_salt, passcode_hash FROM app_auth WHERE id = 1')
    .get() as { passcode_salt: string; passcode_hash: string } | undefined;
  if (!row) return false;

  const candidate = crypto.scryptSync(passcode, row.passcode_salt, 64);
  const stored = Buffer.from(row.passcode_hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

export function getDbInfo(): { dbPath: string; itemsCount: number } {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM rab_items').get() as { cnt: number };
  return { dbPath: DB_PATH, itemsCount: Number(row?.cnt ?? 0) };
}

export type { RabItem };
