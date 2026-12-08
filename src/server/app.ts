import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response, type RequestHandler } from 'express';
import {
  claimInitialPasscode, createItem, deleteItem, getAuthStatusInfo, getDbInfo, getRabState,
  patchItem, resetToBaseline, SupabaseConfigError, updateHosting, updateSettings, verifyPasscode
} from './db.js';

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function asyncRoute(handler: (req: Request, res: Response) => Promise<unknown>): RequestHandler {
  return (req, res, next) => { void handler(req, res).catch(next); };
}
function signToken(): string {
  const payload = Buffer.from(JSON.stringify({
    sub: 'admin', exp: Date.now() + TOKEN_TTL_MS, nonce: crypto.randomBytes(8).toString('hex')
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifyBearerToken(authHeader: string | undefined): boolean {
  if (!authHeader?.startsWith('Bearer ')) return false;
  const parts = authHeader.slice(7).trim().split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    return payload.sub === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch { return false; }
}
function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!verifyBearerToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Sesi edit tidak valid atau belum dibuka. Masukkan passcode terlebih dahulu.' });
    return;
  }
  next();
}

export const apiApp = express();
apiApp.use(express.json({ limit: '256kb' }));

apiApp.get('/api/health', asyncRoute(async (_req, res) => {
  const info = await getDbInfo();
  if (!info.configured) {
    res.json({
      ok: true,
      storage: 'preview-baseline',
      projectRef: null,
      itemsCount: info.itemsCount,
      ephemeralWarning: true,
      supabaseConfigured: false,
      message: 'Supabase belum dikonfigurasi. Isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.'
    });
    return;
  }
  res.json({
    ok: true,
    storage: 'supabase-postgres',
    projectRef: info.projectRef,
    itemsCount: info.itemsCount,
    ephemeralWarning: false,
    supabaseConfigured: true
  });
}));

apiApp.get('/api/auth/status', asyncRoute(async (req, res) => {
  res.json({ ...(await getAuthStatusInfo()), authenticated: verifyBearerToken(req.headers.authorization) });
}));

apiApp.post('/api/auth/claim', asyncRoute(async (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 4 || passcode.length > 128) {
    res.status(400).json({ error: 'Passcode minimal 4 karakter dan maksimal 128 karakter.' });
    return;
  }
  const claimed = await claimInitialPasscode(passcode);
  if (!claimed) {
    res.status(409).json({ error: 'Passcode admin sudah pernah diatur.' });
    return;
  }
  res.status(201).json({ token: signToken(), claimed: true });
}));

apiApp.post('/api/auth/login', asyncRoute(async (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !(await verifyPasscode(passcode))) {
    res.status(401).json({ error: 'Passcode salah.' });
    return;
  }
  res.json({ token: signToken(), authenticated: true });
}));

apiApp.get('/api/rab', asyncRoute(async (_req, res) => res.json(await getRabState())));

apiApp.patch('/api/rab/settings', requireAuth, asyncRoute(async (req, res) => {
  res.json(await updateSettings({
    ppn: req.body?.ppn, contingency: req.body?.contingency, kurs_usd_idr: req.body?.kurs_usd_idr
  }));
}));

apiApp.patch('/api/rab/hosting', requireAuth, asyncRoute(async (req, res) => {
  res.json(await updateHosting({
    hosting_terpilih: req.body?.hosting_terpilih,
    hosting_override: req.body?.hosting_override,
    a2_harga_satuan: req.body?.a2_harga_satuan
  }));
}));

apiApp.post('/api/rab/items', requireAuth, asyncRoute(async (req, res) => {
  try {
    res.status(201).json(await createItem(req.body ?? {}));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Gagal menambahkan item.' });
  }
}));

apiApp.patch('/api/rab/items/:id', requireAuth, asyncRoute(async (req, res) => {
  const state = await patchItem(String(req.params.id ?? ''), {
    kode: req.body?.kode,
    status: req.body?.status,
    kategori: req.body?.kategori,
    item: req.body?.item,
    keterangan: req.body?.keterangan,
    volume: req.body?.volume,
    satuan: req.body?.satuan,
    harga_satuan: req.body?.harga_satuan,
    kelompok: req.body?.kelompok,
    pola_biaya: req.body?.pola_biaya,
    basis_harga: req.body?.basis_harga,
    sumber: req.body?.sumber,
    url_sumber: req.body?.url_sumber,
    ppn: req.body?.ppn,
    varian_terpilih: req.body?.varian_terpilih
  });
  if (!state) { res.status(404).json({ error: 'Item tidak ditemukan.' }); return; }
  res.json(state);
}));

apiApp.delete('/api/rab/items/:id', requireAuth, asyncRoute(async (req, res) => {
  const result = await deleteItem(String(req.params.id ?? ''));
  if (!result.deleted) { res.status(404).json({ error: 'Item tidak ditemukan.' }); return; }
  res.json(result.state);
}));

apiApp.post('/api/rab/reset', requireAuth, asyncRoute(async (_req, res) => {
  res.json(await resetToBaseline());
}));

apiApp.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  void next;
  if (err instanceof SupabaseConfigError) {
    res.status(503).json({ error: err.message });
    return;
  }
  console.error('API Error:', err);
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});
