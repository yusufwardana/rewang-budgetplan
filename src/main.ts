import { CATEGORIES, DEFAULT_DATA, getVariantsForItem } from './defaultData';
import type { CategoryName, ItemKelompok, ItemPpn, ItemStatus, RabItem, RabState } from './types';

interface AuthStatus {
  claimed: boolean;
  envManaged: boolean;
  authenticated: boolean;
  supabaseConfigured?: boolean;
}

function hydrateVariants(rab: RabState): RabState {
  rab.items = rab.items.map((item) => ({
    ...item,
    opsi_varian: item.opsi_varian?.length ? item.opsi_varian : getVariantsForItem(item.kode, rab.opsi_hosting)
  }));
  return rab;
}

const fmtRp = (n: number): string =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Math.round(n));

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c)
  );

const safeHref = (url: string): string => (/^https?:\/\//i.test(url) ? url : '');

const TOKEN_STORAGE_KEY = 'rewang_rab_token';

function readStoredToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

let state: RabState = hydrateVariants(structuredClone(DEFAULT_DATA));
let persistedState: RabState = hydrateVariants(structuredClone(DEFAULT_DATA));
let authToken: string | null = readStoredToken();
let authStatus: AuthStatus = { claimed: false, envManaged: false, authenticated: false, supabaseConfigured: true };
let isSaving = false;
let isLocalSim = false;
let isDirty = false;
let isFlushingMutations = false;
const pendingMutations: Array<{ url: string; options: RequestInit }> = [];
let pendingDeleteItemId: string | null = null;
let pendingEditItemId: string | null = null;
let pendingConfirmReset = false;
let resetConfirmTimer: number | null = null;
let pendingConfirmSimReset = false;
let simResetConfirmTimer: number | null = null;

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

function showSavedMessage(text: string, isError = false): void {
  const m = el<HTMLDivElement>('saved-msg');
  m.textContent = text;
  m.style.color = isError ? 'var(--danger)' : 'var(--green)';
  if (text && !isError) {
    window.setTimeout(() => {
      if (m.textContent === text) m.textContent = '';
    }, 3500);
  }
}

function setAuthError(msg: string): void {
  el('auth-error').textContent = msg;
}

function updateAuthUI(): void {
  const badge = el<HTMLSpanElement>('cloud-status-badge');
  const desc = el<HTMLDivElement>('auth-user-info');
  const form = el<HTMLFormElement>('auth-form');
  const passInput = el<HTMLInputElement>('auth-passcode');
  const btnSubmit = el<HTMLButtonElement>('btn-auth-submit');
  const btnLock = el<HTMLButtonElement>('btn-logout');
  const simBanner = el<HTMLDivElement>('sim-banner');
  const saveButton = el<HTMLButtonElement>('btn-save');

  const supabaseReady = authStatus.supabaseConfigured !== false;
  const unlocked = Boolean(supabaseReady && authToken && authStatus.authenticated);
  simBanner.hidden = !isDirty && !isLocalSim;
  saveButton.disabled = !unlocked || !isDirty || isSaving;
  saveButton.textContent = isSaving ? 'Menyimpan…' : 'Simpan Perubahan';

  if (!supabaseReady) {
    badge.className = 'status pending';
    badge.textContent = isLocalSim || isDirty ? 'Simulasi lokal' : 'Preview lokal';
    desc.textContent =
      'Supabase belum dikonfigurasi (isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY untuk simpan permanen). Simulasi lokal dan ekspor CSV/JSON aktif.';
    form.style.display = 'none';
    btnLock.style.display = 'none';
    return;
  }

  if (unlocked) {
    badge.className = isSaving ? 'status syncing' : 'status';
    badge.textContent = isSaving ? 'Menyimpan draf…' : 'Terhubung ke Supabase';
    desc.textContent = 'Mode edit aktif — perubahan tersimpan setelah tombol Simpan Perubahan ditekan.';
    form.style.display = 'none';
    btnLock.style.display = 'inline-flex';
  } else {
    badge.className = 'status pending';
    badge.textContent = isLocalSim ? 'Simulasi lokal (belum disimpan)' : 'Mode baca (Supabase)';
    form.style.display = 'flex';
    btnLock.style.display = 'none';
    if (!authStatus.claimed) {
      desc.textContent = 'Buat passcode pertama kali (min. 4 karakter) untuk membuka penyimpanan ke Supabase.';
      passInput.placeholder = 'Buat passcode baru…';
      btnSubmit.textContent = 'Atur Passcode';
    } else {
      desc.textContent = 'Masukkan passcode untuk menyimpan perubahan ke database Supabase.';
      passInput.placeholder = 'Passcode…';
      btnSubmit.textContent = 'Buka Edit';
    }
  }
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  if (!isFlushingMutations && url.startsWith('/api/rab/') && method !== 'GET') {
    const payload = options.body ? JSON.parse(String(options.body)) as Record<string, unknown> : {};
    pendingMutations.push({ url, options: { ...options } });
    if (url === '/api/rab/settings') Object.assign(state.pengaturan, payload);
    else if (url === '/api/rab/hosting') {
      state.hosting_terpilih = String(payload.hosting_terpilih ?? state.hosting_terpilih ?? '');
      state.hosting_override = payload.hosting_override === null ? null : Number(payload.hosting_override ?? state.hosting_override ?? 0);
      const a2 = state.items.find(x => x.kode === 'A2');
      const provider = state.opsi_hosting.find(x => x.nama === state.hosting_terpilih);
      if (a2 && provider) {
        a2.item = state.hosting_override !== null ? `${provider.nama} (Custom)` : provider.nama;
        a2.varian_terpilih = state.hosting_override !== null ? '' : provider.nama;
        a2.keterangan = `${provider.jenis} — ${provider.spesifikasi}. ${provider.catatan}`;
        a2.sumber = provider.sumber;
        a2.url_sumber = safeHref(provider.sumber);
      }
      if (a2 && payload.a2_harga_satuan !== undefined) a2.harga_satuan = Number(payload.a2_harga_satuan);
    } else if (url === '/api/rab/reset') state = structuredClone(DEFAULT_DATA);
    else if (url === '/api/rab/items' && method === 'POST') {
      state.items.push({ ...(payload as unknown as Omit<RabItem, 'id'>), id: `local-${crypto.randomUUID()}` });
    } else {
      const match = url.match(/^\/api\/rab\/items\/([^/?]+)/);
      if (match) {
        const id = decodeURIComponent(match[1]);
        if (method === 'DELETE') state.items = state.items.filter(item => item.id !== id);
        else if (method === 'PATCH') {
          const item = state.items.find(x => x.id === id);
          if (item) {
            Object.assign(item, payload);
            if (typeof payload.varian_terpilih === 'string' && payload.varian_terpilih) {
              const variant = item.opsi_varian?.find(option => option.nama === payload.varian_terpilih);
              if (variant?.item_title && payload.item === undefined) item.item = variant.item_title;
              if (variant?.keterangan && payload.keterangan === undefined) item.keterangan = variant.keterangan;
              if (variant?.sumber && payload.sumber === undefined) { item.sumber = variant.sumber; item.url_sumber = safeHref(variant.sumber); }
            }
          }
        }
      }
    }
    return structuredClone(state) as T;
  }
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401) {
      authToken = null;
      writeStoredToken(null);
      authStatus.authenticated = false;
      updateAuthUI();
    }
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

function requireUnlocked(): boolean {
  if (authToken && authStatus.authenticated) return true;
  setAuthError('Buka mode edit dengan passcode untuk menyimpan perubahan.');
  showSavedMessage('Mode baca — masukkan passcode di panel aksi untuk menyimpan ke Supabase.', true);
  el<HTMLInputElement>('auth-passcode').focus();
  return false;
}

function isUnlocked(): boolean {
  return Boolean(authStatus.supabaseConfigured !== false && authToken && authStatus.authenticated);
}

function enterLocalSim(): void {
  isLocalSim = true;
  isDirty = true;
  render();
  initControls();
  updateAuthUI();
  showSavedMessage(
    authStatus.supabaseConfigured === false
      ? 'Simulasi lokal aktif — perubahan hanya berlaku di sesi browser saat ini.'
      : 'Simulasi lokal — masukkan passcode di panel aksi untuk simpan ke Supabase.',
    authStatus.supabaseConfigured !== false
  );
}

async function runMutation(fn: () => Promise<RabState>): Promise<void> {
  isSaving = true;
  isLocalSim = false;
  updateAuthUI();
  try {
    state = await fn();
    isDirty = true; isLocalSim = true;
    render();
    initControls();
    showSavedMessage('Draf berubah. Tekan Simpan Perubahan untuk menyimpan ke database.');
  } catch (err) {
    showSavedMessage(err instanceof Error ? err.message : 'Gagal memperbarui draf lokal.', true);
  } finally {
    isSaving = false;
    updateAuthUI();
  }
}

function enqueueDraftDiff(): void {
  const before = persistedState;
  const after = state;
  if (JSON.stringify(before.pengaturan) !== JSON.stringify(after.pengaturan)) pendingMutations.push({ url: '/api/rab/settings', options: { method: 'PATCH', body: JSON.stringify({ ppn: after.pengaturan.ppn, contingency: after.pengaturan.contingency, kurs_usd_idr: after.pengaturan.kurs_usd_idr }) } });
  if (before.hosting_terpilih !== after.hosting_terpilih || before.hosting_override !== after.hosting_override) {
    const a2 = after.items.find(x => x.kode === 'A2');
    pendingMutations.push({ url: '/api/rab/hosting', options: { method: 'PATCH', body: JSON.stringify({ hosting_terpilih: after.hosting_terpilih ?? '', hosting_override: after.hosting_override ?? null, a2_harga_satuan: a2?.harga_satuan }) } });
  }
  const afterIds = new Set(after.items.map(x => x.id));
  for (const old of before.items) if (!afterIds.has(old.id)) pendingMutations.push({ url: `/api/rab/items/${encodeURIComponent(old.id)}`, options: { method: 'DELETE' } });
  for (const item of after.items) {
    if (item.id.startsWith('local-')) { const payload: Record<string, unknown> = { ...item }; delete payload.id; delete payload.opsi_varian; pendingMutations.push({ url: '/api/rab/items', options: { method: 'POST', body: JSON.stringify(payload) } }); continue; }
    const old = before.items.find(x => x.id === item.id); if (!old) continue;
    const patch: Record<string, unknown> = {};
    for (const key of ['kode','status','kategori','item','keterangan','volume','satuan','harga_satuan','kelompok','pola_biaya','basis_harga','sumber','url_sumber','ppn','varian_terpilih'] as const) if (old[key] !== item[key]) patch[key] = item[key];
    if (Object.keys(patch).length) pendingMutations.push({ url: `/api/rab/items/${encodeURIComponent(item.id)}`, options: { method: 'PATCH', body: JSON.stringify(patch) } });
  }
}

async function saveDraft(): Promise<void> {
  if (!requireUnlocked() || !isDirty || isSaving) return;
  isSaving = true; updateAuthUI();
  try {
    isFlushingMutations = true;
    pendingMutations.length = 0;
    enqueueDraftDiff();
    while (pendingMutations.length) {
      const next = pendingMutations[0];
      await apiRequest<RabState>(next.url, next.options);
      pendingMutations.shift();
    }
    const fresh = await apiRequest<RabState>('/api/rab');
    state = fresh; persistedState = structuredClone(fresh); isDirty = false; isLocalSim = false;
    initControls(); render();
    showSavedMessage('Tersimpan ke Supabase PostgreSQL.');
  } catch (err) {
    try {
      const latest = await apiRequest<RabState>('/api/rab');
      persistedState = structuredClone(latest);
      for (const draftItem of state.items) {
        if (!draftItem.id.startsWith('local-')) continue;
        const created = latest.items.find(item => item.kode === draftItem.kode && item.item === draftItem.item && item.volume === draftItem.volume && item.harga_satuan === draftItem.harga_satuan);
        if (created) draftItem.id = created.id;
      }
      pendingMutations.length = 0;
    } catch { /* keep the current baseline if the server is temporarily unreachable */ }
    showSavedMessage(err instanceof Error ? `Gagal menyimpan: ${err.message}. Draf tetap tersedia, periksa koneksi lalu tekan Simpan lagi.` : 'Gagal menyimpan. Draf tetap tersedia, periksa koneksi lalu tekan Simpan lagi.', true);
  } finally {
    isFlushingMutations = false; isSaving = false; updateAuthUI();
  }
}

el<HTMLButtonElement>('btn-save').addEventListener('click', () => { void saveDraft(); });
window.addEventListener('beforeunload', (event) => {
  if (isDirty || pendingMutations.length) { event.preventDefault(); event.returnValue = ''; }
});

async function reloadFromDb(): Promise<void> {
  try {
    const [rab, status] = await Promise.all([
      apiRequest<RabState>('/api/rab'),
      apiRequest<AuthStatus>('/api/auth/status')
    ]);
    persistedState = structuredClone(rab);
    if (!isDirty) state = rab;
    authStatus = status;
    if (!status.authenticated) {
      authToken = null;
      writeStoredToken(null);
    }
    if (!isDirty) isLocalSim = false;
    initControls();
    render();
    updateAuthUI();
  } catch (err) {
    console.error(err);
    initControls();
    render();
    updateAuthUI();
    showSavedMessage('Gagal memuat data dari server. Menampilkan data baseline lokal.', true);
  } finally {
    document.querySelector('main')?.removeAttribute('data-loading');
  }
}

function rowAmt(it: RabItem): number {
  return it.status === 'Aktif' ? it.volume * it.harga_satuan : 0;
}

function calc() {
  let sub = 0;
  let ppn = 0;
  let opt = 0;
  let optPpn = 0;
  let aktif = 0;
  let non = 0;
  const cat: Record<string, number> = {};

  for (const it of state.items) {
    const amt = rowAmt(it);
    if (it.status === 'Aktif') aktif++;
    else non++;
    if (it.kelompok === 'Inti') {
      sub += amt;
      if (it.ppn === 'Ya') ppn += Math.round(amt * state.pengaturan.ppn);
    } else {
      opt += amt;
      if (it.ppn === 'Ya') optPpn += Math.round(amt * state.pengaturan.ppn);
    }
    cat[it.kategori] = (cat[it.kategori] || 0) + amt;
  }

  const cont = Math.round((sub + ppn) * state.pengaturan.contingency);
  const total = sub + ppn + cont;
  return { sub, ppn, cont, total, opt, optPpn, grand: total + opt + optPpn, aktif, non, cat };
}

function renderCategoryTable(c: ReturnType<typeof calc>): void {
  const categoryTotal = c.sub + c.opt;
  let totalActiveItems = 0;
  let totalAllItems = 0;
  let totalPpn = 0;

  const rowsHtml = CATEGORIES.map((k, idx) => {
    const itemsInCat = state.items.filter((it) => it.kategori === k);
    let activeCount = 0;
    let inactiveCount = 0;
    let intiAmt = 0;
    let optAmt = 0;
    let catPpn = 0;

    for (const it of itemsInCat) {
      const amt = rowAmt(it);
      if (it.status === 'Aktif') {
        activeCount++;
        if (it.kelompok === 'Inti') intiAmt += amt;
        else optAmt += amt;
        if (it.ppn === 'Ya') catPpn += Math.round(amt * state.pengaturan.ppn);
      } else {
        inactiveCount++;
      }
    }

    const subtotal = intiAmt + optAmt;
    const pct = categoryTotal ? (100 * subtotal) / categoryTotal : 0;
    totalActiveItems += activeCount;
    totalAllItems += itemsInCat.length;
    totalPpn += catPpn;

    return `<tr>
      <td><span class="pill ${activeCount > 0 ? 'active' : ''}">${activeCount > 0 ? 'Aktif' : 'Nonaktif'}</span></td>
      <td><span class="row-code">K${idx + 1}</span><div class="row-sub">${activeCount > 0 ? 'Aktif' : 'Nonaktif'}</div></td>
      <td><div style="font-weight:700">${esc(k)}</div><div class="row-sub">${activeCount} aktif · ${inactiveCount} nonaktif</div></td>
      <td class="num">${activeCount} / ${itemsInCat.length}</td>
      <td class="num">${fmtRp(intiAmt)}</td>
      <td class="num">${fmtRp(optAmt)}</td>
      <td class="num">${fmtRp(catPpn)}</td>
      <td class="num"><strong>${fmtRp(subtotal)}</strong></td>
      <td class="num"><div class="cat-share-cell"><div class="chart-bar"><div class="chart-fill" style="width:${Math.min(100, pct)}%"></div></div><span>${pct.toFixed(1)}%</span></div></td>
    </tr>`;
  }).join('');

  el('cat-count-badge').textContent = `${CATEGORIES.length} kategori`;
  el('cat-tbody').innerHTML = rowsHtml;
  el('cat-foot-items').textContent = `${totalActiveItems} / ${totalAllItems}`;
  el('cat-foot-inti').textContent = fmtRp(c.sub);
  el('cat-foot-opt').textContent = fmtRp(c.opt);
  el('cat-foot-ppn').textContent = fmtRp(totalPpn);
  el('cat-foot-total').textContent = fmtRp(categoryTotal);
  el('cat-foot-pct').textContent = categoryTotal > 0 ? '100.0%' : '0.0%';
  el('cat-summary-note').textContent = `Contingency (${(state.pengaturan.contingency * 100).toFixed(0)}% × (inti + PPN inti)): ${fmtRp(c.cont)} · Total RAB Inti: ${fmtRp(c.total)} · Total Inti + Opsional: ${fmtRp(c.grand)}.`;

  const activeItems = state.items
    .filter((it) => it.status === 'Aktif')
    .sort((a, b) => CATEGORIES.indexOf(a.kategori) - CATEGORIES.indexOf(b.kategori));

  el('cat-active-count-badge').textContent = `${activeItems.length} item aktif`;
  el('cat-active-tbody').innerHTML = activeItems
    .map((it) => {
      const amt = rowAmt(it);
      const itemPpn = it.ppn === 'Ya' ? Math.round(amt * state.pengaturan.ppn) : 0;
      const matchedVariant = it.opsi_varian?.find((v) => v.nama === it.varian_terpilih);
      const variantLabel =
        matchedVariant && !matchedVariant.item_title
          ? ` <span class="variant-tag">${esc(matchedVariant.nama)}</span>`
          : '';
      return `<tr>
        <td><span class="row-code">${esc(it.kode)}</span><div class="row-sub">${esc(it.kelompok)}</div></td>
        <td><div style="font-weight:700">${esc(it.item)}${variantLabel}</div><div class="row-sub">${esc(it.pola_biaya)} · ${esc(it.basis_harga)}</div></td>
        <td>${esc(it.kategori)}</td>
        <td class="num">${it.volume}</td>
        <td>${esc(it.satuan)}</td>
        <td class="num">${fmtRp(it.harga_satuan)}</td>
        <td class="num">${it.ppn === 'Ya' ? fmtRp(itemPpn) : '—'}</td>
        <td class="num"><span class="amount-chip">${fmtRp(amt)}</span></td>
      </tr>`;
    })
    .join('');
  el('cat-active-foot-ppn').textContent = fmtRp(totalPpn);
  el('cat-active-foot-total').textContent = fmtRp(categoryTotal);
  el('cat-active-empty').textContent =
    activeItems.length > 0
      ? `Menampilkan ${activeItems.length} item berstatus Aktif dari total ${state.items.length} item.`
      : 'Belum ada item yang berstatus Aktif.';
}

const DONUT_COLORS = ['#0e947c', '#e5532d', '#8c44e8', '#3b82f6', '#d97706'] as const;

function renderOverviewDonut(c: ReturnType<typeof calc>): void {
  const totalActive = c.sub + c.opt;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const segments = CATEGORIES.map((k, idx) => {
    const val = c.cat[k] || 0;
    const pct = totalActive > 0 ? val / totalActive : 0;
    const dashLen = pct * circumference;
    const color = DONUT_COLORS[idx % DONUT_COLORS.length];
    const circle =
      dashLen > 0
        ? `<circle cx="90" cy="90" r="${radius}" fill="none" stroke="${color}" stroke-width="24" stroke-dasharray="${dashLen.toFixed(2)} ${(circumference - dashLen).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt" />`
        : '';
    offset += dashLen;
    return { k, val, pct: pct * 100, color, circle };
  });

  const track = `<circle cx="90" cy="90" r="${radius}" fill="none" stroke="#dbe7e9" stroke-width="24" />`;
  el('overview-donut').innerHTML = track + segments.map((s) => s.circle).join('');
  el('donut-total').textContent = fmtRp(totalActive);
  el('donut-legend').innerHTML = segments
    .map(
      (s) =>
        `<div class="legend-stat"><span class="legend-bar" style="background:${s.color}"></span><span class="legend-val">${fmtRp(s.val)}</span><span class="legend-lbl">${esc(s.k)} · ${s.pct.toFixed(1)}%</span></div>`
    )
    .join('');
}

function render(): void {
  const c = calc();
  el('c-subtotal').textContent = fmtRp(c.sub);
  el('c-count').textContent = `${c.aktif} aktif · ${c.non} nonaktif`;
  el('c-ppn').textContent = fmtRp(c.ppn);
  el('c-cont').textContent = fmtRp(c.cont);
  el('c-cont-note').textContent = `${(state.pengaturan.contingency * 100).toFixed(0)}% × (sub + PPN)`;
  el('c-total').textContent = fmtRp(c.total);
  el('c-opt').textContent = fmtRp(c.opt);
  el('c-grand').textContent = fmtRp(c.grand);
  el('t-active-badge').textContent = `${c.aktif} item aktif`;

  renderOverviewDonut(c);
  renderCategoryTable(c);
  renderTable();
}

function renderTable(): void {
  const q = (el<HTMLInputElement>('f-search').value || '').toLowerCase();
  const fc = el<HTMLSelectElement>('f-cat').value;
  const fk = el<HTMLSelectElement>('f-kel').value;
  const tb = el('tbody');
  let shown = 0;
  let shownAmt = 0;
  let html = '';

  state.items.forEach((it, i) => {
    if (fc && it.kategori !== fc) return;
    if (fk && it.kelompok !== fk) return;
    if (q && !`${it.kode} ${it.item} ${it.keterangan} ${it.sumber}`.toLowerCase().includes(q)) return;

    shown++;
    const amt = rowAmt(it);
    shownAmt += amt;
    const href = safeHref(it.url_sumber);

    const variants = it.opsi_varian ?? [];
    const matchedVariant = variants.find((v) => v.nama === it.varian_terpilih);
    let variantBlock = '';
    if (variants.length > 0) {
      const prices = variants.map((v) => v.harga_satuan);
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const optionsHtml =
        (!matchedVariant
          ? `<option value="__custom__" selected>Custom / Manual — ${fmtRp(it.harga_satuan)}</option>`
          : '') +
        variants
          .map(
            (v) =>
              `<option value="${esc(v.nama)}"${matchedVariant?.nama === v.nama ? ' selected' : ''}>${esc(v.nama)} — ${fmtRp(v.harga_satuan)}</option>`
          )
          .join('');
      variantBlock = `<select class="variant-sel" data-act="varian" data-i="${i}" aria-label="Pilih varian harga untuk ${esc(it.kode)}">${optionsHtml}</select><div class="variant-meta">Rentang riset: ${fmtRp(minP)} – ${fmtRp(maxP)}</div>`;
    }

    const variantDetail = matchedVariant?.keterangan
      ? `<br><strong>Varian (${esc(matchedVariant.nama)}):</strong> ${esc(matchedVariant.keterangan)}`
      : '';

    const variantTag =
      variants.length > 0
        ? matchedVariant
          ? !matchedVariant.item_title
            ? ` <span class="variant-tag">${esc(matchedVariant.nama)}</span>`
            : ''
          : ` <span class="variant-tag custom">Custom</span>`
        : '';

    html += `<tr>
      <td><div class="row-status-actions"><button type="button" class="btn btn-sm" data-act="toggle" data-i="${i}"><span class="pill ${it.status === 'Aktif' ? 'active' : ''}">${it.status === 'Aktif' ? 'Aktif' : 'Nonaktif'}</span></button><button type="button" class="btn btn-sm" data-act="edit" data-i="${i}">Edit</button></div><span class="print-only pill ${it.status === 'Aktif' ? 'active' : ''}">${it.status === 'Aktif' ? 'Aktif' : 'Nonaktif'}</span></td>
      <td><span class="row-code">${esc(it.kode)}</span><div class="row-sub">${esc(it.kelompok)}</div></td>
      <td><div style="font-weight:700">${esc(it.item)}${variantTag}</div>${variantBlock}<details><summary>Detail</summary>${esc(it.keterangan)}${variantDetail}<br>Pola: ${esc(it.pola_biaya)} · Basis: ${esc(it.basis_harga)}<br>${esc(it.sumber)}${href ? `<br><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Sumber harga</a>` : ''}</details></td>
      <td>${esc(it.kategori)}</td>
      <td class="num"><input class="vol" type="number" min="0" step="any" value="${it.volume}" data-act="vol" data-i="${i}"><span class="print-only">${it.volume}</span></td>
      <td>${esc(it.satuan)}</td>
      <td class="num"><input type="number" min="0" step="any" value="${it.harga_satuan}" data-act="harga" data-i="${i}"><span class="print-only">${fmtRp(it.harga_satuan)}</span></td>
      <td class="num"><span class="amount-chip">${fmtRp(amt)}</span></td>
      <td><button type="button" class="btn btn-sm" data-act="ppn" data-i="${i}">${esc(it.ppn)}</button><span class="print-only">${esc(it.ppn)}</span></td>
      <td><button type="button" class="btn btn-sm btn-danger" data-act="del" data-i="${i}">Hapus</button></td></tr>`;
  });

  tb.innerHTML = html;
  el('t-foot').textContent = fmtRp(shownAmt);
  const emptyEl = el('t-empty');
  if (shown > 0) {
    emptyEl.textContent = `Menampilkan ${shown} dari ${state.items.length} item.`;
  } else {
    emptyEl.innerHTML =
      '<span>Tidak ada item yang cocok dengan filter saat ini.</span> <button type="button" class="btn btn-sm" id="btn-clear-filters" style="margin-left:8px">Reset Filter</button>';
    document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
      el<HTMLInputElement>('f-search').value = '';
      el<HTMLSelectElement>('f-cat').value = '';
      el<HTMLSelectElement>('f-kel').value = '';
      render();
    });
  }
}

function updateHostingInfo(): void {
  const idx = Number(el<HTMLSelectElement>('hosting').value);
  const h = state.opsi_hosting[idx];
  if (!h) return;
  const href = safeHref(h.sumber);
  el('hosting-info').innerHTML = `<strong>${esc(h.nama)}</strong> (${esc(h.jenis)}) — ${esc(h.spesifikasi)}<br>${fmtRp(h.harga_per_bulan)}/bln${h.harga_usd ? ` (US$${h.harga_usd})` : ''} · ${esc(h.pola_biaya)}<br>${esc(h.catatan)} ${href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Sumber resmi</a>` : ''}`;
}

function initControls(): void {
  const hs = el<HTMLSelectElement>('hosting');
  hs.innerHTML = state.opsi_hosting
    .map((h, i) => `<option value="${i}">${esc(h.nama)} — ${fmtRp(h.harga_per_bulan)}/bln</option>`)
    .join('');

  const a2 = state.items.find((x) => x.kode === 'A2');
  let idx = state.opsi_hosting.findIndex((h) => h.nama === state.hosting_terpilih);
  if (idx < 0 && a2 && !state.hosting_override) {
    idx = state.opsi_hosting.findIndex((h) => h.harga_per_bulan === a2.harga_satuan);
  }
  hs.value = String(idx >= 0 ? idx : 3);

  const ov = el<HTMLInputElement>('hosting-override');
  ov.value =
    state.hosting_override !== null && state.hosting_override !== undefined
      ? String(state.hosting_override)
      : '';

  updateHostingInfo();

  el<HTMLInputElement>('set-ppn').value = String(Number((state.pengaturan.ppn * 100).toFixed(2)));
  el<HTMLInputElement>('set-cont').value = String(
    Number((state.pengaturan.contingency * 100).toFixed(2))
  );
  el<HTMLInputElement>('set-kurs').value = String(state.pengaturan.kurs_usd_idr);

  const fc = el<HTMLSelectElement>('f-cat');
  const nc = el<HTMLSelectElement>('n-cat');
  const ec = el<HTMLSelectElement>('e-cat');
  const prevFc = fc.value;
  const catOptionsHtml = CATEGORIES.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('');
  fc.innerHTML = '<option value="">Semua kategori</option>' + catOptionsHtml;
  fc.value = prevFc;
  nc.innerHTML = catOptionsHtml;
  ec.innerHTML = catOptionsHtml;

  el('notes').innerHTML = state.catatan.map((n) => `<li>${esc(n)}</li>`).join('');

  const seen = new Set<string>();
  const src: string[] = [];
  for (const it of state.items) {
    const href = safeHref(it.url_sumber);
    if (href && !seen.has(href)) {
      seen.add(href);
      src.push(
        `<li><strong>${esc(it.kode)} ${esc(it.item)}</strong> — <a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(href)}</a></li>`
      );
    }
  }
  for (const h of state.opsi_hosting) {
    const href = safeHref(h.sumber);
    if (href && !seen.has(href)) {
      seen.add(href);
      src.push(
        `<li><strong>Hosting: ${esc(h.nama)}</strong> — <a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(href)}</a></li>`
      );
    }
  }
  el('sources').innerHTML = src.join('');
}

el<HTMLFormElement>('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  setAuthError('');
  const input = el<HTMLInputElement>('auth-passcode');
  const passcode = input.value.trim();
  if (!passcode) {
    setAuthError('Masukkan passcode.');
    return;
  }

  try {
    const endpoint = authStatus.claimed ? '/api/auth/login' : '/api/auth/claim';
    const res = await apiRequest<{ token: string }>(endpoint, {
      method: 'POST',
      body: JSON.stringify({ passcode })
    });
    authToken = res.token;
    writeStoredToken(res.token);
    authStatus.claimed = true;
    authStatus.authenticated = true;
    input.value = '';
    isLocalSim = false;
    updateAuthUI();
    await reloadFromDb();
    showSavedMessage('Mode edit aktif.');
  } catch (err) {
    setAuthError(err instanceof Error ? err.message : 'Gagal membuka mode edit.');
  }
});

el<HTMLButtonElement>('btn-logout').addEventListener('click', () => {
  authToken = null;
  writeStoredToken(null);
  authStatus.authenticated = false;
  setAuthError('');
  updateAuthUI();
  showSavedMessage('Mode edit dikunci.');
});

el<HTMLButtonElement>('btn-sim-reset').addEventListener('click', () => {
  const btn = el<HTMLButtonElement>('btn-sim-reset');
  if (isDirty && !pendingConfirmSimReset) {
    pendingConfirmSimReset = true;
    btn.textContent = 'Konfirmasi Muat Ulang?';
    if (simResetConfirmTimer !== null) window.clearTimeout(simResetConfirmTimer);
    simResetConfirmTimer = window.setTimeout(() => {
      pendingConfirmSimReset = false;
      btn.textContent = 'Muat Ulang dari Server';
    }, 3500);
    return;
  }
  pendingConfirmSimReset = false;
  if (simResetConfirmTimer !== null) window.clearTimeout(simResetConfirmTimer);
  btn.textContent = 'Muat Ulang dari Server';
  pendingMutations.length = 0;
  isDirty = false;
  isLocalSim = false;
  void reloadFromDb();
});

el<HTMLSelectElement>('hosting').addEventListener('change', (e) => {
  const select = e.target as HTMLSelectElement;
  const h = state.opsi_hosting[Number(select.value)];
  if (!h) return;

  const a2Harga =
    state.hosting_override === null || state.hosting_override === undefined
      ? h.harga_per_bulan
      : undefined;

  if (!isUnlocked()) {
    state.hosting_terpilih = h.nama;
    const a2 = state.items.find((x) => x.kode === 'A2');
    if (a2) {
      a2.item =
        state.hosting_override !== null && state.hosting_override !== undefined
          ? `${h.nama} (Custom)`
          : h.nama;
      a2.varian_terpilih =
        state.hosting_override !== null && state.hosting_override !== undefined ? '' : h.nama;
      a2.keterangan = `${h.jenis} — ${h.spesifikasi}. ${h.catatan}`;
      a2.sumber = h.sumber;
      a2.url_sumber = safeHref(h.sumber);
      if (a2Harga !== undefined) a2.harga_satuan = a2Harga;
    }
    enterLocalSim();
    return;
  }

  void runMutation(() =>
    apiRequest<RabState>('/api/rab/hosting', {
      method: 'PATCH',
      body: JSON.stringify({
        hosting_terpilih: h.nama,
        hosting_override: state.hosting_override ?? null,
        a2_harga_satuan: a2Harga
      })
    })
  );
});

el<HTMLInputElement>('hosting-override').addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const v = input.value === '' ? null : Math.max(0, parseFloat(input.value) || 0);
  const selectedHosting = state.opsi_hosting[Number(el<HTMLSelectElement>('hosting').value)];
  const nextA2 = v !== null ? v : selectedHosting?.harga_per_bulan;

  if (!isUnlocked()) {
    state.hosting_override = v;
    const a2 = state.items.find((x) => x.kode === 'A2');
    if (a2 && selectedHosting) {
      a2.item = v !== null ? `${selectedHosting.nama} (Custom)` : selectedHosting.nama;
      a2.varian_terpilih = v !== null ? '' : selectedHosting.nama;
      if (nextA2 !== undefined) a2.harga_satuan = nextA2;
    }
    enterLocalSim();
    return;
  }

  void runMutation(() =>
    apiRequest<RabState>('/api/rab/hosting', {
      method: 'PATCH',
      body: JSON.stringify({
        hosting_terpilih: state.hosting_terpilih ?? selectedHosting?.nama ?? '',
        hosting_override: v,
        a2_harga_satuan: nextA2
      })
    })
  );
});

(['set-ppn', 'set-cont', 'set-kurs'] as const).forEach((id) => {
  el<HTMLInputElement>(id).addEventListener('change', (e) => {
    const v = Math.max(0, parseFloat((e.target as HTMLInputElement).value) || 0);
    const payload: Record<string, number> = {};
    if (id === 'set-ppn') payload.ppn = Math.min(1, v / 100);
    if (id === 'set-cont') payload.contingency = Math.min(1, v / 100);
    if (id === 'set-kurs') payload.kurs_usd_idr = Math.min(1000000, v);

    if (!isUnlocked()) {
      if (payload.ppn !== undefined) state.pengaturan.ppn = payload.ppn;
      if (payload.contingency !== undefined) state.pengaturan.contingency = payload.contingency;
      if (payload.kurs_usd_idr !== undefined) state.pengaturan.kurs_usd_idr = payload.kurs_usd_idr;
      enterLocalSim();
      return;
    }

    void runMutation(() =>
      apiRequest<RabState>('/api/rab/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      })
    );
  });
});

(['f-search', 'f-cat', 'f-kel'] as const).forEach((id) => {
  el(id).addEventListener('input', render);
});

el('tbody').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null;
  if (!b) return;
  const i = Number(b.dataset.i);
  const it = state.items[i];
  if (!it) return;

  const act = b.dataset.act;
  if (act === 'toggle') {
    const nextStatus = it.status === 'Aktif' ? 'Nonaktif' : 'Aktif';
    if (!isUnlocked()) {
      it.status = nextStatus;
      enterLocalSim();
      return;
    }
    void runMutation(() =>
      apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(it.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      })
    );
  } else if (act === 'ppn') {
    const nextPpn = it.ppn === 'Ya' ? 'Tidak' : 'Ya';
    if (!isUnlocked()) {
      it.ppn = nextPpn;
      enterLocalSim();
      return;
    }
    void runMutation(() =>
      apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(it.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ ppn: nextPpn })
      })
    );
  } else if (act === 'edit') {
    openEditModal(it);
  } else if (act === 'del') {
    if (authStatus.supabaseConfigured !== false && !requireUnlocked()) return;
    openDeleteModal(it);
  }
});

function openDeleteModal(it: RabItem): void {
  pendingDeleteItemId = it.id;
  el('del-modal-desc').textContent =
    authStatus.supabaseConfigured === false
      ? `Anda yakin ingin menghapus item [${it.kode}] "${it.item}" (${fmtRp(it.volume * it.harga_satuan)}) dari simulasi lokal?`
      : `Anda yakin ingin menghapus item [${it.kode}] "${it.item}" (${fmtRp(it.volume * it.harga_satuan)})? Tindakan ini akan langsung menghapus data dari database Supabase PostgreSQL.`;
  const modal = el<HTMLDivElement>('del-modal');
  modal.hidden = false;
  el<HTMLButtonElement>('btn-del-cancel').focus();
}

function closeDeleteModal(): void {
  pendingDeleteItemId = null;
  el<HTMLDivElement>('del-modal').hidden = true;
}

el<HTMLButtonElement>('btn-del-cancel').addEventListener('click', closeDeleteModal);

el<HTMLDivElement>('del-modal').addEventListener('click', (e) => {
  if (e.target === el('del-modal')) {
    closeDeleteModal();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!el<HTMLDivElement>('del-modal').hidden) closeDeleteModal();
    if (!el<HTMLDivElement>('edit-modal').hidden) closeEditModal();
  }
});

el<HTMLButtonElement>('btn-del-confirm').addEventListener('click', () => {
  const id = pendingDeleteItemId;
  closeDeleteModal();
  if (!id) return;
  if (!isUnlocked()) {
    if (authStatus.supabaseConfigured !== false) {
      requireUnlocked();
      return;
    }
    state.items = state.items.filter((item) => item.id !== id);
    enterLocalSim();
    return;
  }
  void runMutation(() =>
    apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    })
  );
});

function openEditModal(it: RabItem): void {
  pendingEditItemId = it.id;
  el('edit-error').textContent = '';
  el<HTMLInputElement>('e-kode').value = it.kode;
  el<HTMLSelectElement>('e-status').value = it.status;
  el<HTMLInputElement>('e-item').value = it.item;
  el<HTMLSelectElement>('e-cat').value = it.kategori;
  el<HTMLSelectElement>('e-kel').value = it.kelompok;
  el<HTMLInputElement>('e-vol').value = String(it.volume);
  el<HTMLInputElement>('e-sat').value = it.satuan;
  el<HTMLInputElement>('e-harga').value = String(it.harga_satuan);
  el<HTMLSelectElement>('e-ppn').value = it.ppn;
  el<HTMLInputElement>('e-pola').value = it.pola_biaya;
  el<HTMLInputElement>('e-basis').value = it.basis_harga;
  el<HTMLTextAreaElement>('e-ket').value = it.keterangan;
  el<HTMLInputElement>('e-sumber').value = it.sumber;
  el<HTMLInputElement>('e-url').value = it.url_sumber;
  const modal = el<HTMLDivElement>('edit-modal');
  modal.hidden = false;
  el<HTMLInputElement>('e-item').focus();
}

function closeEditModal(): void {
  pendingEditItemId = null;
  el('edit-error').textContent = '';
  el<HTMLDivElement>('edit-modal').hidden = true;
}

el<HTMLButtonElement>('btn-edit-cancel').addEventListener('click', closeEditModal);

el<HTMLDivElement>('edit-modal').addEventListener('click', (e) => {
  if (e.target === el('edit-modal')) {
    closeEditModal();
  }
});

el<HTMLFormElement>('edit-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = pendingEditItemId;
  if (!id) return;
  const it = state.items.find((x) => x.id === id);
  if (!it) {
    closeEditModal();
    return;
  }

  const kode = el<HTMLInputElement>('e-kode').value.trim().slice(0, 24);
  const item = el<HTMLInputElement>('e-item').value.trim().slice(0, 200);
  if (!kode || !item) {
    el('edit-error').textContent = 'Kode dan nama item wajib diisi.';
    return;
  }

  const status = el<HTMLSelectElement>('e-status').value as ItemStatus;
  const kategori = el<HTMLSelectElement>('e-cat').value as CategoryName;
  const kelompok = el<HTMLSelectElement>('e-kel').value as ItemKelompok;
  const volume = Math.max(0, parseFloat(el<HTMLInputElement>('e-vol').value) || 0);
  const satuan = (el<HTMLInputElement>('e-sat').value.trim() || 'paket').slice(0, 40);
  const harga_satuan = Math.max(0, parseFloat(el<HTMLInputElement>('e-harga').value) || 0);
  const ppn = el<HTMLSelectElement>('e-ppn').value as ItemPpn;
  const pola_biaya = el<HTMLInputElement>('e-pola').value.trim().slice(0, 60);
  const basis_harga = el<HTMLInputElement>('e-basis').value.trim().slice(0, 80);
  const keterangan = el<HTMLTextAreaElement>('e-ket').value.trim().slice(0, 1000);
  const sumber = el<HTMLInputElement>('e-sumber').value.trim().slice(0, 500);
  const rawUrl = el<HTMLInputElement>('e-url').value.trim().slice(0, 500);
  if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    el('edit-error').textContent = 'URL sumber harus diawali http:// atau https://';
    return;
  }
  const url_sumber = safeHref(rawUrl);

  const matchedVariant = it.opsi_varian?.find((v) => v.nama === it.varian_terpilih);
  const keepVariant =
    Boolean(matchedVariant) &&
    harga_satuan === matchedVariant?.harga_satuan &&
    (!matchedVariant?.item_title || item === matchedVariant.item_title);
  const varian_terpilih = keepVariant ? (it.varian_terpilih ?? '') : '';

  closeEditModal();

  if (!isUnlocked()) {
    Object.assign(it, {
      kode,
      status,
      kategori,
      item,
      keterangan,
      volume,
      satuan,
      harga_satuan,
      kelompok,
      pola_biaya,
      basis_harga,
      sumber,
      url_sumber,
      ppn,
      varian_terpilih
    });
    if (it.kode === 'A2' && !keepVariant) {
      state.hosting_override = harga_satuan;
    }
    enterLocalSim();
    return;
  }

  if (it.kode === 'A2' && !keepVariant) {
    state.hosting_override = harga_satuan;
  }

  void runMutation(() =>
    apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(it.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        kode,
        status,
        kategori,
        item,
        keterangan,
        volume,
        satuan,
        harga_satuan,
        kelompok,
        pola_biaya,
        basis_harga,
        sumber,
        url_sumber,
        ppn,
        varian_terpilih
      })
    })
  );
});

el('tbody').addEventListener('change', (e) => {
  const sel = (e.target as HTMLElement).closest('select[data-act="varian"]') as HTMLSelectElement | null;
  if (sel) {
    const i = Number(sel.dataset.i);
    const it = state.items[i];
    if (!it) return;
    const chosen = it.opsi_varian?.find((v) => v.nama === sel.value);
    if (!chosen) return;

    if (!isUnlocked()) {
      it.varian_terpilih = chosen.nama;
      it.harga_satuan = chosen.harga_satuan;
      if (chosen.item_title) it.item = chosen.item_title;
      if (chosen.ppn) it.ppn = chosen.ppn;
      if (it.kode === 'A2') {
        state.hosting_terpilih = chosen.nama;
        state.hosting_override = null;
        if (chosen.keterangan) it.keterangan = chosen.keterangan;
        if (chosen.sumber) {
          it.sumber = chosen.sumber;
          it.url_sumber = safeHref(chosen.sumber);
        }
      }
      enterLocalSim();
      return;
    }

    if (it.kode === 'A2') {
      void runMutation(() =>
        apiRequest<RabState>('/api/rab/hosting', {
          method: 'PATCH',
          body: JSON.stringify({
            hosting_terpilih: chosen.nama,
            hosting_override: null,
            a2_harga_satuan: chosen.harga_satuan
          })
        })
      );
    } else {
      const payload: Record<string, unknown> = {
        varian_terpilih: chosen.nama,
        harga_satuan: chosen.harga_satuan
      };
      if (chosen.ppn) {
        payload.ppn = chosen.ppn;
      }
      void runMutation(() =>
        apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(it.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        })
      );
    }
    return;
  }

  const inp = (e.target as HTMLElement).closest('input[data-act]') as HTMLInputElement | null;
  if (!inp) return;
  const i = Number(inp.dataset.i);
  const it = state.items[i];
  if (!it) return;

  const v = Math.max(0, parseFloat(inp.value) || 0);
  const act = inp.dataset.act;
  if (act === 'vol') it.volume = v;
  if (act === 'harga') {
    it.harga_satuan = v;
    it.varian_terpilih = '';
    if (it.kode === 'A2') {
      state.hosting_override = v;
      const baseHosting = state.hosting_terpilih || '';
      if (baseHosting) it.item = `${baseHosting} (Custom)`;
    }
  }

  if (!isUnlocked()) {
    enterLocalSim();
    return;
  }

  render();
  void runMutation(() => apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(it.id)}`, {
    method: 'PATCH', body: JSON.stringify(act === 'vol' ? { volume: v } : { harga_satuan: v, varian_terpilih: '' })
  }));
});

el('btn-add').addEventListener('click', () => {
  const errEl = el('add-error');
  if (authStatus.supabaseConfigured !== false && !requireUnlocked()) return;

  const kode = el<HTMLInputElement>('n-kode').value.trim();
  const item = el<HTMLInputElement>('n-item').value.trim();
  if (!kode || !item) {
    errEl.textContent = 'Isi kode dan nama item terlebih dahulu.';
    return;
  }
  errEl.textContent = '';

  const payload: Omit<RabItem, 'id'> = {
    kode: kode.slice(0, 24),
    status: 'Aktif',
    kategori: el<HTMLSelectElement>('n-cat').value as CategoryName,
    item: item.slice(0, 200),
    keterangan: 'Item tambahan (input manual).',
    volume: Math.max(0, parseFloat(el<HTMLInputElement>('n-vol').value) || 0),
    satuan: (el<HTMLInputElement>('n-sat').value.trim() || 'paket').slice(0, 40),
    harga_satuan: Math.max(0, parseFloat(el<HTMLInputElement>('n-harga').value) || 0),
    kelompok: el<HTMLSelectElement>('n-kel').value as ItemKelompok,
    pola_biaya: 'Sekali bayar',
    basis_harga: 'Estimasi internal',
    sumber: 'Ditambahkan manual di dashboard.',
    url_sumber: '',
    ppn: el<HTMLSelectElement>('n-ppn').value as ItemPpn,
    is_hosting: false
  };

  el<HTMLInputElement>('n-kode').value = '';
  el<HTMLInputElement>('n-item').value = '';
  el<HTMLInputElement>('n-harga').value = '';

  if (!isUnlocked()) {
    state.items.push({ ...payload, id: `local-${crypto.randomUUID()}`, opsi_varian: [] });
    enterLocalSim();
    return;
  }

  void runMutation(() =>
    apiRequest<RabState>('/api/rab/items', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  );
});

function download(name: string, content: string, type: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

el('btn-csv').addEventListener('click', () => {
  const q = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [
    [
      'Status',
      'Kode',
      'Kategori',
      'Item',
      'Varian Harga',
      'Volume',
      'Satuan',
      'Harga Satuan (Rp)',
      'Jumlah Aktif (Rp)',
      'Kelompok',
      'Pola Biaya',
      'Basis Harga',
      'PPN'
    ].join(',')
  ];
  for (const it of state.items) {
    rows.push(
      [
        it.status,
        it.kode,
        it.kategori,
        it.item,
        it.varian_terpilih || 'Custom / Manual',
        it.volume,
        it.satuan,
        it.harga_satuan,
        rowAmt(it),
        it.kelompok,
        it.pola_biaya,
        it.basis_harga,
        it.ppn
      ]
        .map(q)
        .join(',')
    );
  }
  const c = calc();
  rows.push('');
  rows.push([q('Subtotal inti aktif'), c.sub].join(','));
  rows.push([q('PPN inti'), c.ppn].join(','));
  rows.push([q('Contingency'), c.cont].join(','));
  rows.push([q('TOTAL RAB INTI'), c.total].join(','));
  download('rab-rewangos-2027.csv', rows.join('\n'), 'text/csv');
});

el('btn-json').addEventListener('click', () => {
  download('rab-rewangos-2027.json', JSON.stringify(state, null, 2), 'application/json');
});

// Input Sudah terbayar dan DP disimpan di browser ini (localStorage),
// supaya tidak hilang saat dashboard di-refresh sebelum invoice dicetak.
const INVOICE_INPUT_KEY = 'rab-invoice-input-v1';
function restoreInvoiceInputs(): void {
  try {
    const raw = localStorage.getItem(INVOICE_INPUT_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as { terbayar?: unknown; dp?: unknown };
    const terbayar = Math.max(0, Number(saved.terbayar) || 0);
    const dp = Math.max(0, Number(saved.dp) || 0);
    el<HTMLInputElement>('inv-terbayar').value = String(terbayar);
    el<HTMLInputElement>('inv-dp').value = String(dp);
  } catch {
    // localStorage tidak tersedia: input tetap bisa dipakai tanpa penyimpanan.
  }
}
function saveInvoiceInputs(): void {
  try {
    localStorage.setItem(
      INVOICE_INPUT_KEY,
      JSON.stringify({
        terbayar: Math.max(0, Number(el<HTMLInputElement>('inv-terbayar').value) || 0),
        dp: Math.max(0, Number(el<HTMLInputElement>('inv-dp').value) || 0)
      })
    );
  } catch {
    // Abaikan: penyimpanan lokal bersifat bantuan, bukan syarat generate.
  }
}
restoreInvoiceInputs();
el('inv-terbayar').addEventListener('input', saveInvoiceInputs);
el('inv-dp').addEventListener('input', saveInvoiceInputs);

// Generate invoice CosmicLabs Media dari item yang terceklist (status Aktif),
// mengikuti template invoice resmi. Hasilnya jendela cetak: simpan sebagai PDF
// lewat dialog print browser. Nama tertagih dan nomor invoice bisa diubah
// langsung di jendela invoice sebelum dicetak.
el('btn-invoice').addEventListener('click', () => {
  const aktif = state.items.filter((it) => it.status === 'Aktif');
  if (!aktif.length) {
    showSavedMessage('Belum ada item terceklist. Aktifkan item dulu, lalu generate invoice.', true);
    return;
  }
  const subtotal = aktif.reduce((sum, it) => sum + rowAmt(it), 0);
  const pajak = aktif.reduce(
    (sum, it) => sum + (it.ppn === 'Ya' ? Math.round(rowAmt(it) * state.pengaturan.ppn) : 0),
    0
  );
  const total = subtotal + pajak;
  const sudahTerbayar = Math.max(0, Number(el<HTMLInputElement>('inv-terbayar').value) || 0);
  const dp = Math.max(0, Number(el<HTMLInputElement>('inv-dp').value) || 0);
  const now = new Date();
  const bulanRomawi = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][now.getMonth()];
  const nomor = `INV/CML/${bulanRomawi}/${now.getFullYear()}/003`;
  const rows = aktif
    .map(
      (it) => `<tr>
        <td>${esc(it.item)}${it.kode === 'B1' ? ' — develop backend dan frontend' : ''}<div class="kat">${esc(it.kategori)}</div></td>
        <td class="c">${esc(it.volume)} ${esc(it.satuan)}</td>
        <td class="r">${fmtRp(it.harga_satuan)}</td>
        <td class="r">${fmtRp(rowAmt(it))}</td>
      </tr>`
    )
    .join('');
  const win = window.open('', '_blank');
  if (!win) {
    showSavedMessage('Popup diblokir browser. Izinkan popup untuk generate invoice.', true);
    return;
  }
  win.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<title>Invoice ${esc(nomor)} — CosmicLabs Media</title>
<style>
  *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#0a1f33;margin:40px auto;max-width:800px;padding:0 24px}
  .head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #f2b705;padding-bottom:14px}
  .logo{font-size:28px;font-weight:900;letter-spacing:.5px}.logo span{color:#f2b705}
  .tag{font-size:11px;letter-spacing:2px;margin-top:2px}
  .inv{text-align:right}.inv h1{margin:0;font-size:34px;letter-spacing:1px}
  .inv div{color:#6b7a8d;font-size:13px}
  .boxes{display:flex;border:1px solid #dbe3ec;background:#f4f7fb;margin:18px 0}
  .box{flex:1;padding:14px 16px;font-size:14px;line-height:1.5}.box+.box{border-left:1px solid #dbe3ec}
  .box b{font-size:16px}.kepada{color:#6b7a8d;font-weight:700;letter-spacing:1px}
  table{width:100%;border-collapse:collapse;font-size:15px}
  th{background:#0a1f33;color:#8fa3ba;text-align:left;padding:10px 12px;font-size:12px;letter-spacing:1px}
  td{padding:12px;border-bottom:1px solid #dbe3ec;vertical-align:top}
  .kat{color:#6b7a8d;font-size:12px;margin-top:2px}.c{text-align:center}.r{text-align:right;white-space:nowrap}
  .totals{margin-left:auto;width:320px;margin-top:16px;font-size:15px}
  .totals div{display:flex;justify-content:space-between;padding:5px 0}
  .totals .grand{border-top:2px solid #f2b705;margin-top:6px;padding-top:10px;font-size:20px;font-weight:900}
  .pay{margin-top:36px;font-size:14px;line-height:1.6}
  .pay h3{color:#6b7a8d;letter-spacing:1px;margin:0 0 8px}
  .note{color:#6b7a8d;font-size:12px;margin-top:8px}
  .foot{border-top:1px solid #dbe3ec;margin-top:40px;padding-top:10px;text-align:center;color:#6b7a8d;font-size:12px}
  [contenteditable]{outline:none;border-bottom:1px dashed #f2b705}
  input.amt{width:130px;text-align:right;font:inherit;border:1px solid #dbe3ec;border-radius:6px;padding:4px 8px}
  .toolbar{margin-bottom:20px}.toolbar button{background:#0a1f33;color:#fff;border:0;padding:10px 18px;border-radius:8px;cursor:pointer;font-size:14px}
  @media print{.toolbar{display:none}body{margin:0}[contenteditable]{border-bottom:0}input.amt{border:0;padding:0;-moz-appearance:textfield}input.amt::-webkit-outer-spin-button,input.amt::-webkit-inner-spin-button{-webkit-appearance:none}}
</style></head><body>
<div class="toolbar"><button onclick="window.print()">Cetak / Simpan PDF</button></div>
<div class="head">
  <div><div class="logo">COSMICLABS <span>MEDIA</span></div><div class="tag">TECHNOLOGY • CREATIVE • DIGITAL MEDIA</div></div>
  <div class="inv"><h1>INVOICE</h1><div contenteditable="true">${esc(nomor)}</div></div>
</div>
<div class="boxes">
  <div class="box"><b>CosmicLabs Media</b><br>JL KENARI 02 PLOSO MLOPOHARJO WURYANTORO, WONOGIRI<br>083871374743<br>dev@cosmiclabs.web.id</div>
  <div class="box"><span class="kepada">KEPADA :</span><br><b contenteditable="true">Rosi Dewi Santoso</b></div>
</div>
<table><thead><tr><th>DESKRIPSI</th><th style="text-align:center">QTY</th><th style="text-align:right">HARGA</th><th style="text-align:right">JUMLAH</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="totals">
  <div><span>Subtotal</span><span>${fmtRp(subtotal)}</span></div>
  <div><span>Diskon</span><span>Rp <input class="amt" type="number" min="0" value="0" data-kurang></span></div>
  <div><span>Pajak</span><span>${pajak ? fmtRp(pajak) : '-'}</span></div>
  <div><span><b>TOTAL</b></span><span><b>${fmtRp(total)}</b></span></div>
  <div><span>Sudah terbayar</span><span>Rp <input class="amt" type="number" min="0" value="${sudahTerbayar}" data-kurang></span></div>
  <div><span>DP</span><span>Rp <input class="amt" type="number" min="0" value="${dp}" data-kurang></span></div>
  <div class="grand"><span>SISA TAGIHAN</span><span id="sisa">${fmtRp(total - sudahTerbayar - dp)}</span></div>
</div>
<script>
  var totalTagihan = ${total};
  function angka(el){ return parseInt(String(el.value).replace(/[^0-9]/g,''),10) || 0; }
  function hitungSisa(){
    var kurang = 0;
    document.querySelectorAll('[data-kurang]').forEach(function(el){ kurang += angka(el); });
    var sisa = totalTagihan - kurang;
    document.getElementById('sisa').textContent = 'Rp' + sisa.toLocaleString('id-ID') + (sisa <= 0 ? ' (LUNAS)' : '');
  }
  document.querySelectorAll('[data-kurang]').forEach(function(el){
    el.addEventListener('input', hitungSisa);
  });
</script>
<div class="pay">
  <h3>PEMBAYARAN</h3>
  Bank / E-Wallet : BANK MANDIRI<br>
  No. Rekening : <b>1380012618992</b>
  <div class="note">Catatan: Mohon cantumkan nomor invoice pada berita transfer.<br>Terima kasih atas kepercayaan Anda</div>
</div>
<div class="foot">CosmicLabs Media • Technology • Creative • Digital Media</div>
</body></html>`);
  win.document.close();
});

el('btn-reset').addEventListener('click', () => {
  if (authStatus.supabaseConfigured !== false && !requireUnlocked()) return;
  const btn = el<HTMLButtonElement>('btn-reset');
  if (!pendingConfirmReset) {
    pendingConfirmReset = true;
    btn.textContent = 'Konfirmasi Reset?';
    if (resetConfirmTimer !== null) window.clearTimeout(resetConfirmTimer);
    resetConfirmTimer = window.setTimeout(() => {
      pendingConfirmReset = false;
      btn.textContent = 'Reset ke data Excel';
    }, 3500);
    return;
  }

  pendingConfirmReset = false;
  if (resetConfirmTimer !== null) window.clearTimeout(resetConfirmTimer);
  btn.textContent = 'Reset ke data Excel';

  if (!isUnlocked()) {
    state = hydrateVariants(structuredClone(DEFAULT_DATA));
    isDirty = false;
    isLocalSim = false;
    initControls();
    render();
    updateAuthUI();
    showSavedMessage('Simulasi lokal direset ke data baseline Excel.');
    return;
  }

  void runMutation(() =>
    apiRequest<RabState>('/api/rab/reset', {
      method: 'POST'
    })
  );
});

document.addEventListener('click', (e) => {
  const tabBtn = (e.target as HTMLElement).closest('.nav-tab') as HTMLButtonElement | null;
  if (!tabBtn) return;
  const pageName = tabBtn.dataset.page;
  if (!pageName) return;

  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.remove('active'));
  document.querySelectorAll('.page-view').forEach((v) => v.classList.remove('active'));

  tabBtn.classList.add('active');
  const targetPage = document.getElementById(`page-${pageName}`);
  if (targetPage) targetPage.classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

void reloadFromDb();
