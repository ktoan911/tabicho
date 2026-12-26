// Thống kê trên ảnh chụp dữ liệu (snapshot) — thuần tính toán, không đụng tới DOM hay IndexedDB.
//
// snapshot = { places, visits, items, books, fortunes, charms, trips, expenses, progress, meta }

import { yearOf, monthOf, monthDay } from './dates.js';
import { pref, PREFS } from '../data/prefectures.js';
import { category, CATEGORIES, EXPENSE_TYPES } from '../models.js';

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

/** 12 tháng của một năm. */
export function byMonth(db, year) {
  const idx = buildIndex(db);
  const rows = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, visits: 0, goshuin: 0 }));
  for (const v of db.visits) if (v.date && yearOf(v.date) === year && idx.placeById.has(v.placeId)) rows[monthOf(v.date) - 1].visits++;
  for (const it of db.items) if (it.date && yearOf(it.date) === year && it.kind === 'goshuin') rows[monthOf(it.date) - 1].goshuin++;
  return rows;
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

/** Theo loại địa điểm (số địa điểm đã đến). */
export function byCategory(db, year = null) {
  const idx = buildIndex(db);
  const counts = new Map(CATEGORIES.map((c) => [c.id, 0]));
  for (const p of db.places) {
    const visits = (idx.visitsByPlace.get(p.id) || []).filter((v) => inYear(v.date, year));
    if (visits.length) counts.set(category(p.category).id, counts.get(category(p.category).id) + 1);
  }
  return CATEGORIES.map((c) => ({ id: c.id, label: c.vi, glyph: c.glyph, value: counts.get(c.id) })).filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
}

/** Tỉ lệ chùa / đền: theo địa điểm đã đến và theo goshuin. */
export function faithSplit(db, year = null) {
  const idx = buildIndex(db);
  const out = { templePlaces: 0, shrinePlaces: 0, templeGoshuin: 0, shrineGoshuin: 0, otherGoshuin: 0 };
  for (const p of db.places) {
    if (p.category !== 'temple' && p.category !== 'shrine') continue;
    const visits = (idx.visitsByPlace.get(p.id) || []).filter((v) => inYear(v.date, year));
    if (!visits.length) continue;
    if (p.category === 'temple') out.templePlaces++;
    else out.shrinePlaces++;
  }
  for (const it of db.items) {
    if (it.kind !== 'goshuin' || !inYear(it.date, year)) continue;
    const cat = it.placeId ? idx.placeById.get(it.placeId)?.category : null;
    if (cat === 'temple') out.templeGoshuin++;
    else if (cat === 'shrine') out.shrineGoshuin++;
    else out.otherGoshuin++;
  }
  return out;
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

/** "Ngày này năm xưa": lượt ghé và vật sưu tầm cùng ngày-tháng ở các năm trước. */
export function onThisDay(db, date) {
  const idx = buildIndex(db);
  const md = monthDay(date);
  const thisYear = yearOf(date);
  const byYearMap = new Map();
  const row = (y) => {
    if (!byYearMap.has(y)) byYearMap.set(y, { year: y, yearsAgo: thisYear - y, visits: [], items: [] });
    return byYearMap.get(y);
  };
  for (const v of db.visits) {
    if (v.date && monthDay(v.date) === md && yearOf(v.date) < thisYear && idx.placeById.has(v.placeId)) {
      row(yearOf(v.date)).visits.push({ visit: v, place: idx.placeById.get(v.placeId) });
    }
  }
  for (const it of db.items) {
    if (it.date && monthDay(it.date) === md && yearOf(it.date) < thisYear) row(yearOf(it.date)).items.push(it);
  }
  return [...byYearMap.values()].sort((a, b) => b.year - a.year);
}

/** Dữ liệu cho màn "Tổng kết năm". */
export function yearReview(db, year) {
  const idx = buildIndex(db);
  const visits = db.visits.filter((v) => v.date && yearOf(v.date) === year && idx.placeById.has(v.placeId))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const items = db.items.filter((it) => it.date && yearOf(it.date) === year).sort((a, b) => (a.date < b.date ? -1 : 1));
  const goshuin = items.filter((it) => it.kind === 'goshuin');

  const placeCounts = new Map();
  for (const v of visits) placeCounts.set(v.placeId, (placeCounts.get(v.placeId) || 0) + 1);
  const newPlaces = db.places.filter((p) => {
    const first = idx.firstVisit(p.id);
    return first && yearOf(first) === year;
  });

  // Tỉnh lần đầu đặt chân trong năm này
  const firstByPref = new Map();
  for (const p of db.places) {
    const first = idx.firstVisit(p.id);
    if (!first || !p.pref || !pref(p.pref)) continue;
    if (!firstByPref.has(p.pref) || first < firstByPref.get(p.pref)) firstByPref.set(p.pref, first);
  }
  const prefsThisYear = new Set();
  for (const id of placeCounts.keys()) {
    const p = idx.placeById.get(id);
    if (p.pref && pref(p.pref)) prefsThisYear.add(p.pref);
  }
  const newPrefs = [...firstByPref.entries()].filter(([, d]) => yearOf(d) === year).map(([code]) => code)
    .sort((a, b) => a - b);

  const months = byMonth(db, year);
  const busiest = months.reduce((best, m) => (m.visits > (best?.visits || 0) ? m : best), null);

  const companions = new Map();
  for (const v of visits) {
    for (const name of String(v.companions || '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean)) {
      companions.set(name, (companions.get(name) || 0) + 1);
    }
  }

  const topPlaces = [...placeCounts.entries()].map(([id, count]) => ({ place: idx.placeById.get(id), count }))
    .sort((a, b) => b.count - a.count || (b.place.rating || 0) - (a.place.rating || 0)).slice(0, 5);
  const bestRated = [...placeCounts.keys()].map((id) => idx.placeById.get(id)).filter((p) => p.rating >= 4)
    .sort((a, b) => b.rating - a.rating).slice(0, 5);

  const days = new Set(visits.map((v) => v.date));
  return {
    year,
    visits: visits.length,
    places: placeCounts.size,
    days: days.size,
    newPlaces: newPlaces.length,
    prefs: prefsThisYear.size,
    newPrefs,
    goshuin: goshuin.length,
    goshuinItems: goshuin,
    otherItems: items.length - goshuin.length,
    limited: goshuin.filter((g) => g.limited).length,
    busiestMonth: busiest && busiest.visits ? busiest : null,
    months,
    companions: [...companions.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    topPlaces,
    bestRated,
    firstVisit: visits[0] ? { visit: visits[0], place: idx.placeById.get(visits[0].placeId) } : null,
    lastVisit: visits.length ? { visit: visits[visits.length - 1], place: idx.placeById.get(visits[visits.length - 1].placeId) } : null,
    faith: faithSplit(db, year),
    categories: byCategory(db, year),
    spend: spend(db, year),
    trips: (db.trips || []).filter((t) => t.startDate && yearOf(t.startDate) === year),
    fortunes: (db.fortunes || []).filter((f) => f.date && yearOf(f.date) === year),
    allPrefCount: PREFS.length,
  };
}

/** Thống kê theo vùng: đã đến bao nhiêu tỉnh trong mỗi vùng. */
export function regionCoverage(db) {
  const done = visitedPrefs(db);
  const map = new Map();
  for (const p of PREFS) {
    if (!map.has(p.region)) map.set(p.region, { region: p.region, total: 0, done: 0 });
    const r = map.get(p.region);
    r.total++;
    if (done.has(p.code)) r.done++;
  }
  return [...map.values()];
}
