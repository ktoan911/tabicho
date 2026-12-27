// Thống kê trên ảnh chụp dữ liệu (snapshot) — thuần tính toán, không đụng tới DOM hay IndexedDB.
//
// snapshot = { places, visits, items, books, fortunes, charms, trips, expenses, progress, meta }

import { yearOf } from './dates.js';
import { pref } from '../data/prefectures.js';
import { spendEntries } from './money.js';
import { EXPENSE_TYPES } from '../models.js';

/** Nơi đã ghé từ hai lần trở lên trong một khoảng ("" là mọi lúc), nhiều nhất trước. */
export function repeatedPlaces(db, prefix = '') {
  return [...buildIndex(db).visitsByPlace.entries()].map(([id, visits]) => {
    const count = visits.filter((v) => (v.date || '').startsWith(prefix)).length;
    return { place: db.places.find((p) => p.id === id), count, all: visits.length, last: visits[visits.length - 1].date };
  }).filter((x) => x.count > 1).sort((a, b) => b.count - a.count || a.place.name.localeCompare(b.place.name, 'ja'));
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const inYear = (date, year) => !year || yearOf(date) === year;

/** Gom dữ liệu thành các chỉ mục dùng lại nhiều lần. */
export function buildIndex(db) {
  const placeById = new Map(db.places.map((p) => [p.id, p]));
  const visitsByPlace = new Map();
  for (const v of db.visits) {
    if (!placeById.has(v.placeId)) continue;
    if (!visitsByPlace.has(v.placeId)) visitsByPlace.set(v.placeId, []);
    visitsByPlace.get(v.placeId).push(v);
  }
  for (const list of visitsByPlace.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const itemsByPlace = new Map();
  for (const it of db.items) {
    if (!it.placeId) continue;
    if (!itemsByPlace.has(it.placeId)) itemsByPlace.set(it.placeId, []);
    itemsByPlace.get(it.placeId).push(it);
  }
  return {
    placeById,
    visitsByPlace,
    itemsByPlace,
    visited: (placeId) => visitsByPlace.has(placeId),
    firstVisit: (placeId) => visitsByPlace.get(placeId)?.[0]?.date || null,
    lastVisit: (placeId) => {
      const l = visitsByPlace.get(placeId);
      return l ? l[l.length - 1].date : null;
    },
    visitCount: (placeId) => visitsByPlace.get(placeId)?.length || 0,
  };
}

/** Các năm có dữ liệu, mới nhất trước. */
export function yearsWithData(db) {
  const years = new Set();
  for (const v of db.visits) if (v.date) years.add(yearOf(v.date));
  for (const it of db.items) if (it.date) years.add(yearOf(it.date));
  return [...years].sort((a, b) => b - a);
}

/** Con số tổng quát (lọc theo năm nếu có). */
export function totals(db, year = null) {
  const idx = buildIndex(db);
  const visits = db.visits.filter((v) => idx.placeById.has(v.placeId) && inYear(v.date, year));
  const placeIds = new Set(visits.map((v) => v.placeId));
  const prefs = new Set();
  for (const id of placeIds) {
    const p = idx.placeById.get(id);
    if (p.pref) prefs.add(p.pref);
  }
  const items = db.items.filter((it) => inYear(it.date, year));
  return {
    places: placeIds.size,
    visits: visits.length,
    prefs: prefs.size,
    goshuin: items.filter((it) => it.kind === 'goshuin').length,
    otherItems: items.filter((it) => it.kind !== 'goshuin').length,
    wishlist: year ? null : db.places.filter((p) => p.wish).length,
    spend: spend(db, year).total,
  };
}

/** Theo tỉnh: số địa điểm đã đến, lượt ghé, goshuin. Trả về Map(mã tỉnh → {...}). */
export function byPrefecture(db, year = null) {
  const idx = buildIndex(db);
  const map = new Map();
  const row = (code) => {
    if (!map.has(code)) map.set(code, { code, places: 0, visits: 0, goshuin: 0, first: null });
    return map.get(code);
  };
  for (const p of db.places) {
    if (!p.pref || !pref(p.pref)) continue;
    const visits = (idx.visitsByPlace.get(p.id) || []).filter((v) => inYear(v.date, year));
    if (!visits.length) continue;
    const r = row(p.pref);
    r.places++;
    r.visits += visits.length;
    if (!r.first || visits[0].date < r.first) r.first = visits[0].date;
  }
  for (const it of db.items) {
    if (it.kind !== 'goshuin' || !inYear(it.date, year)) continue;
    const p = it.placeId ? idx.placeById.get(it.placeId) : null;
    if (p?.pref && pref(p.pref)) row(p.pref).goshuin++;
  }
  return map;
}

/** Mức tô màu cho bản đồ 47 tỉnh: 0 chưa đến, 1: 1–2 nơi, 2: 3–5, 3: 6–10, 4: từ 11 nơi. */
export function prefLevel(placeCount, marked = false) {
  if (placeCount >= 11) return 4;
  if (placeCount >= 6) return 3;
  if (placeCount >= 3) return 2;
  if (placeCount >= 1 || marked) return 1;
  return 0;
}

export const PREF_LEVELS = ['Chưa đến', '1–2 nơi', '3–5 nơi', '6–10 nơi', 'Từ 11 nơi'];

/** Tập mã tỉnh đã đặt chân: có địa điểm đã ghé hoặc được đánh dấu tay trong meta.prefMarks. */
export function visitedPrefs(db) {
  const set = new Set(byPrefecture(db).keys());
  for (const code of db.meta?.prefMarks || []) if (pref(code)) set.add(Number(code));
  return set;
}

/** Chi tiêu theo nhóm. */
export function spend(db, year = null) {
  const rows = [
    { id: 'goshuin', label: 'Goshuin', value: 0 },
    { id: 'collection', label: 'Sưu tập khác', value: 0 },
    { id: 'admission', label: 'Chi phí tại điểm tham quan', value: 0 },
    { id: 'charms', label: 'Omamori', value: 0 },
    { id: 'foods', label: 'Món ăn đã ghi', value: 0 },
    { id: 'rides', label: 'Vé tàu đã ghi', value: 0 },
    ...EXPENSE_TYPES.map((t) => ({ id: `trip:${t.id}`, label: `Chuyến đi: ${t.vi.toLowerCase()}`, value: 0 })),
  ];
  const get = (id) => rows.find((r) => r.id === id);
  for (const it of db.items) if (inYear(it.date, year)) get(it.kind === 'goshuin' ? 'goshuin' : 'collection').value += num(it.fee);
  for (const v of db.visits) if (inYear(v.date, year)) get('admission').value += num(v.cost);
  for (const c of db.charms || []) if (inYear(c.date, year)) get('charms').value += num(c.price);
  for (const f of db.foods || []) if (!f.wish && inYear(f.date, year)) get('foods').value += num(f.price);
  for (const r of db.rides || []) if (inYear(r.date, year)) get('rides').value += num(r.fare);
  for (const e of db.expenses || []) {
    if (!inYear(e.date, year)) continue;
    (get(`trip:${e.type}`) || get('trip:other')).value += num(e.amount);
  }
  const nonZero = rows.filter((r) => r.value > 0);
  return { rows: nonZero, total: rows.reduce((n, r) => n + r.value, 0) };
}

/**
 * Tổng kết một năm ("2026") hoặc một tháng ("2026-12").
 */
export function periodReview(db, period) {
  const idx = buildIndex(db);
  const inside = (d) => !!d && d.startsWith(period);
  const monthly = period.length > 4;
  const visits = db.visits.filter((v) => inside(v.date) && idx.placeById.has(v.placeId)).sort((a, b) => a.date.localeCompare(b.date));
  const placeIds = [...new Set(visits.map((v) => v.placeId))];
  const goshuin = db.items.filter((it) => it.kind === 'goshuin' && inside(it.date)).sort((a, b) => a.date.localeCompare(b.date));
  const firstByPref = new Map();
  for (const p of db.places) {
    const first = idx.firstVisit(p.id);
    if (first && pref(p.pref) && (!firstByPref.has(p.pref) || first < firstByPref.get(p.pref))) firstByPref.set(p.pref, first);
  }
  const slots = monthly ? new Date(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0).getDate() : 12;
  const chart = Array.from({ length: slots }, (_, i) => {
    const key = `${period}-${String(i + 1).padStart(2, '0')}`;
    return { key, no: i + 1, visits: visits.filter((v) => v.date.startsWith(key)).length };
  });
  const foods = (db.foods || []).filter((f) => !f.wish && inside(f.date));
  const score = (f) => (f.best ? 10 : 0) + (Number(f.taste) || 0);
  return {
    period,
    label: monthly ? `tháng ${Number(period.slice(5, 7))}/${period.slice(0, 4)}` : `năm ${period}`,
    visits: visits.length,
    visitList: visits.map((visit) => ({ visit, place: idx.placeById.get(visit.placeId) })),
    places: placeIds.length,
    days: new Set(visits.map((v) => v.date)).size,
    newPlaces: placeIds.filter((id) => inside(idx.firstVisit(id))).map((id) => idx.placeById.get(id)),
    prefs: [...new Set(placeIds.map((id) => idx.placeById.get(id).pref).filter((c) => pref(c)))],
    newPrefs: [...firstByPref.entries()].filter(([, d]) => inside(d)).map(([code]) => code).sort((a, b) => a - b),
    goshuin: goshuin.length,
    goshuinItems: goshuin,
    repeated: repeatedPlaces(db, period).filter((x) => x.count > 1),
    bestRated: placeIds.map((id) => idx.placeById.get(id)).filter((p) => p.rating >= 4).sort((a, b) => b.rating - a.rating).slice(0, 5),
    foods: foods.length,
    bestFoods: foods.filter((f) => score(f) >= 4).sort((a, b) => score(b) - score(a)).slice(0, 5),
    diaries: (db.diaries || []).filter((d) => inside(d.date)),
    trips: (db.trips || []).filter((t) => (t.startDate || '').slice(0, period.length) <= period && (t.endDate || t.startDate || '').slice(0, period.length) >= period),
    spend: spendEntries(db).filter((e) => inside(e.date)).reduce((n, e) => n + e.amount, 0),
    chart,
  };
}

/** Chuỗi theo năm: lượt ghé, địa điểm mới, goshuin, chi tiêu. */
export function byYear(db) {
  const idx = buildIndex(db);
  const map = new Map();
  const row = (y) => {
    if (!map.has(y)) map.set(y, { year: y, visits: 0, newPlaces: 0, goshuin: 0, spend: 0 });
    return map.get(y);
  };
  for (const v of db.visits) if (v.date && idx.placeById.has(v.placeId)) row(yearOf(v.date)).visits++;
  for (const p of db.places) {
    const first = idx.firstVisit(p.id);
    if (first) row(yearOf(first)).newPlaces++;
  }
  for (const it of db.items) if (it.date && it.kind === 'goshuin') row(yearOf(it.date)).goshuin++;
  for (const y of map.keys()) row(y).spend = spend(db, y).total;
  const years = [...map.keys()].sort((a, b) => a - b);
  if (!years.length) return [];
  const out = [];
  for (let y = years[0]; y <= years[years.length - 1]; y++) out.push(map.get(y) || { year: y, visits: 0, newPlaces: 0, goshuin: 0, spend: 0 });
  return out;
}
