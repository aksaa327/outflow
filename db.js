'use strict';

// OutflowDB: skema + seed (Task 2.1), CRUD + validasi Bab 6 (Task 2.2).
const db = new Dexie('OutflowDB');

db.version(1).stores({
  categories: '++id, &nameKey, sortOrder, isFallback',
  expenses: '++id, date, nameKey, categoryId, createdAt',
});

const SEED_CATEGORIES = [
  { name: 'Makan & Minum', icon: 'utensils', isFallback: false, sortOrder: 1 },
  { name: 'Transportasi', icon: 'bus', isFallback: false, sortOrder: 2 },
  { name: 'Belanja', icon: 'shopping-bag', isFallback: false, sortOrder: 3 },
  { name: 'Tagihan', icon: 'receipt', isFallback: false, sortOrder: 4 },
  { name: 'Hiburan', icon: 'film', isFallback: false, sortOrder: 5 },
  { name: 'Lainnya', icon: 'dots', isFallback: true, sortOrder: 6 },
];

const CATEGORY_ICONS = ['utensils', 'bus', 'shopping-bag', 'receipt', 'film', 'dots'];

function seedCategoriesIfEmpty() {
  return db.categories.count().then((count) => {
    if (count > 0) return;
    const now = new Date().toISOString();
    return db.categories.bulkAdd(SEED_CATEGORIES.map((c) => ({
      ...c,
      nameKey: c.name.trim().toLowerCase(),
      createdAt: now,
    })));
  });
}

// ponytail: persist() minta izin browser; gagal senyap, upgrade path = abaikan (Safari beri best-effort).
if (navigator.storage && typeof navigator.storage.persist === 'function') {
  navigator.storage.persist().catch(() => {});
}

window.OutflowDB = db;
window.OutflowDBReady = db.open()
  .then(seedCategoriesIfEmpty)
  .then(() => db);

// --- Validasi Bab 6 + ATURAN DATA BERSAMA ---
// Teks selalu dipotong (trim) di sini, satu-satunya pintu tulis ke DB.
// nameKey = trim + lowercase, dipakai unik kategori, saran & pengelompokan nama.

const toNameKey = (name) => String(name ?? '').trim().toLowerCase();

function todayKeyLocal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function isValidDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// amount: bilangan bulat Rupiah 1..999999999. String digit ("18000"/"18.000") diterima, dibersihkan ke angka.
function normalizeAmount(value) {
  const n = typeof value === 'string' ? Number(value.replace(/\D/g, '')) : value;
  return Number.isInteger(n) && n >= 1 && n <= 999999999 ? n : null;
}

// name 1..maxLen setelah trim. null bila tidak valid.
function normalizeName(value, maxLen) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= maxLen ? trimmed : null;
}

function validateExpenseInput(input) {
  const amount = normalizeAmount(input && input.amount);
  const name = normalizeName(input && input.name, 60);
  const date = input && input.date;
  if (amount == null) throw new Error('Nominal harus bilangan bulat antara Rp 1 dan Rp 999.999.999.');
  if (name == null) throw new Error('Nama pengeluaran wajib diisi, maksimal 60 karakter.');
  if (!isValidDateKey(date) || date > todayKeyLocal()) throw new Error('Tanggal tidak boleh lebih dari hari ini.');
  const categoryId = input && input.categoryId;
  if (!Number.isInteger(categoryId) || categoryId < 1) throw new Error('Kategori wajib dipilih.');
  return { name, nameKey: toNameKey(name), amount, date, categoryId };
}

function validateCategoryInput(input) {
  const name = normalizeName(input && input.name, 24);
  if (name == null) throw new Error('Nama kategori wajib diisi, maksimal 24 karakter.');
  const icon = input && input.icon;
  if (!CATEGORY_ICONS.includes(icon)) throw new Error('Ikon kategori tidak dikenal.');
  return { name, nameKey: toNameKey(name), icon };
}

async function assertCategoryExists(categoryId) {
  if ((await db.categories.get(categoryId)) == null) throw new Error('Kategori tidak ditemukan.');
}

async function assertCategoryNameUnique(nameKeyValue, excludeId) {
  const found = await db.categories.where('nameKey').equals(nameKeyValue).first();
  if (found && found.id !== excludeId) throw new Error('Nama kategori sudah dipakai.');
}

// --- Baca ---

function getAllCategories() {
  return db.categories.orderBy('sortOrder').toArray();
}

function getCategory(id) {
  return db.categories.get(id);
}

function getFallbackCategory() {
  // ponytail: boolean bukan kunci IndexedDB valid, IDBKeyRange.bound(true) melempar DataError. Filter di memori; kategori sedikit.
  return db.categories.filter((c) => c.isFallback).first();
}

function getAllExpenses() {
  return db.expenses.toArray();
}

function getExpense(id) {
  return db.expenses.get(id);
}

// Urut tanggal terbaru dulu, lalu createdAt terbaru (pola Riwayat Bab 6.J).
function getExpensesInRange(from, to) {
  let query = db.expenses;
  if (from && to) query = query.where('date').between(from, to, true, true);
  else if (from) query = query.where('date').aboveOrEqual(from);
  else if (to) query = query.where('date').belowOrEqual(to);
  return query.toArray().then((rows) => rows.sort((a, b) =>
    (a.date === b.date
      ? (a.createdAt < b.createdAt ? 1 : -1)
      : (a.date < b.date ? 1 : -1))));
}

function getExpensesByCategory(categoryId) {
  return db.expenses.where('categoryId').equals(categoryId).toArray();
}

// Saran nama (Bab 6.A): mengandung teks (case-insensitive via nameKey), maks 5, terbaru dulu.
// Teks & kategori dari transaksi terbaru per nameKey — dihitung di app.js Task 2.3 dari hasil ini.
function searchExpensesByName(text) {
  const q = toNameKey(text);
  if (!q) return Promise.resolve([]);
  return db.expenses.toArray().then((rows) => rows
    .filter((e) => e.nameKey.includes(q))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
}

// --- Tulis expenses ---

async function addExpense(input) {
  const data = validateExpenseInput(input);
  await assertCategoryExists(data.categoryId);
  const now = new Date().toISOString();
  const id = await db.expenses.add({ ...data, createdAt: now, updatedAt: now });
  return db.expenses.get(id);
}

async function updateExpense(id, input) {
  const data = validateExpenseInput(input);
  await assertCategoryExists(data.categoryId);
  const existing = await db.expenses.get(id);
  if (!existing) throw new Error('Transaksi tidak ditemukan.');
  const updatedAt = new Date().toISOString();
  await db.expenses.update(id, { ...data, updatedAt });
  return db.expenses.get(id);
}

async function deleteExpense(id) {
  return db.expenses.delete(id);
}

// --- Tulis categories ---

async function addCategory(input) {
  const data = validateCategoryInput(input);
  await assertCategoryNameUnique(data.nameKey, null);
  const now = new Date().toISOString();
  const last = await db.categories.orderBy('sortOrder').last();
  const id = await db.categories.add({
    ...data, isFallback: false, sortOrder: (last ? last.sortOrder : 0) + 1, createdAt: now,
  });
  return db.categories.get(id);
}

async function updateCategory(id, input) {
  const data = validateCategoryInput(input);
  const existing = await db.categories.get(id);
  if (!existing) throw new Error('Kategori tidak ditemukan.');
  await assertCategoryNameUnique(data.nameKey, id);
  await db.categories.update(id, { name: data.name, nameKey: data.nameKey, icon: data.icon });
  return db.categories.get(id);
}

// Hapus kategori: transaksi pindah ke Lainnya dalam satu transaksi DB (Bab 6.Q). Lainnya tak bisa dihapus.
async function deleteCategory(id) {
  const category = await db.categories.get(id);
  if (!category) throw new Error('Kategori tidak ditemukan.');
  if (category.isFallback) throw new Error('Kategori Lainnya tidak bisa dihapus.');
  const fallback = await getFallbackCategory();
  if (!fallback) throw new Error('Kategori Lainnya tidak ditemukan.');
  await db.transaction('rw', db.categories, db.expenses, async () => {
    await db.expenses.where('categoryId').equals(id).modify({ categoryId: fallback.id });
    await db.categories.delete(id);
  });
}

window.OutflowDBApi = {
  toNameKey,
  todayKey: todayKeyLocal,
  validateExpenseInput,
  validateCategoryInput,
  getAllCategories,
  getCategory,
  getFallbackCategory,
  getAllExpenses,
  getExpense,
  getExpensesInRange,
  getExpensesByCategory,
  searchExpensesByName,
  addExpense,
  updateExpense,
  deleteExpense,
  addCategory,
  updateCategory,
  deleteCategory,
};
