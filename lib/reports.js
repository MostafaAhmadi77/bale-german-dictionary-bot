// گزارش «معنی اشتباهه» از اپ/وب 33Bayan — ذخیره در همان KV.
// هر معنی یک رکورد دارد (کلید = کلمه + شماره‌ی معنی)؛ گزارش‌های تکراری فقط شمارنده را بالا می‌برند.
// {key, word, index, fa, de, notes[], count, firstTs, lastTs, status: 'new'|'fixed'|'ignored'}

import { kv } from './store.js';

const IDS_KEY = 'rep:ids';
const itemKey = (key) => `rep:${key}`;
export const reportKey = (word, index) => `${String(word).trim().toLowerCase()}|${Number(index) || 0}`;

export async function addReport({ word, index, fa, de, note }) {
  const key = reportKey(word, index);
  const now = Date.now();
  const old = await kv.getJSON(itemKey(key)).catch(() => null);
  const item = old || { key, word: String(word).trim(), index: Number(index) || 0, notes: [], count: 0, firstTs: now, status: 'new' };
  item.fa = String(fa || item.fa || '').slice(0, 300);
  if (de) item.de = String(de).slice(0, 300);
  if (note) item.notes = [String(note).slice(0, 300), ...(item.notes || [])].slice(0, 10);
  item.count = (item.count || 0) + 1;
  item.lastTs = now;
  if (item.status !== 'new' && old) item.status = 'new'; // گزارش تازه روی معنیِ بسته‌شده دوباره بازش می‌کند
  await kv.setJSON(itemKey(key), item);
  const ids = (await kv.getJSON(IDS_KEY).catch(() => null)) || [];
  const next = [key, ...ids.filter((k) => k !== key)].slice(0, 500);
  await kv.setJSON(IDS_KEY, next);
  return { item, isNew: !old };
}

export async function listReports({ status, limit = 100 } = {}) {
  const ids = (await kv.getJSON(IDS_KEY).catch(() => null)) || [];
  const out = [];
  for (const k of ids) {
    if (out.length >= limit) break;
    const it = await kv.getJSON(itemKey(k)).catch(() => null);
    if (it && (!status || it.status === status)) out.push(it);
  }
  return out;
}

export async function setReportStatus(key, status) {
  const it = await kv.getJSON(itemKey(key)).catch(() => null);
  if (!it) return null;
  it.status = status;
  it.doneTs = Date.now();
  await kv.setJSON(itemKey(key), it);
  return it;
}
