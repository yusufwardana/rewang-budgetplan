// NOTE (Vercel fix): self-contained copy for the serverless entry point.
// Vercel compiles api/*.ts but does not bundle files outside api/, so the API must not
// import outside api/. Keep in sync with the matching file under src/.
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  claimInitialPasscode,
  createItem,
  deleteItem,
  getAuthStatusInfo,
  getDbInfo,
  getRabState,
  patchItem,
  resetToBaseline,
  updateHosting,
  updateSettings,
  verifyPasscode
} from './db.js';

const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function signToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex')
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyBearerToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    return parsed.sub === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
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

apiApp.get('/api/health', (_req, res) => {
  const info = getDbInfo();
  res.json({
    ok: true,
    storage: 'sqlite',
    itemsCount: info.itemsCount,
    ephemeralWarning: Boolean(process.env.VERCEL)
  });
});

apiApp.get('/api/auth/status', (req, res) => {
  const status = getAuthStatusInfo();
  res.json({
    ...status,
    authenticated: verifyBearerToken(req.headers.authorization)
  });
});

apiApp.post('/api/auth/claim', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 4 || passcode.length > 128) {
    res.status(400).json({ error: 'Passcode minimal 4 karakter dan maksimal 128 karakter.' });
    return;
  }
  const claimed = claimInitialPasscode(passcode);
  if (!claimed) {
    res.status(409).json({ error: 'Passcode admin sudah pernah diatur.' });
    return;
  }
  res.status(201).json({ token: signToken(), claimed: true });
});

apiApp.post('/api/auth/login', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || !verifyPasscode(passcode)) {
    res.status(401).json({ error: 'Passcode salah.' });
    return;
  }
  res.json({ token: signToken(), authenticated: true });
});

apiApp.get('/api/rab', (_req, res) => {
  res.json(getRabState());
});

apiApp.patch('/api/rab/settings', requireAuth, (req, res) => {
  const state = updateSettings({
    ppn: req.body?.ppn,
    contingency: req.body?.contingency,
    kurs_usd_idr: req.body?.kurs_usd_idr
  });
  res.json(state);
});

apiApp.patch('/api/rab/hosting', requireAuth, (req, res) => {
  const state = updateHosting({
    hosting_terpilih: req.body?.hosting_terpilih,
    hosting_override: req.body?.hosting_override,
    a2_harga_satuan: req.body?.a2_harga_satuan
  });
  res.json(state);
});

apiApp.post('/api/rab/items', requireAuth, (req, res) => {
  try {
    const state = createItem(req.body ?? {});
    res.status(201).json(state);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Gagal menambahkan item.'
    });
  }
});

apiApp.patch('/api/rab/items/:id', requireAuth, (req, res) => {
  const id = String(req.params.id ?? '');
  const state = patchItem(id, {
    status: req.body?.status,
    volume: req.body?.volume,
    harga_satuan: req.body?.harga_satuan,
    ppn: req.body?.ppn,
    varian_terpilih: req.body?.varian_terpilih
  });
  if (!state) {
    res.status(404).json({ error: 'Item tidak ditemukan.' });
    return;
  }
  res.json(state);
});

apiApp.delete('/api/rab/items/:id', requireAuth, (req, res) => {
  const id = String(req.params.id ?? '');
  const result = deleteItem(id);
  if (!result.deleted) {
    res.status(404).json({ error: 'Item tidak ditemukan.' });
    return;
  }
  res.json(result.state);
});

apiApp.post('/api/rab/reset', requireAuth, (_req, res) => {
  res.json(resetToBaseline());
});

apiApp.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err) {
    console.error('API Error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
    return;
  }
  next();
});
