const baseUrl = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:4173';
const passcode = process.env.SMOKE_ADMIN_PASSCODE || 'phase2-ci-passcode';

async function request(path, options = {}) {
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
  if (!response.ok) {
    throw new Error(`${options.method || 'GET'} ${path} -> ${response.status}: ${payload.error || 'request failed'}`);
  }
  return payload;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const health = await request('/api/health');
assert(health.ok === true, 'Health endpoint did not return ok=true');
assert(health.storage === 'supabase-postgres', 'Storage backend is not Supabase PostgreSQL');
assert(typeof health.projectRef === 'string' && health.projectRef.length > 0, 'Health endpoint did not identify the Supabase project');
assert(health.itemsCount === 24, `Expected 24 baseline items, got ${health.itemsCount}`);

const status = await request('/api/auth/status');
assert(status.claimed === true && status.envManaged === true, 'CI passcode environment was not detected');


const baseline = await request('/api/rab');
assert(baseline.items.length === 24, 'Expected 24 baseline RAB items');
const originalPpn = baseline.pengaturan.ppn;
const originalContingency = baseline.pengaturan.contingency;
const originalRate = baseline.pengaturan.kurs_usd_idr;

const activeAmount = (item) => item.status === 'Aktif' ? item.volume * item.harga_satuan : 0;
const coreItems = baseline.items.filter((item) => item.kelompok === 'Inti');
const optionalItems = baseline.items.filter((item) => item.kelompok === 'Opsional');
const coreSubtotal = coreItems.reduce((sum, item) => sum + activeAmount(item), 0);
const coreVat = coreItems.reduce((sum, item) => sum + (item.status === 'Aktif' && item.ppn === 'Ya' ? Math.round(activeAmount(item) * originalPpn) : 0), 0);
const optionalTotal = optionalItems.reduce((sum, item) => sum + activeAmount(item), 0);
const contingency = Math.round((coreSubtotal + coreVat) * originalContingency);
assert(coreSubtotal === 78832780, `Core subtotal changed: ${coreSubtotal}`);
assert(coreVat === 1089, `Core VAT changed: ${coreVat}`);
assert(contingency === 7883387, `Contingency changed: ${contingency}`);
assert(coreSubtotal + coreVat + contingency === 86717256, 'Core RAB total changed');
assert(optionalTotal === 0, 'Baseline optional total should remain zero');

const unauthenticated = await fetch(new URL('/api/rab/settings', baseUrl), {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ ppn: 0.2 })
});
assert(unauthenticated.status === 401, 'Protected settings endpoint accepted an unauthenticated request');

if (process.env.SMOKE_ALLOW_MUTATIONS !== 'true') {
  console.log('PASS: read-only health, Supabase storage, baseline, totals, and auth-guard smoke tests.');
  console.log('Mutation tests skipped. Set SMOKE_ALLOW_MUTATIONS=true only for an isolated non-production Supabase project.');
  process.exit(0);
}

const expectedRef = process.env.SMOKE_EXPECTED_SUPABASE_REF;
const productionRef = 'qadbbykfyvkdctjwxyxi';
assert(expectedRef, 'SMOKE_EXPECTED_SUPABASE_REF is required before mutation tests.');
assert(health.projectRef && health.projectRef === expectedRef, 'Connected Supabase project does not match SMOKE_EXPECTED_SUPABASE_REF.');
assert(health.projectRef !== productionRef, 'Mutation tests are blocked against the RewangOS production Supabase project.');

const login = await request('/api/auth/login', {
  method: 'POST',
  body: { passcode }
});
assert(typeof login.token === 'string' && login.token.length > 20, 'Login did not return a bearer token');
const token = login.token;

const changedSettings = await request('/api/rab/settings', {
  method: 'PATCH',
  token,
  body: { ppn: 0.11, contingency: 0.12, kurs_usd_idr: 19000 }
});
assert(changedSettings.pengaturan.ppn === 0.11, 'PPN setting was not persisted');
assert(changedSettings.pengaturan.contingency === 0.12, 'Contingency setting was not persisted');
assert(changedSettings.pengaturan.kurs_usd_idr === 19000, 'Exchange-rate setting was not persisted');

const hosting = await request('/api/rab/hosting', {
  method: 'PATCH',
  token,
  body: { hosting_terpilih: 'Vercel Pro', hosting_override: null, a2_harga_satuan: 368000 }
});
const a2 = hosting.items.find((item) => item.kode === 'A2');
assert(a2 && a2.harga_satuan === 368000, 'Hosting update did not update item A2');

const created = await request('/api/rab/items', {
  method: 'POST',
  token,
  body: {
    kode: 'QA_PHASE2',
    status: 'Aktif',
    kategori: 'Pengembangan',
    item: 'Phase 2 API regression fixture',
    keterangan: 'Temporary CI fixture',
    volume: 2,
    satuan: 'paket',
    harga_satuan: 125000,
    kelompok: 'Opsional',
    pola_biaya: 'Sekali bayar',
    basis_harga: 'Estimasi internal',
    sumber: 'CI smoke test',
    url_sumber: '',
    ppn: 'Tidak',
    is_hosting: false
  }
});
const fixture = created.items.find((item) => item.kode === 'QA_PHASE2');
assert(fixture, 'Create item endpoint did not create the fixture');
assert(created.items.length === 25, 'Create item endpoint did not increase item count');

const patched = await request(`/api/rab/items/${encodeURIComponent(fixture.id)}`, {
  method: 'PATCH',
  token,
  body: { volume: 3, harga_satuan: 150000, status: 'Nonaktif' }
});
const updatedFixture = patched.items.find((item) => item.id === fixture.id);
assert(updatedFixture?.volume === 3, 'Patch item endpoint did not update volume');
assert(updatedFixture?.harga_satuan === 150000, 'Patch item endpoint did not update unit price');
assert(updatedFixture?.status === 'Nonaktif', 'Patch item endpoint did not update status');

const deleted = await request(`/api/rab/items/${encodeURIComponent(fixture.id)}`, {
  method: 'DELETE',
  token
});
assert(deleted.items.length === 24, 'Delete item endpoint did not restore the 24-item count');

const reset = await request('/api/rab/reset', { method: 'POST', token });
assert(reset.items.length === 24, 'Reset endpoint did not restore baseline items');
assert(reset.pengaturan.ppn === originalPpn, 'Reset did not restore original PPN');
assert(reset.pengaturan.contingency === originalContingency, 'Reset did not restore original contingency');
assert(reset.pengaturan.kurs_usd_idr === originalRate, 'Reset did not restore original exchange rate');

console.log('PASS: health, Supabase seed, auth, settings, hosting, create, patch, delete, and reset API smoke tests.');
