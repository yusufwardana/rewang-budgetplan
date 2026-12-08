import { CATEGORIES, DEFAULT_DATA } from './defaultData';
import type { CategoryName, ItemKelompok, ItemPpn, RabItem, RabState } from './types';

interface AuthStatus {
  claimed: boolean;
  envManaged: boolean;
  authenticated: boolean;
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

let state: RabState = structuredClone(DEFAULT_DATA);
let persistedState: RabState = structuredClone(DEFAULT_DATA);
let authToken: string | null = readStoredToken();
let authStatus: AuthStatus = { claimed: false, envManaged: false, authenticated: false };
let isSaving = false;
let isLocalSim = false;
let isDirty = false;
let isFlushingMutations = false;
const pendingMutations: Array<{ url: string; options: RequestInit }> = [];
let pendingDeleteItemId: string | null = null;
let pendingConfirmReset = false;
let resetConfirmTimer: number | null = null;

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

function showSavedMessage(text: string, isError = false): void {
  const m = el<HTMLDivElement>('saved-msg');
  m.textContent = text;
  m.style.color = isError ? 'var(--danger)' : 'var(--accent)';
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

  const unlocked = Boolean(authToken && authStatus.authenticated);
  simBanner.hidden = !isDirty && !isLocalSim;
  saveButton.disabled = !unlocked || !isDirty || isSaving;
  saveButton.textContent = isSaving ? 'MENYIMPAN…' : 'SIMPAN PERUBAHAN';

  if (unlocked) {
    badge.className = isSaving ? 'status syncing' : 'status';
    badge.textContent = isSaving ? '● UPDATING_DRAFT...' : '● SUPABASE_POSTGRES_CONNECTED';
    desc.textContent = 'Mode edit aktif — perubahan hanya tersimpan setelah tombol Simpan ditekan.';
    form.style.display = 'none';
    btnLock.style.display = 'inline-block';
  } else {
    badge.className = 'status pending';
    badge.textContent = isLocalSim ? '● SIMULASI_LOKAL (BELUM DISIMPAN)' : '● SUPABASE_POSTGRES_READ_ONLY';
    form.style.display = 'flex';
    btnLock.style.display = 'none';
    if (!authStatus.claimed) {
      desc.textContent = 'Buat passcode pertama kali (min. 4 karakter) untuk membuka simpan ke Supabase PostgreSQL.';
      passInput.placeholder = 'Buat passcode baru…';
      btnSubmit.textContent = 'SET_PASSCODE';
    } else {
      desc.textContent = 'Masukkan passcode untuk menyimpan perubahan ke database Supabase PostgreSQL.';
      passInput.placeholder = 'Passcode…';
      btnSubmit.textContent = 'BUKA_EDIT';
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
              if (variant?.item_title) item.item = variant.item_title;
              if (variant?.keterangan) item.keterangan = variant.keterangan;
              if (variant?.sumber) { item.sumber = variant.sumber; item.url_sumber = safeHref(variant.sumber); }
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
  showSavedMessage('Mode baca — masukkan passcode di header untuk menyimpan ke Supabase PostgreSQL.', true);
  el<HTMLInputElement>('auth-passcode').focus();
  return false;
}

function isUnlocked(): boolean {
  return Boolean(authToken && authStatus.authenticated);
}

function enterLocalSim(): void {
  isLocalSim = true;
  isDirty = true;
  render();
  initControls();
  updateAuthUI();
  showSavedMessage('Simulasi lokal — masukkan passcode di header untuk simpan ke Supabase PostgreSQL.', true);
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
    showSavedMessage('DRAF BERUBAH. Tekan SIMPAN PERUBAHAN untuk menyimpan ke database.');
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
    for (const key of ['status','volume','harga_satuan','ppn','varian_terpilih'] as const) if (old[key] !== item[key]) patch[key] = item[key];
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
    showSavedMessage('TERSIMPAN ke Supabase PostgreSQL.');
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
    showSavedMessage('Gagal memuat data dari server Supabase PostgreSQL.', true);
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
  el('t-active-badge').textContent = `[ ${c.aktif} ACTIVE_ITEMS ]`;

  const bars = el('bars');
  const categoryTotal = c.sub + c.opt;
  bars.innerHTML = CATEGORIES.map((k) => {
    const v = c.cat[k] || 0;
    const pct = categoryTotal ? (100 * v) / categoryTotal : 0;
    return `<div class="chart-row"><div class="chart-lbl"><span>${esc(k.toUpperCase())} (${pct.toFixed(1)}%)</span><strong>${fmtRp(v)}</strong></div><div class="chart-bar"><div class="chart-fill" style="width:${Math.min(100, pct)}%"></div></div></div>`;
  }).join('');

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
      <td><button type="button" class="btn btn-sm" data-act="toggle" data-i="${i}"><span class="pill ${it.status === 'Aktif' ? 'active' : ''}">${it.status === 'Aktif' ? 'ACTIVE' : 'INACTIVE'}</span></button></td>
      <td><span class="row-code">${esc(it.kode)}</span><div class="row-sub">${esc(it.kelompok)}</div></td>
      <td><div style="font-weight:700">${esc(it.item)}${variantTag}</div>${variantBlock}<details><summary>DETAIL</summary>${esc(it.keterangan)}${variantDetail}<br>Pola: ${esc(it.pola_biaya)} · Basis: ${esc(it.basis_harga)}<br>${esc(it.sumber)}${href ? `<br><a href="${esc(href)}" target="_blank" rel="noopener noreferrer">Sumber harga</a>` : ''}</details></td>
      <td>${esc(it.kategori)}</td>
      <td class="num"><input class="vol" type="number" min="0" step="any" value="${it.volume}" data-act="vol" data-i="${i}"></td>
      <td>${esc(it.satuan)}</td>
      <td class="num"><input type="number" min="0" step="any" value="${it.harga_satuan}" data-act="harga" data-i="${i}"></td>
      <td class="num"><strong>${fmtRp(amt)}</strong></td>
      <td><button type="button" class="btn btn-sm" data-act="ppn" data-i="${i}">${esc(it.ppn)}</button></td>
      <td><button type="button" class="btn btn-sm btn-danger" data-act="del" data-i="${i}">Hapus</button></td></tr>`;
  });

  tb.innerHTML = html;
  el('t-foot').textContent = fmtRp(shownAmt);
  el('t-empty').textContent = shown ? `${shown} item tampil.` : 'Tidak ada item yang cocok dengan filter.';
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
  const prevFc = fc.value;
  fc.innerHTML =
    '<option value="">Semua kategori</option>' +
    CATEGORIES.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('');
  fc.value = prevFc;
  nc.innerHTML = CATEGORIES.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('');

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
    showSavedMessage('EDIT_MODE_UNLOCKED // SUPABASE_READY');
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
  showSavedMessage('EDIT_MODE_LOCKED');
});

el<HTMLButtonElement>('btn-sim-reset').addEventListener('click', () => {
  if (isDirty && !window.confirm('Buang semua perubahan draf yang belum disimpan dan muat ulang data Supabase?')) return;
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
  } else if (act === 'del') {
    if (!requireUnlocked()) return;
    openDeleteModal(it);
  }
});

function openDeleteModal(it: RabItem): void {
  pendingDeleteItemId = it.id;
  el('del-modal-desc').textContent =
    `Anda yakin ingin menghapus item [${it.kode}] "${it.item}" (${fmtRp(it.volume * it.harga_satuan)})? Tindakan ini akan langsung menghapus data dari database Supabase PostgreSQL.`;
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
  if (e.key === 'Escape' && !el<HTMLDivElement>('del-modal').hidden) {
    closeDeleteModal();
  }
});

el<HTMLButtonElement>('btn-del-confirm').addEventListener('click', () => {
  const id = pendingDeleteItemId;
  closeDeleteModal();
  if (!id || !requireUnlocked()) return;
  void runMutation(() =>
    apiRequest<RabState>(`/api/rab/items/${encodeURIComponent(id)}`, {
      method: 'DELETE'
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
  if (!requireUnlocked()) return;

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

el('btn-reset').addEventListener('click', () => {
  if (!requireUnlocked()) return;
  const btn = el<HTMLButtonElement>('btn-reset');
  if (!pendingConfirmReset) {
    pendingConfirmReset = true;
    btn.textContent = 'KONFIRMASI_RESET?';
    if (resetConfirmTimer !== null) window.clearTimeout(resetConfirmTimer);
    resetConfirmTimer = window.setTimeout(() => {
      pendingConfirmReset = false;
      btn.textContent = 'RESET_DATA_EXCEL';
    }, 3500);
    return;
  }

  pendingConfirmReset = false;
  if (resetConfirmTimer !== null) window.clearTimeout(resetConfirmTimer);
  btn.textContent = 'RESET_DATA_EXCEL';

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
