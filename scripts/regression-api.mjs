import { createServer } from 'node:http';

const tables = {
  rab_settings: [],
  rab_items: [],
  app_auth: []
};

function matches(row, params) {
  for (const [key, expression] of params.entries()) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(key)) continue;
    if (expression === 'not.is.null') {
      if (row[key] == null) return false;
      continue;
    }
    if (expression.startsWith('eq.')) {
      if (String(row[key]) !== expression.slice(3)) return false;
    }
  }
  return true;
}

function sortRows(rows, order) {
  if (!order) return rows;
  const clauses = order.split(',');
  return rows.sort((a, b) => {
    for (const clause of clauses) {
      const [field, direction] = clause.split('.');
      const left = a[field];
      const right = b[field];
      if (left === right) continue;
      const result = left > right ? 1 : -1;
      return direction === 'desc' ? -result : result;
    }
    return 0;
  });
}

const mockSupabase = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const table = url.pathname.split('/').filter(Boolean).at(-1);
  const rows = tables[table];
  if (!rows) {
    res.writeHead(404).end(JSON.stringify({ message: 'Unknown table' }));
    return;
  }

  const params = url.searchParams;
  const prefer = req.headers.prefer ?? '';
  let body = '';
  for await (const chunk of req) body += chunk;
  const input = body ? JSON.parse(body) : null;

  if (req.method === 'GET') {
    let selected = rows.filter((row) => matches(row, params));
    selected = sortRows(selected, params.get('order'));
    const limit = Number(params.get('limit'));
    if (Number.isFinite(limit) && limit > 0) selected = selected.slice(0, limit);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(selected));
    return;
  }

  if (req.method === 'POST') {
    const incoming = Array.isArray(input) ? input : [input];
    const conflictField = params.get('on_conflict') || 'id';
    for (const item of incoming) {
      const existingIndex = rows.findIndex((row) => String(row[conflictField]) === String(item[conflictField]));
      if (existingIndex >= 0) {
        if (prefer.includes('resolution=merge-duplicates')) rows[existingIndex] = { ...rows[existingIndex], ...item };
        continue;
      }
      rows.push(item);
    }
    res.writeHead(201, prefer.includes('return=minimal') ? {} : { 'content-type': 'application/json' });
    res.end(prefer.includes('return=minimal') ? '' : JSON.stringify(incoming));
    return;
  }

  if (req.method === 'PATCH') {
    const selected = rows.filter((row) => matches(row, params));
    for (const row of selected) Object.assign(row, input);
    res.writeHead(204).end();
    return;
  }

  if (req.method === 'DELETE') {
    const remaining = rows.filter((row) => !matches(row, params));
    tables[table] = remaining;
    res.writeHead(204).end();
    return;
  }

  res.writeHead(405).end();
});

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(baseUrl, path, options = {}) {
  const response = await fetch(new URL(path, baseUrl), {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...options.headers
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

const mockPort = await listen(mockSupabase);
process.env.SUPABASE_URL = `http://127.0.0.1:${mockPort}`;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'local-regression-service-role-key';
process.env.ADMIN_PASSCODE = 'rewangos-regression-passcode';
process.env.SESSION_SECRET = 'local-regression-session-secret';

let apiServer;
try {
  const { apiApp } = await import('../src/server/app.ts');
  const apiPort = await listen(apiApp.listen(0, '127.0.0.1'));
  apiServer = apiApp.listen ? null : null;
  const baseUrl = `http://127.0.0.1:${apiPort}`;

  const health = await request(baseUrl, '/api/health');
  assert(health.response.status === 200, 'Health endpoint did not return HTTP 200');
  assert(health.payload.storage === 'supabase-postgres', 'Runtime storage is not Supabase PostgreSQL');
  assert(health.payload.itemsCount === 24, 'Supabase seed should contain 24 baseline items');
  assert(health.payload.projectRef === '127', 'Health endpoint should report the configured Supabase project ref');

  const authStatus = await request(baseUrl, '/api/auth/status');
  assert(authStatus.response.status === 200, 'Auth status endpoint did not return HTTP 200');
  assert(authStatus.payload.claimed && authStatus.payload.envManaged, 'Environment-managed passcode was not detected');

  const baseline = await request(baseUrl, '/api/rab');
  assert(baseline.response.status === 200 && baseline.payload.items.length === 24, 'RAB baseline did not load');
  const activeAmount = (item) => item.status === 'Aktif' ? item.volume * item.harga_satuan : 0;
  const core = baseline.payload.items.filter((item) => item.kelompok === 'Inti');
  const optional = baseline.payload.items.filter((item) => item.kelompok === 'Opsional');
  const subtotal = core.reduce((sum, item) => sum + activeAmount(item), 0);
  const vat = core.reduce((sum, item) => sum + (item.status === 'Aktif' && item.ppn === 'Ya' ? Math.round(activeAmount(item) * baseline.payload.pengaturan.ppn) : 0), 0);
  const contingency = Math.round((subtotal + vat) * baseline.payload.pengaturan.contingency);
  assert(subtotal === 78832780, `Unexpected core subtotal: ${subtotal}`);
  assert(vat === 1089, `Unexpected core VAT: ${vat}`);
  assert(contingency === 7883387, `Unexpected contingency: ${contingency}`);
  assert(subtotal + vat + contingency === 86717256, 'Core RAB total does not match the approved baseline');
  assert(optional.reduce((sum, item) => sum + activeAmount(item), 0) === 0, 'Optional baseline total should be zero');

  const unauthorized = await request(baseUrl, '/api/rab/settings', {
    method: 'PATCH',
    body: { ppn: 0.2 }
  });
  assert(unauthorized.response.status === 401, 'Unauthenticated settings mutation was accepted');

  const login = await request(baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { passcode: process.env.ADMIN_PASSCODE }
  });
  assert(login.response.status === 200 && typeof login.payload.token === 'string', 'Admin login did not return a bearer token');
  const token = login.payload.token;

  const settings = await request(baseUrl, '/api/rab/settings', {
    method: 'PATCH', token,
    body: { ppn: 0.11, contingency: 0.12, kurs_usd_idr: 19000 }
  });
  assert(settings.payload.pengaturan.ppn === 0.11, 'PPN setting was not persisted');
  assert(settings.payload.pengaturan.contingency === 0.12, 'Contingency setting was not persisted');
  assert(settings.payload.pengaturan.kurs_usd_idr === 19000, 'Exchange rate was not persisted');

  const hosting = await request(baseUrl, '/api/rab/hosting', {
    method: 'PATCH', token,
    body: { hosting_terpilih: 'Vercel Pro', hosting_override: null, a2_harga_satuan: 368000 }
  });
  const a2 = hosting.payload.items.find((item) => item.kode === 'A2');
  assert(a2?.harga_satuan === 368000, 'Hosting update did not persist to item A2');

  const created = await request(baseUrl, '/api/rab/items', {
    method: 'POST', token,
    body: {
      kode: 'QA_REGRESSION', status: 'Aktif', kategori: 'Pengembangan',
      item: 'Regression fixture', keterangan: 'Temporary in-memory test item',
      volume: 2, satuan: 'paket', harga_satuan: 125000, kelompok: 'Opsional',
      pola_biaya: 'Sekali bayar', basis_harga: 'Estimasi internal',
      sumber: 'Local regression test', url_sumber: '', ppn: 'Tidak', is_hosting: false
    }
  });
  const fixture = created.payload.items.find((item) => item.kode === 'QA_REGRESSION');
  assert(created.response.status === 201 && fixture, 'Create item endpoint failed');
  assert(created.payload.items.length === 25, 'Create item did not increment the item count');

  const patched = await request(baseUrl, `/api/rab/items/${encodeURIComponent(fixture.id)}`, {
    method: 'PATCH', token,
    body: { volume: 3, harga_satuan: 150000, status: 'Nonaktif' }
  });
  const updated = patched.payload.items.find((item) => item.id === fixture.id);
  assert(updated?.volume === 3 && updated?.harga_satuan === 150000 && updated?.status === 'Nonaktif', 'Patch item endpoint failed');

  const deleted = await request(baseUrl, `/api/rab/items/${encodeURIComponent(fixture.id)}`, { method: 'DELETE', token });
  assert(deleted.response.status === 200 && deleted.payload.items.length === 24, 'Delete item endpoint failed');

  const reset = await request(baseUrl, '/api/rab/reset', { method: 'POST', token });
  assert(reset.response.status === 200 && reset.payload.items.length === 24, 'Reset did not restore the baseline item count');
  assert(reset.payload.pengaturan.ppn === baseline.payload.pengaturan.ppn, 'Reset did not restore PPN');
  assert(reset.payload.pengaturan.contingency === baseline.payload.pengaturan.contingency, 'Reset did not restore contingency');
  assert(reset.payload.pengaturan.kurs_usd_idr === baseline.payload.pengaturan.kurs_usd_idr, 'Reset did not restore exchange rate');

  console.log('PASS: isolated Supabase REST regression (health, seed, auth, totals, settings, hosting, create, patch, delete, reset).');
} finally {
  if (apiServer) await close(apiServer);
  await close(mockSupabase);
}
