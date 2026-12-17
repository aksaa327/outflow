'use strict';

// Service Worker registration (Task 3.2). ponytail: no update prompt; browser
// swaps cache on next load after sw.js changes, bump CACHE_NAME in sw.js per release.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

const nameKey = (name) => name.trim().toLowerCase();

let dbReady = false;
let cachedCategories = null;
let cachedExpenses = null;

// Cache data from DB after initial load
if (window.OutflowDBReady) {
  window.OutflowDBReady.then((db) => {
    dbReady = true;
    OutflowDBApi.getAllCategories().then((cats) => {
      cachedCategories = cats;
      // Rebuild kategori grid in Tambah modal with real data
      if (kategoriGrid) rebuildKategoriGridFromDB();
      // Rebuild filter chips after categories loaded
      if (filterChips) buildFilterChips();
      // Rebuild kategori grid in Edit modal
      if (editKategoriGrid) buildEditKategoriGrid();
      // Rebuild kategori grid in Admin list
      if (kategoriListCard) renderKategoriAdminList();
      renderRingkasan(true);
    });
    OutflowDBApi.getAllExpenses().then((exp) => {
      cachedExpenses = exp;
      // Render riwayat after data loaded
      renderRiwayat(true);
    });
  }).catch(() => { /* No fallback; UI shows empty states */ });
}

function reloadCache() {
  if (dbReady && OutflowDBApi) {
    OutflowDBApi.getAllCategories().then((cats) => { cachedCategories = cats; });
    OutflowDBApi.getAllExpenses().then((exp) => { cachedExpenses = exp; });
  }
}

function getCatsSync() {
  return cachedCategories || [];
}
function getCat(id) {
  const cats = cachedCategories || [];
  return cats.find((c) => c.id === id);
}
function getExpSync() {
  return cachedExpenses || [];
}


// Tab navigation (Task 1.2)
const navTabs = document.querySelectorAll('.nav-tab');
const views = {
  ringkasan: document.getElementById('view-ringkasan'),
  riwayat: document.getElementById('view-riwayat'),
  pengaturan: document.getElementById('view-pengaturan'),
};
const btnTambah = document.getElementById('btn-tambah');
const bottomNav = document.getElementById('bottom-nav');

function staggerVisibleRows(list, rowSelector) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const viewportBottom = Math.min(window.innerHeight, bottomNav.getBoundingClientRect().top);
  let animated = 0;
  for (const row of list.querySelectorAll(rowSelector)) {
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom <= 0 || top >= viewportBottom || bottom <= top) continue;
    row.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      delay: animated * 50,
      easing: 'ease-out',
      fill: 'backwards',
    });
    animated += 1;
    if (animated === 5) break;
  }
}

function switchTab(name) {
  const wasHidden = views[name].hidden;
  navTabs.forEach((btn) => {
    const active = btn.dataset.tab === name;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  Object.entries(views).forEach(([key, el]) => {
    const active = key === name;
    el.classList.toggle('is-active', active);
    el.hidden = !active;
  });
  btnTambah.hidden = name === 'pengaturan';
  if (wasHidden && name === 'ringkasan') {
    staggerVisibleRows(breakdownList, '.breakdown-row');
  }
  if (wasHidden && name === 'riwayat' && !searchQuery) {
    staggerVisibleRows(riwayatList, '.riwayat-row');
  }
}

navTabs.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

// Ringkasan
const periodBtns = document.querySelectorAll('.hero-period');
const toggleBtns = document.querySelectorAll('.toggle-btn');
const heroMonthNav = document.getElementById('hero-month-nav');
const heroLabel = document.getElementById('hero-label');
const heroAmount = document.getElementById('hero-amount');
const heroSubinfo = document.getElementById('hero-subinfo');
const heroMonthPrev = document.getElementById('hero-month-prev');
const heroMonthNext = document.getElementById('hero-month-next');
const sectionTitle = document.getElementById('ringkasan-section-title');
const breakdownList = document.getElementById('breakdown-list');
const ringkasanEmpty = document.getElementById('ringkasan-empty');

const iconSvg = {
  utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  bus: '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>',
  'shopping-bag': '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h4"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 12h4"/><path d="M17 16.5h4"/>',
  dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
};

function svgIcon(key) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconSvg[key] || iconSvg.dots}</svg>`;
}

const rupiah = (n) => `Rp ${n.toLocaleString('id-ID')}`;
const pctText = (part, total) => {
  if (!total) return '0,0%';
  return `${((part / total) * 100).toFixed(1).replace('.', ',')}%`;
};

const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function fmtDate(str) {
  const d = parseDate(str);
  return `${DAY_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
}
function toKey(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}
function todayKey() { return toKey(new Date()); }
function monthKeyOf(y, m) { return `${y}-${String(m + 1).padStart(2, '0')}`; }

function periodRange(period, monthCursor) {
  const now = parseDate(todayKey());
  if (period === 'bulan') {
    const start = monthKeyOf(monthCursor.y, monthCursor.m) + '-01';
    const end = monthKeyOf(monthCursor.y, monthCursor.m) + '-31';
    return { start, end };
  }
  if (period === 'minggu') {
    const monday = new Date(now);
    const offset = (now.getDay() + 6) % 7;
    monday.setDate(now.getDate() - offset);
    // Minggu ini: Senin s.d. Minggu (7 hari), Bab 6.F + 6.I
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    return { start: toKey(monday), end: toKey(sunday) };
  }
  return { start: todayKey(), end: todayKey() };
}

function earliestMonth() {
  const exp = getExpSync();
  if (!exp.length) return null;
  const min = exp.map((e) => e.date).sort()[0];
  const d = parseDate(min);
  return { y: d.getFullYear(), m: d.getMonth() };
}

let currentPeriod = 'hari';
let currentToggle = 'kategori';
let monthCursor = (() => { const n = parseDate(todayKey()); return { y: n.getFullYear(), m: n.getMonth() }; })();

function filteredExpenses() {
  const { start, end } = periodRange(currentPeriod, monthCursor);
  if (!dbReady || !OutflowDBApi) return Promise.resolve([]);
  return OutflowDBApi.getExpensesInRange(start, end).then((rows) =>
    rows.sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : (a.date < b.date ? 1 : -1))));
}

function renderRow({ badgeIcon, name, meta, amount, pct, pctValue }) {
  const row = document.createElement('div');
  row.className = 'breakdown-row';

  const top = document.createElement('div');
  top.className = 'breakdown-top';

  const badge = document.createElement('div');
  badge.className = 'breakdown-badge';
  badge.innerHTML = svgIcon(badgeIcon);

  const info = document.createElement('div');
  info.className = 'breakdown-info';
  const nameEl = document.createElement('div');
  nameEl.className = 'breakdown-name';
  nameEl.textContent = name;
  const metaEl = document.createElement('div');
  metaEl.className = 'breakdown-meta';
  metaEl.textContent = meta;
  info.append(nameEl, metaEl);

  const right = document.createElement('div');
  right.className = 'breakdown-right';
  const amt = document.createElement('div');
  amt.className = 'breakdown-amount';
  amt.textContent = rupiah(amount);
  const pctEl = document.createElement('div');
  pctEl.className = 'breakdown-pct';
  pctEl.textContent = pct;
  right.append(amt, pctEl);

  top.append(badge, info, right);

  const bar = document.createElement('div');
  bar.className = 'breakdown-bar';
  const fill = document.createElement('div');
  fill.className = 'breakdown-bar-fill';
  fill.style.width = `${pctValue}%`;
  bar.appendChild(fill);

  row.append(top, bar);
  return row;
}

let ringkasanRenderVersion = 0;

function renderRingkasan(stagger = false) {
  const version = ++ringkasanRenderVersion;
  // ponytail: Task 2.4 async load data dari DB.
  filteredExpenses().then((items) => {
    if (version !== ringkasanRenderVersion) return;
    const total = items.reduce((s, e) => s + e.amount, 0);

    // Hero label + subinfo
    if (currentPeriod === 'hari') {
      heroLabel.textContent = 'Total pengeluaran hari ini';
      heroSubinfo.textContent = `${fmtDate(todayKey())} | ${items.length} transaksi`;
    } else if (currentPeriod === 'minggu') {
      const { start, end } = periodRange('minggu', monthCursor);
      heroLabel.textContent = 'Total pengeluaran minggu ini';
      heroSubinfo.textContent = `${fmtDate(start)} s.d. ${fmtDate(end)} | ${items.length} transaksi`;
    } else {
      heroLabel.textContent = `Total bulan ini | ${MONTHS[monthCursor.m]} ${monthCursor.y}`;
      const uniqueNames = new Set(items.map((e) => e.nameKey)).size;
      heroSubinfo.textContent = `${items.length} transaksi | ${uniqueNames} item unik`;
    }
    heroAmount.textContent = rupiah(total);

    // Month nav bounds: prev/next navigate bebas, next disabled di bulan berjalan
    const now = parseDate(todayKey());
    const isCurrentMonth = monthCursor.y === now.getFullYear() && monthCursor.m === now.getMonth();
    heroMonthNext.disabled = isCurrentMonth;
    heroMonthPrev.disabled = false;

    // Breakdown
    breakdownList.textContent = '';
    if (!items.length) {
      ringkasanEmpty.hidden = false;
      sectionTitle.textContent = currentToggle === 'kategori' ? 'Rincian kategori' : 'Rincian nama pengeluaran';
      return;
    }
    ringkasanEmpty.hidden = true;

    const cats = getCatsSync();
    if (currentToggle === 'kategori') {
      sectionTitle.textContent = 'Rincian kategori';
      const byCat = new Map();
      for (const e of items) {
        const g = byCat.get(e.categoryId) || { catId: e.categoryId, total: 0, count: 0 };
        g.total += e.amount;
        g.count += 1;
        byCat.set(e.categoryId, g);
      }
      const rows = [...byCat.values()].sort((a, b) => b.total - a.total
        || getCat(a.catId).name.localeCompare(getCat(b.catId).name));
      for (const g of rows) {
        const cat = getCat(g.catId);
        const meta = `${g.count} transaksi${currentPeriod === 'hari' ? ' hari ini' : ''}`;
        breakdownList.appendChild(renderRow({
          badgeIcon: cat.icon, name: cat.name, meta,
          amount: g.total, pct: pctText(g.total, total),
          pctValue: total ? (g.total / total) * 100 : 0,
        }));
      }
    } else {
      sectionTitle.textContent = 'Rincian nama pengeluaran';
      const byName = new Map();
      for (const e of items) {
        const g = byName.get(e.nameKey) || { nameKey: e.nameKey, name: e.name, total: 0, count: 0, catId: e.categoryId, latest: e.createdAt };
        g.total += e.amount;
        g.count += 1;
        if (e.createdAt > g.latest) { g.latest = e.createdAt; g.name = e.name; g.catId = e.categoryId; }
        byName.set(e.nameKey, g);
      }
      const rows = [...byName.values()].sort((a, b) => b.total - a.total || b.count - a.count || a.name.localeCompare(b.name));
      for (const g of rows) {
        const cat = getCat(g.catId);
        breakdownList.appendChild(renderRow({
          badgeIcon: cat.icon, name: g.name, meta: `${g.count}x | ${cat.name}`,
          amount: g.total, pct: pctText(g.total, total),
          pctValue: total ? (g.total / total) * 100 : 0,
        }));
      }
    }
    if (stagger && !views.ringkasan.hidden) {
      staggerVisibleRows(breakdownList, '.breakdown-row');
    }
  });
}

function setPeriod(name) {
  if (name === currentPeriod) return;
  currentPeriod = name;
  periodBtns.forEach((btn) => {
    const active = btn.dataset.period === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  heroMonthNav.hidden = name !== 'bulan';
  if (name !== 'bulan') {
    const n = parseDate(todayKey());
    monthCursor = { y: n.getFullYear(), m: n.getMonth() };
  }
  renderRingkasan(true);
}

periodBtns.forEach((btn) => btn.addEventListener('click', () => setPeriod(btn.dataset.period)));

toggleBtns.forEach((btn) => btn.addEventListener('click', () => {
  currentToggle = btn.dataset.toggle;
  toggleBtns.forEach((b) => {
    const active = b === btn;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  renderRingkasan();
}));

heroMonthPrev.addEventListener('click', () => {
  monthCursor.m -= 1;
  if (monthCursor.m < 0) { monthCursor.m = 11; monthCursor.y -= 1; }
  renderRingkasan(true);
});
heroMonthNext.addEventListener('click', () => {
  if (heroMonthNext.disabled) return;
  monthCursor.m += 1;
  if (monthCursor.m > 11) { monthCursor.m = 0; monthCursor.y += 1; }
  renderRingkasan(true);
});

renderRingkasan();

// Modal Tambah (Task 1.5): nominal numpad, saran nama, kategori sekali tap, tanggal.
// Tahap 1: state form lokal, belum simpan ke IndexedDB. Simpan hanya menutup modal.
const modalTambah = document.getElementById('modal-tambah');
const tambahSheet = modalTambah.querySelector('.modal-sheet');
const formTambah = document.getElementById('form-tambah');
const inputNominal = document.getElementById('input-nominal');
const inputNama = document.getElementById('input-nama');
const inputTanggal = document.getElementById('input-tanggal');
const saranList = document.getElementById('saran-list');
const kategoriGrid = document.getElementById('kategori-grid');
const btnSimpanTambah = document.getElementById('btn-simpan-tambah');
const errorNominal = document.getElementById('error-nominal');
const errorTanggal = document.getElementById('error-tanggal');

let selectedCategoryId = null;

const formViewport = window.visualViewport;

function syncFormViewport() {
  const style = document.documentElement.style;
  style.setProperty('--form-viewport-top', `${formViewport.offsetTop}px`);
  style.setProperty('--form-viewport-height', `${formViewport.height}px`);
}

if (formViewport) {
  syncFormViewport();
  formViewport.addEventListener('resize', syncFormViewport);
  formViewport.addEventListener('scroll', syncFormViewport);
}

function focusTambahNominal() {
  tambahSheet.scrollTop = 0;
  inputNominal.focus({ preventScroll: true });
}

function formatRibuan(digits) {
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
}

function amountValue() {
  const digits = inputNominal.value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function validateTambah() {
  const amount = amountValue();
  const name = inputNama.value.trim();
  const date = inputTanggal.value;
  const dateOk = Boolean(date) && date <= todayKey();
  const valid = amount >= 1 && amount <= 999999999
    && name.length >= 1 && name.length <= 60
    && selectedCategoryId != null
    && dateOk;
  btnSimpanTambah.disabled = !valid;

  errorNominal.hidden = !(amount === 0 && inputNominal.value);
  errorNominal.textContent = 'Nominal minimal Rp 1.';

  if (date && !dateOk) {
    errorTanggal.hidden = false;
    errorTanggal.textContent = 'Tanggal tidak boleh lebih dari hari ini.';
  } else {
    errorTanggal.hidden = true;
  }
  return valid;
}

function buildKategoriGrid() {
  kategoriGrid.textContent = '';
  for (const cat of getCatsSync()) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'kategori-cell';
    cell.setAttribute('role', 'radio');
    cell.setAttribute('aria-checked', 'false');
    cell.dataset.categoryId = String(cat.id);
    cell.innerHTML = `${svgIcon(cat.icon)}<span></span>`;
    cell.querySelector('span').textContent = cat.name;
    cell.addEventListener('click', () => selectCategory(cat.id));
    kategoriGrid.appendChild(cell);
  }
}

function rebuildKategoriGridFromDB() {
  if (!kategoriGrid) return;
  buildKategoriGrid();
}

function selectCategory(id) {
  selectedCategoryId = id;
  kategoriGrid.querySelectorAll('.kategori-cell').forEach((cell) => {
    const active = Number(cell.dataset.categoryId) === id;
    cell.classList.toggle('is-active', active);
    cell.setAttribute('aria-checked', String(active));
  });
  validateTambah();
}

function showSuggestions() {
  const q = inputNama.value.trim().toLowerCase();
  saranList.textContent = '';
  if (!q) { saranList.hidden = true; return; }

  if (dbReady && OutflowDBApi) {
    OutflowDBApi.searchExpensesByName(q).then((allHits) => {
      const matches = new Map();
      for (const e of allHits) {
        const prev = matches.get(e.nameKey);
        if (!prev || e.createdAt > prev.createdAt) matches.set(e.nameKey, e);
      }
      const list = [...matches.values()].slice(0, 5);
      if (!list.length) { saranList.hidden = true; return; }

      for (const e of list) {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'saran-item';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = e.name;
        const cat = getCat(e.categoryId);
        const catSpan = document.createElement('span');
        catSpan.className = 'saran-cat';
        catSpan.textContent = cat ? `${cat.name} (otomatis)` : '(otomatis)';
        btn.append(nameSpan, catSpan);
        btn.addEventListener('click', () => {
          inputNama.value = e.name;
          saranList.hidden = true;
          selectCategory(e.categoryId);
          validateTambah();
          focusTambahNominal();
        });
        li.appendChild(btn);
        saranList.appendChild(li);
      }
      saranList.hidden = false;
    });
    return;
  }

  // DB belum ready, tidak ada saran
}

function showSheetFromButton(modal, button) {
  const trigger = button.getBoundingClientRect();
  modal.hidden = false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const sheet = modal.querySelector('.modal-sheet');
  sheet.getAnimations().find((animation) => animation.id === 'sheet-from-button')?.cancel();
  const panel = sheet.getBoundingClientRect();
  if (!trigger.width || !trigger.height || !panel.width || !panel.height) return;

  const x = trigger.left + trigger.width / 2 - (panel.left + panel.width / 2);
  const y = trigger.top + trigger.height / 2 - (panel.top + panel.height / 2);
  const scaleX = trigger.width / panel.width;
  const scaleY = trigger.height / panel.height;
  sheet.animate([
    { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`, opacity: 0 },
    { transform: 'none', opacity: 1 },
  ], { id: 'sheet-from-button', duration: 250, easing: 'ease-out' });
}

function openTambah(event) {
  formTambah.reset();
  selectedCategoryId = null;
  kategoriGrid.querySelectorAll('.kategori-cell').forEach((cell) => {
    cell.classList.remove('is-active');
    cell.setAttribute('aria-checked', 'false');
  });
  inputTanggal.value = todayKey();
  inputTanggal.max = todayKey();
  saranList.hidden = true;
  errorNominal.hidden = true;
  errorTanggal.hidden = true;
  showSheetFromButton(modalTambah, event.currentTarget);
  validateTambah();
  focusTambahNominal();
}

function closeTambah() {
  modalTambah.hidden = true;
}

btnTambah.addEventListener('click', openTambah);
modalTambah.querySelectorAll('[data-close-tambah]').forEach((el) => {
  el.addEventListener('click', closeTambah);
});

inputNominal.addEventListener('input', () => {
  const digits = inputNominal.value.replace(/\D/g, '').slice(0, 9);
  inputNominal.value = formatRibuan(digits);
  validateTambah();
});

inputNama.addEventListener('input', () => {
  showSuggestions();
  validateTambah();
});

inputTanggal.addEventListener('change', validateTambah);

formTambah.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateTambah()) return;

  if (dbReady && OutflowDBApi) {
    const input = {
      name: inputNama.value.trim(),
      amount: amountValue(),
      categoryId: selectedCategoryId,
      date: inputTanggal.value,
    };
    OutflowDBApi.addExpense(input).then(() => {
      closeTambah();
      reloadCache();
      renderRingkasan();
      renderRiwayat();
    }).catch((err) => {
      alert(err.message || 'Gagal menyimpan transaksi.');
    });
  } else {
    closeTambah();
  }
});

buildKategoriGrid();

// Riwayat (Task 1.6): grup per tanggal + subtotal, cari nama, filter kategori/rentang.
// Filter chips dan renderRiwayat dipanggil setelah DB ready di callback.
const inputCari = document.getElementById('input-cari');
const btnFilter = document.getElementById('btn-filter');
const filterBadge = document.getElementById('filter-badge');
const riwayatList = document.getElementById('riwayat-list');
const riwayatEmpty = document.getElementById('riwayat-empty');
const riwayatEmptyTitle = document.getElementById('riwayat-empty-title');
const riwayatEmptyDesc = document.getElementById('riwayat-empty-desc');
const sheetFilter = document.getElementById('sheet-filter');
const filterChips = document.getElementById('filter-chips');
const filterDari = document.getElementById('filter-dari');
const filterSampai = document.getElementById('filter-sampai');
const btnFilterReset = document.getElementById('btn-filter-reset');
const btnFilterApply = document.getElementById('btn-filter-apply');
const errorFilter = document.getElementById('error-filter');

let searchQuery = '';
let activeFilterCat = null;
let activeFilterFrom = '';
let activeFilterTo = '';
let draftFilterCat = null;

function shiftKey(key, days) {
  const d = parseDate(key);
  d.setDate(d.getDate() + days);
  return toKey(d);
}

function groupLabel(dateKey) {
  if (dateKey === todayKey()) return 'Hari Ini';
  if (dateKey === shiftKey(todayKey(), -1)) return 'Kemarin';
  return fmtDate(dateKey);
}

function filteredRiwayat() {
  const q = searchQuery.trim().toLowerCase();
  if (!dbReady || !OutflowDBApi) return Promise.resolve([]);

  if (!q && !activeFilterCat && !activeFilterFrom && !activeFilterTo) {
    return OutflowDBApi.getAllExpenses();
  }
  if (q) {
    return OutflowDBApi.searchExpensesByName(q);
  }
  if (activeFilterCat != null) {
    return OutflowDBApi.getExpensesByCategory(activeFilterCat);
  }
  if (activeFilterFrom || activeFilterTo) {
    return OutflowDBApi.getExpensesInRange(activeFilterFrom, activeFilterTo);
  }
  return Promise.resolve([]);
}

let riwayatRenderVersion = 0;

function renderRiwayat(stagger = false) {
  const version = ++riwayatRenderVersion;
  // ponytail: Task 2.5 async load.
  filteredRiwayat().then((items) => {
    if (version !== riwayatRenderVersion) return;
    riwayatList.textContent = '';

    const hasActiveFilter = activeFilterCat != null || activeFilterFrom || activeFilterTo;
    const badgeCount = (activeFilterCat != null ? 1 : 0) + (activeFilterFrom ? 1 : 0) + (activeFilterTo ? 1 : 0);
    filterBadge.hidden = badgeCount === 0;
    filterBadge.textContent = String(badgeCount);

    // Re-apply date filter locally after DB query (since getExpensesInRange already handled date range)
    let filtered = items;
    if (activeFilterFrom || activeFilterTo) {
      filtered = items.filter((e) => {
        if (activeFilterFrom && e.date < activeFilterFrom) return false;
        if (activeFilterTo && e.date > activeFilterTo) return false;
        return true;
      });
    }
    // If search only (no date filter), already filtered by search

    const totalExpenses = getExpSync().length;
    if (!filtered.length) {
      riwayatList.hidden = true;
      riwayatEmpty.hidden = false;
      if ((totalExpenses === null ? 0 : totalExpenses) === 0 && !searchQuery && !hasActiveFilter) {
        riwayatEmptyTitle.textContent = 'Belum ada transaksi';
        riwayatEmptyDesc.textContent = 'Tambahkan pengeluaran pertama Anda melalui tombol +.';
      } else {
        riwayatEmptyTitle.textContent = 'Tidak ada transaksi yang cocok';
        riwayatEmptyDesc.textContent = 'Coba ubah kata kunci atau filter yang dipilih.';
      }
      return;
    }
    riwayatList.hidden = false;
    riwayatEmpty.hidden = true;

    const byDate = new Map();
    for (const e of filtered) {
      if (!byDate.has(e.date)) byDate.set(e.date, []);
      byDate.get(e.date).push(e);
    }
    const dates = [...byDate.keys()].sort((a, b) => (a < b ? 1 : -1));

    for (const date of dates) {
      const group = byDate.get(date).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const subtotal = group.reduce((s, e) => s + e.amount, 0);

      const header = document.createElement('div');
      header.className = 'riwayat-group-header';
      const label = document.createElement('span');
      label.className = 'riwayat-group-label';
      label.textContent = groupLabel(date);
      const sub = document.createElement('span');
      sub.className = 'riwayat-group-subtotal';
      sub.textContent = rupiah(subtotal);
      header.append(label, sub);

      const card = document.createElement('div');
      card.className = 'riwayat-card';
      for (const e of group) {
        const cat = getCat(e.categoryId);
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'riwayat-row';
        row.dataset.expId = String(e.id);

        const badge = document.createElement('div');
        badge.className = 'breakdown-badge';
        badge.innerHTML = svgIcon(cat.icon);

        const info = document.createElement('div');
        info.className = 'riwayat-info';
        const nameEl = document.createElement('div');
        nameEl.className = 'riwayat-name';
        nameEl.textContent = e.name;
        const metaEl = document.createElement('div');
        metaEl.className = 'breakdown-meta';
        metaEl.textContent = cat ? cat.name : '';
        info.append(nameEl, metaEl);

        const amt = document.createElement('span');
        amt.className = 'riwayat-amount';
        amt.textContent = rupiah(e.amount);

        row.append(badge, info, amt);
        card.appendChild(row);
      }

      riwayatList.append(header, card);
    }
    if (stagger && !views.riwayat.hidden && !searchQuery) {
      staggerVisibleRows(riwayatList, '.riwayat-row');
    }
  });
}

function buildFilterChips() {
  filterChips.textContent = '';
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'filter-chip';
  all.setAttribute('role', 'radio');
  all.dataset.cat = 'all';
  all.textContent = 'Semua kategori';
  all.addEventListener('click', () => selectDraftCat(null));
  filterChips.appendChild(all);

  for (const cat of getCatsSync()) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'filter-chip';
    chip.setAttribute('role', 'radio');
    chip.dataset.cat = String(cat.id);
    chip.textContent = cat.name;
    chip.addEventListener('click', () => selectDraftCat(cat.id));
    filterChips.appendChild(chip);
  }
  syncDraftChips();
}

function selectDraftCat(id) {
  draftFilterCat = id;
  syncDraftChips();
}

function syncDraftChips() {
  filterChips.querySelectorAll('.filter-chip').forEach((chip) => {
    const active = draftFilterCat == null
      ? chip.dataset.cat === 'all'
      : chip.dataset.cat === String(draftFilterCat);
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-checked', String(active));
  });
}

function validateFilterDraft() {
  const from = filterDari.value;
  const to = filterSampai.value;
  const invalid = Boolean(from && to && from > to);
  btnFilterApply.disabled = invalid;
  errorFilter.hidden = !invalid;
  if (invalid) errorFilter.textContent = 'Tanggal Dari tidak boleh setelah Tanggal Sampai.';
}

function openFilter(event) {
  draftFilterCat = activeFilterCat;
  filterDari.value = activeFilterFrom;
  filterSampai.value = activeFilterTo;
  filterDari.max = todayKey();
  filterSampai.max = todayKey();
  syncDraftChips();
  validateFilterDraft();
  showSheetFromButton(sheetFilter, event.currentTarget);
}

function closeFilter() {
  sheetFilter.hidden = true;
}

btnFilter.addEventListener('click', openFilter);
sheetFilter.querySelectorAll('[data-close-filter]').forEach((el) => {
  el.addEventListener('click', closeFilter);
});

btnFilterReset.addEventListener('click', () => {
  draftFilterCat = null;
  filterDari.value = '';
  filterSampai.value = '';
  syncDraftChips();
  validateFilterDraft();
});

btnFilterApply.addEventListener('click', () => {
  if (btnFilterApply.disabled) return;
  activeFilterCat = draftFilterCat;
  activeFilterFrom = filterDari.value;
  activeFilterTo = filterSampai.value;
  closeFilter();
  renderRiwayat();
});

filterDari.addEventListener('change', validateFilterDraft);
filterSampai.addEventListener('change', validateFilterDraft);

inputCari.addEventListener('input', () => {
  searchQuery = inputCari.value;
  renderRiwayat();
});

// buildFilterChips() dan renderRiwayat() dipanggil setelah DB ready di callback.

// Modal Edit + Hapus
const modalEdit = document.getElementById('modal-edit');
const formEdit = document.getElementById('form-edit');
const editIdInput = document.getElementById('edit-id');
const editNominal = document.getElementById('edit-nominal');
const editNama = document.getElementById('edit-nama');
const editTanggal = document.getElementById('edit-tanggal');
const editKategoriGrid = document.getElementById('edit-kategori-grid');
const btnSimpanEdit = document.getElementById('btn-simpan-edit');
const btnHapusEdit = document.getElementById('btn-hapus-edit');
const errorEditNominal = document.getElementById('error-edit-nominal');
const errorEditTanggal = document.getElementById('error-edit-tanggal');
const dialogHapus = document.getElementById('dialog-hapus');

let editCategoryId = null;

function editAmountValue() {
  const digits = editNominal.value.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function validateEdit() {
  const amount = editAmountValue();
  const name = editNama.value.trim();
  const date = editTanggal.value;
  const dateOk = Boolean(date) && date <= todayKey();
  const valid = amount >= 1 && amount <= 999999999
    && name.length >= 1 && name.length <= 60
    && editCategoryId != null
    && dateOk;
  btnSimpanEdit.disabled = !valid;
  errorEditNominal.hidden = !(amount === 0 && editNominal.value);
  errorEditNominal.textContent = 'Nominal minimal Rp 1.';
  if (date && !dateOk) {
    errorEditTanggal.hidden = false;
    errorEditTanggal.textContent = 'Tanggal tidak boleh lebih dari hari ini.';
  } else {
    errorEditTanggal.hidden = true;
  }
  return valid;
}

function buildEditKategoriGrid() {
  editKategoriGrid.textContent = '';
  for (const cat of getCatsSync()) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'kategori-cell';
    cell.setAttribute('role', 'radio');
    cell.setAttribute('aria-checked', 'false');
    cell.dataset.categoryId = String(cat.id);
    cell.innerHTML = `${svgIcon(cat.icon)}<span></span>`;
    cell.querySelector('span').textContent = cat.name;
    cell.addEventListener('click', () => selectEditCategory(cat.id));
    editKategoriGrid.appendChild(cell);
  }
}

function selectEditCategory(id) {
  editCategoryId = id;
  editKategoriGrid.querySelectorAll('.kategori-cell').forEach((cell) => {
    const active = Number(cell.dataset.categoryId) === id;
    cell.classList.toggle('is-active', active);
    cell.setAttribute('aria-checked', String(active));
  });
  validateEdit();
}

function openEdit(expId) {
  const show = (exp) => {
    if (!exp) return;
    editIdInput.value = String(exp.id);
    editNominal.value = formatRibuan(String(exp.amount));
    editNama.value = exp.name;
    editTanggal.value = exp.date;
    editTanggal.max = todayKey();
    errorEditNominal.hidden = true;
    errorEditTanggal.hidden = true;
    modalEdit.hidden = false;
    modalEdit.querySelector('.modal-sheet').scrollTop = 0;
    selectEditCategory(exp.categoryId);
    validateEdit();
  };

  if (dbReady && OutflowDBApi) {
    OutflowDBApi.getExpense(expId).then(show);
  }
}

function closeEdit() {
  modalEdit.hidden = true;
}

riwayatList.addEventListener('click', (e) => {
  const row = e.target.closest('.riwayat-row');
  if (!row) return;
  openEdit(Number(row.dataset.expId));
});

modalEdit.querySelectorAll('[data-close-edit]').forEach((el) => {
  el.addEventListener('click', closeEdit);
});

editNominal.addEventListener('input', () => {
  const digits = editNominal.value.replace(/\D/g, '').slice(0, 9);
  editNominal.value = formatRibuan(digits);
  validateEdit();
});
editNama.addEventListener('input', validateEdit);
editTanggal.addEventListener('change', validateEdit);

formEdit.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateEdit()) return;

  const id = Number(editIdInput.value);
  const input = {
    name: editNama.value.trim(),
    amount: editAmountValue(),
    categoryId: editCategoryId,
    date: editTanggal.value,
  };

  if (dbReady && OutflowDBApi) {
    OutflowDBApi.updateExpense(id, input).then(() => {
      closeEdit();
      reloadCache();
      renderRiwayat();
      renderRingkasan();
    }).catch((err) => {
      alert(err.message || 'Gagal menyimpan perubahan.');
    });
  }
});

// Hapus via dialog konfirmasi
btnHapusEdit.addEventListener('click', () => {
  dialogHapus.hidden = false;
});
document.getElementById('btn-dialog-batal').addEventListener('click', () => {
  dialogHapus.hidden = true;
});
document.getElementById('btn-dialog-hapus').addEventListener('click', () => {
  const id = Number(editIdInput.value);
  if (dbReady && OutflowDBApi) {
    OutflowDBApi.deleteExpense(id).then(() => {
      dialogHapus.hidden = true;
      closeEdit();
      reloadCache();
      renderRiwayat();
      renderRingkasan();
    }).catch((err) => {
      alert(err.message || 'Gagal menghapus transaksi.');
    });
  }
});

buildEditKategoriGrid();

// Pengaturan + Kelola Kategori
const menuKelolaKategori = document.getElementById('menu-kelola-kategori');
const modalKategori = document.getElementById('modal-kategori');
const kategoriListCard = document.getElementById('kategori-list-card');
const btnTambahKategori = document.getElementById('btn-tambah-kategori');
const modalKategoriForm = document.getElementById('modal-kategori-form');
const kategoriFormTitle = document.getElementById('kategori-form-title');
const kategoriFormId = document.getElementById('kategori-form-id');
const kategoriFormNama = document.getElementById('kategori-form-nama');
const errorKategoriNama = document.getElementById('error-kategori-nama');
const kategoriIconGrid = document.getElementById('kategori-icon-grid');
const btnSimpanKategori = document.getElementById('btn-simpan-kategori');
const dialogHapusKategori = document.getElementById('dialog-hapus-kategori');
const dialogHapusKategoriTitle = document.getElementById('dialog-hapus-kategori-title');
const dialogHapusKategoriDesc = document.getElementById('dialog-hapus-kategori-desc');
const toastExport = document.getElementById('toast-export');

const ICON_CHOICES = [
  { key: 'utensils', label: 'Makan' },
  { key: 'bus', label: 'Transportasi' },
  { key: 'shopping-bag', label: 'Belanja' },
  { key: 'receipt', label: 'Tagihan' },
  { key: 'film', label: 'Hiburan' },
  { key: 'dots', label: 'Lainnya' },
];

const pencilSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
const trashSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';

let kategoriFormIcon = 'dots';
let pendingDeleteCategoryId = null;

function fallbackCategory() {
  return getFallbackCategory();
}

function sortedCategories() {
  return getCatsSync().sort((a, b) => a.sortOrder - b.sortOrder);
}

function refreshCategorySurfaces() {
  reloadCache();
  buildKategoriGrid();
  buildEditKategoriGrid();
  buildFilterChips();
  renderKategoriAdminList();
  renderRingkasan();
  renderRiwayat();
}

function renderKategoriAdminList() {
  kategoriListCard.textContent = '';
  for (const cat of sortedCategories()) {
    const row = document.createElement('div');
    row.className = 'kategori-admin-row';

    const badge = document.createElement('div');
    badge.className = 'breakdown-badge kategori-admin-badge';
    badge.innerHTML = svgIcon(cat.icon);

    const nameEl = document.createElement('span');
    nameEl.className = 'kategori-admin-name';
    nameEl.textContent = cat.name;

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'kat-action-btn kat-btn-edit';
    editBtn.setAttribute('aria-label', `Ubah ${cat.name}`);
    editBtn.innerHTML = pencilSvg;
    editBtn.addEventListener('click', () => openKategoriForm(cat.id));

    row.append(badge, nameEl, editBtn);

    if (!cat.isFallback) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'kat-action-btn kat-btn-delete';
      delBtn.setAttribute('aria-label', `Hapus ${cat.name}`);
      delBtn.innerHTML = trashSvg;
      delBtn.addEventListener('click', () => askDeleteCategory(cat.id));
      row.appendChild(delBtn);
    }

    kategoriListCard.appendChild(row);
  }
}

function buildKategoriIconGrid() {
  kategoriIconGrid.textContent = '';
  for (const choice of ICON_CHOICES) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'kategori-icon-cell';
    cell.setAttribute('role', 'radio');
    cell.setAttribute('aria-checked', 'false');
    cell.dataset.icon = choice.key;
    cell.innerHTML = `${svgIcon(choice.key)}<span></span>`;
    cell.querySelector('span').textContent = choice.label;
    cell.addEventListener('click', () => selectKategoriIcon(choice.key));
    kategoriIconGrid.appendChild(cell);
  }
  syncKategoriIconGrid();
}

function selectKategoriIcon(key) {
  kategoriFormIcon = key;
  syncKategoriIconGrid();
  validateKategoriForm();
}

function syncKategoriIconGrid() {
  kategoriIconGrid.querySelectorAll('.kategori-icon-cell').forEach((cell) => {
    const active = cell.dataset.icon === kategoriFormIcon;
    cell.classList.toggle('is-active', active);
    cell.setAttribute('aria-checked', String(active));
  });
}

function validateKategoriForm() {
  const trimmed = kategoriFormNama.value.trim();
  const editingId = kategoriFormId.value ? Number(kategoriFormId.value) : null;
  const key = nameKey(trimmed);
  const cats = getCatsSync();
  const duplicate = trimmed.length > 0 && cats.some((c) => c.nameKey === key && c.id !== editingId);
  let msg = '';
  if (duplicate) msg = 'Nama kategori sudah dipakai.';
  else if (trimmed.length === 0) msg = '';
  else if (trimmed.length > 24) msg = 'Maksimal 24 karakter.';
  errorKategoriNama.textContent = msg;
  errorKategoriNama.hidden = !msg;
  btnSimpanKategori.disabled = !(trimmed.length >= 1 && trimmed.length <= 24 && !duplicate && kategoriFormIcon);
  return !btnSimpanKategori.disabled;
}

function openKategoriForm(catId) {
  const isEdit = catId != null;
  const showCat = (cat) => {
    if (!isEdit || !cat) return;
    kategoriFormTitle.textContent = 'Ubah kategori';
    kategoriFormId.value = String(cat.id);
    kategoriFormNama.value = cat.name;
    kategoriFormIcon = cat.icon;
    modalKategoriForm.hidden = false;
    syncKategoriIconGrid();
    validateKategoriForm();
    kategoriFormNama.focus();
  };

  if (isEdit && dbReady && OutflowDBApi) {
    OutflowDBApi.getCategory(catId).then(showCat);
  } else if (isEdit) {
    const cat = getCat(catId);
    showCat(cat);
  }
  // Tambah kategori dibuka dari btnTambahKategori, bukan dari openKategoriForm(null)
  // karena handler terpisah di bawah. Jika catId null, lakukan reset form saja.
  if (!isEdit) {
    kategoriFormTitle.textContent = 'Tambah kategori';
    kategoriFormId.value = '';
    kategoriFormNama.value = '';
    kategoriFormIcon = 'dots';
    modalKategoriForm.hidden = false;
    syncKategoriIconGrid();
    validateKategoriForm();
    kategoriFormNama.focus();
  }
}

function closeKategoriForm() {
  modalKategoriForm.hidden = true;
}

document.getElementById('form-kategori').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateKategoriForm()) return;
  const trimmed = kategoriFormNama.value.trim();
  const key = nameKey(trimmed);
  const input = { name: trimmed, icon: kategoriFormIcon };

  if (dbReady && OutflowDBApi) {
    const id = kategoriFormId.value ? Number(kategoriFormId.value) : null;
    if (id) {
      OutflowDBApi.updateCategory(id, input).then(() => {
        closeKategoriForm();
        refreshCategorySurfaces();
      }).catch((err) => {
        alert(err.message || 'Gagal mengubah kategori.');
      });
    } else {
      OutflowDBApi.addCategory(input).then(() => {
        closeKategoriForm();
        refreshCategorySurfaces();
      }).catch((err) => {
        alert(err.message || 'Gagal menambah kategori.');
      });
    }
  }
});

kategoriFormNama.addEventListener('input', validateKategoriForm);

function askDeleteCategory(catId) {
  const cat = getCatsSync().find((c) => c.id === catId);
  if (!cat || cat.isFallback) return;
  if (dbReady && OutflowDBApi) {
    OutflowDBApi.getExpensesByCategory(catId).then((expenses) => {
      const count = expenses.length;
      pendingDeleteCategoryId = catId;
      dialogHapusKategoriTitle.textContent = `Hapus kategori ${cat.name}?`;
      dialogHapusKategoriDesc.textContent = `${count} transaksi akan dipindah ke Lainnya.`;
      dialogHapusKategori.hidden = false;
    });
  }
}

document.getElementById('btn-hapus-kat-batal').addEventListener('click', () => {
  dialogHapusKategori.hidden = true;
  pendingDeleteCategoryId = null;
});
document.getElementById('btn-hapus-kat-ok').addEventListener('click', () => {
  if (pendingDeleteCategoryId == null) return;
  if (dbReady && OutflowDBApi) {
    OutflowDBApi.deleteCategory(pendingDeleteCategoryId).then(() => {
      pendingDeleteCategoryId = null;
      dialogHapusKategori.hidden = true;
      refreshCategorySurfaces();
    }).catch((err) => {
      alert(err.message || 'Gagal menghapus kategori.');
    });
  }
});

menuKelolaKategori.addEventListener('click', () => {
  renderKategoriAdminList();
  modalKategori.hidden = false;
});
modalKategori.querySelectorAll('[data-close-kategori]').forEach((el) => {
  el.addEventListener('click', () => { modalKategori.hidden = true; });
});
modalKategoriForm.querySelectorAll('[data-close-kat-form]').forEach((el) => {
  el.addEventListener('click', closeKategoriForm);
});
btnTambahKategori.addEventListener('click', () => openKategoriForm(null));

// Export / Backup / Restore: jalur UI Tahap 1. File penuh Task 2.8/2.9.
let toastTimer = null;
function showToast(msg) {
  toastExport.textContent = msg;
  toastExport.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastExport.hidden = true; }, 2600);
}

const modalExportBulan = document.getElementById('modal-export-bulan');
const exportSelectYear = document.getElementById('export-select-year');
const exportSelectMonth = document.getElementById('export-select-month');

function openExportModal() {
  const now = parseDate(todayKey());
  exportSelectYear.value = String(now.getFullYear());
  exportSelectMonth.value = String(now.getMonth() + 1);
  modalExportBulan.hidden = false;
}

function closeExportModal() {
  modalExportBulan.hidden = true;
}

document.getElementById('menu-export-csv').addEventListener('click', () => {
  openExportModal();
});

modalExportBulan.querySelectorAll('[data-close-export-bulan]').forEach((el) => {
  el.addEventListener('click', closeExportModal);
});
document.getElementById('btn-export-bulan-batal').addEventListener('click', closeExportModal);
document.getElementById('btn-export-bulan-ok').addEventListener('click', () => {
  closeExportModal();
  doExportCSV();
});

async function doExportCSV() {
  const year = exportSelectYear.value;
  const month = exportSelectMonth.value.padStart(2, '0');
  const startDate = `${year}-${month}-01`;
  const endDate = `${year}-${month}-31`;

  if (!dbReady || !OutflowDBApi) {
    showToast('Belum ada data untuk diexport');
    return;
  }

  try {
    const rows = await OutflowDBApi.getExpensesInRange(startDate, endDate);
    if (!rows.length) {
      showToast('Belum ada data untuk diexport');
      return;
    }

    const escapeCsv = (val) => {
      const str = String(val || '').trim();
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const header = 'Tanggal,Nama Pengeluaran,Kategori,Nominal';
    const lines = [header];

    // Urut terlama dulu (Bab 6.R)
    const sorted = [...rows].sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const exp of sorted) {
      const cat = getCat(exp.categoryId);
      const catName = cat ? cat.name : '';
      lines.push([exp.date, escapeCsv(exp.name), escapeCsv(catName), exp.amount].join(','));
    }

    const csv = '﻿' + lines.join('\n');
    const filename = `outflow-${year}${month}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });

    // Web Share API (iOS preferred)
    if (navigator.share && typeof navigator.share === 'function') {
      navigator.share({
        files: [new File([blob], filename, { type: 'text/csv' })],
      }).catch(() => {
        // Fallback: download link
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast('CSV diunduh');
      });
    } else {
      // Fallback: download link
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      showToast('CSV diunduh');
    }
  } catch (err) {
    showToast('Gagal export CSV: ' + (err.message || 'error'));
  }
}
document.getElementById('menu-backup').addEventListener('click', () => {
  doBackup();
});
document.getElementById('menu-restore').addEventListener('click', () => {
  document.getElementById('dialog-restore').hidden = false;
});
document.getElementById('btn-restore-batal').addEventListener('click', () => {
  document.getElementById('dialog-restore').hidden = true;
});
document.getElementById('btn-restore-ok').addEventListener('click', () => {
  document.getElementById('dialog-restore').hidden = true;
  document.getElementById('input-restore-file').click();
});
document.getElementById('input-restore-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) doRestore(file);
});

async function doBackup() {
  if (!dbReady || !OutflowDBApi) {
    showToast('Belum ada data untuk dibackup');
    return;
  }

  try {
    const [categories, expenses] = await Promise.all([
      OutflowDBApi.getAllCategories(),
      OutflowDBApi.getAllExpenses()
    ]);

    const backup = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      categories,
      expenses
    };

    const json = JSON.stringify(backup, null, 2);
    const timestamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const filename = `outflow-backup-${timestamp}.json`;
    const blob = new Blob([json], { type: 'application/json' });

    // Web Share API (iOS preferred)
    if (navigator.share && typeof navigator.share === 'function') {
      navigator.share({
        files: [new File([blob], filename, { type: 'application/json' })],
      }).catch(() => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Backup diunduh');
      });
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup diunduh');
    }
  } catch (err) {
    showToast('Gagal backup: ' + (err.message || 'error'));
  }
}

async function doRestore(file) {
  if (!dbReady || !OutflowDBApi) {
    showToast('Database belum siap');
    return;
  }

  try {
    const text = await file.text();
    const data = JSON.parse(text);

    // Validasi struktur
    if (typeof data !== 'object' || !data.version || !data.exportedAt || !Array.isArray(data.categories) || !Array.isArray(data.expenses)) {
      throw new Error('File cadangan tidak valid');
    }

    // Validasi version
    if (data.version !== '1.0.0') {
      throw new Error('Versi file cadangan tidak didukung');
    }

    // Validasi setiap kategori
    const validIcons = ['utensils', 'bus', 'shopping-bag', 'receipt', 'film', 'dots'];
    const cats = data.categories;
    for (const cat of cats) {
      if (typeof cat.name !== 'string' || cat.name.trim().length < 1 || cat.name.trim().length > 24) {
        throw new Error('Nama kategori tidak valid');
      }
      if (!validIcons.includes(cat.icon)) {
        throw new Error('Ikon kategori tidak valid');
      }
      if (typeof cat.isFallback !== 'boolean' || typeof cat.sortOrder !== 'number') {
        throw new Error('Struktur kategori tidak valid');
      }
    }

    // Validasi setiap transaksi
    const exp = data.expenses;
    for (const e of exp) {
      if (typeof e.name !== 'string' || e.name.trim().length < 1 || e.name.trim().length > 60) {
        throw new Error('Nama pengeluaran tidak valid');
      }
      if (!Number.isInteger(e.amount) || e.amount < 1 || e.amount > 999999999) {
        throw new Error('Nominal tidak valid');
      }
      if (typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || e.date > todayKey()) {
        throw new Error('Tanggal tidak valid');
      }
      if (!Number.isInteger(e.categoryId)) {
        throw new Error('Kategori ID tidak valid');
      }
      // Cek categoryId ada di categories
      const hasCat = cats.some((c) => c.id === e.categoryId);
      if (!hasCat) {
        throw new Error('Kategori ID pada transaksi tidak ditemukan di daftar kategori');
      }
    }

    // Cek fallback category ada
    const fallback = cats.find((c) => c.isFallback);
    if (!fallback) {
      throw new Error('Kategori Lainnya tidak ditemukan');
    }

    // Semua valid, replace data dalam satu transaksi
    await db.transaction('rw', db.categories, db.expenses, async () => {
      await db.categories.clear();
      await db.expenses.clear();

      const now = new Date().toISOString();
      await db.categories.bulkAdd(cats.map((c) => ({
        ...c,
        nameKey: c.name.trim().toLowerCase(),
        createdAt: now
      })));

      await db.expenses.bulkAdd(exp.map((e) => ({
        name: e.name.trim(),
        nameKey: e.name.trim().toLowerCase(),
        amount: e.amount,
        categoryId: e.categoryId,
        date: e.date,
        createdAt: e.createdAt || now,
        updatedAt: e.updatedAt || now
      })));
    });

    reloadCache();
    renderRingkasan();
    renderRiwayat();
    refreshCategorySurfaces();
    switchTab('ringkasan');
    showToast('Data berhasil dipulihkan');
  } catch (err) {
    showToast('File cadangan tidak valid');
  }
}

buildKategoriIconGrid();
renderKategoriAdminList();
