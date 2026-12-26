// Trò chơi hoá: EXP, cấp độ, chuỗi tuần, nhiệm vụ tuần, bingo, danh hiệu.
// Mọi thứ đều tính lại từ dữ liệu đã ghi, không lưu điểm riêng: sửa hay xoá ghi chép thì điểm đổi theo.

import { addDays, toDate, ymd, diffDays } from './dates.js';
import { category } from '../models.js';
import { windowFor, inWindow } from './seasons.js';

export const EXP = { visit: 10, newPlace: 40, newPref: 200, item: 20, station: 15, photo: 2, photoCap: 10, food: 10, specialty: 10, ride: 5, trip: 100, quest: 30 };

/** Hạng theo loại tàu: càng lên cấp tàu càng nhanh. */
export const RANKS = [
  { from: 1, vi: 'Tàu thường', ja: '普通' },
  { from: 3, vi: 'Tàu nhanh', ja: '快速' },
  { from: 6, vi: 'Tàu tốc hành', ja: '急行' },
  { from: 10, vi: 'Tàu đặc tốc', ja: '特急' },
  { from: 15, vi: 'Shinkansen', ja: '新幹線' },
];

/** Tổng EXP cần để đạt một cấp: cấp 1 = 0, cấp 2 = 100, cấp 3 = 300, cấp 4 = 600… */
export const expForLevel = (level) => 50 * level * (level - 1);

export function levelOf(exp) {
  let level = 1;
  while (expForLevel(level + 1) <= exp) level++;
  const base = expForLevel(level);
  const next = expForLevel(level + 1);
  const rank = RANKS.filter((r) => r.from <= level).pop();
  return { level, exp, base, next, into: exp - base, need: next - base, pct: Math.round(((exp - base) / (next - base)) * 100), rank };
}

/** Thứ hai của tuần chứa ngày `date`. */
export function weekStart(date) {
  const d = toDate(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
}

function index(db) {
  const placeById = new Map((db.places || []).map((p) => [p.id, p]));
  const visits = (db.visits || []).filter((v) => v.date && placeById.has(v.placeId)).slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  const firstPlace = new Map();
  const firstPref = new Map();
  for (const v of visits) {
    const p = placeById.get(v.placeId);
    if (!firstPlace.has(p.id)) firstPlace.set(p.id, v.id);
    if (p.pref && !firstPref.has(p.pref)) firstPref.set(p.pref, v.id);
  }
  return { placeById, visits, firstPlace, firstPref };
}

/**
 * Bảng điểm: tổng EXP và từng nguồn.
 * @returns {{total: number, rows: Array<{id: string, label: string, count: number, exp: number}>}}
 */
export function expBreakdown(db, today) {
  const ix = index(db);
  const firstPlaceIds = new Set(ix.firstPlace.values());
  const firstPrefIds = new Set(ix.firstPref.values());
  const photos = ix.visits.reduce((n, v) => n + Math.min(EXP.photoCap, (v.photoIds?.length || 0) * EXP.photo), 0);
  const foods = (db.foods || []).filter((f) => !f.wish);
  const trips = (db.trips || []).filter((t) => (t.endDate || t.startDate) < today && ix.visits.some((v) => v.tripId === t.id));
  const quests = questHistory(db, today);
  const rows = [
    { id: 'visit', label: 'Lượt ghé', count: ix.visits.length, exp: ix.visits.length * EXP.visit },
    { id: 'newPlace', label: 'Địa điểm mới', count: firstPlaceIds.size, exp: firstPlaceIds.size * EXP.newPlace },
    { id: 'newPref', label: 'Tỉnh mới', count: firstPrefIds.size, exp: firstPrefIds.size * EXP.newPref },
    { id: 'item', label: 'Goshuin và vật sưu tầm', count: (db.items || []).length, exp: (db.items || []).length * EXP.item },
    { id: 'station', label: 'Điểm hành hương', count: (db.progress || []).length, exp: (db.progress || []).length * EXP.station },
    { id: 'photo', label: 'Ảnh kỷ niệm', count: ix.visits.reduce((n, v) => n + (v.photoIds?.length || 0), 0), exp: photos },
    { id: 'food', label: 'Món đã thử', count: foods.length, exp: foods.length * EXP.food + foods.filter((f) => f.specialty).length * EXP.specialty },
    { id: 'ride', label: 'Chuyến tàu', count: (db.rides || []).length, exp: (db.rides || []).length * EXP.ride },
    { id: 'trip', label: 'Chuyến đi đã hoàn thành', count: trips.length, exp: trips.length * EXP.trip },
    { id: 'quest', label: 'Nhiệm vụ tuần', count: quests.done, exp: quests.done * EXP.quest },
  ];
  return { total: rows.reduce((n, r) => n + r.exp, 0), rows: rows.filter((r) => r.count > 0) };
}

/**
 * Chuỗi tuần liên tiếp có đi chơi. Tuần này chưa đi vẫn chưa làm đứt chuỗi cho tới hết tuần.
 * @returns {{current: number, best: number, thisWeek: boolean, weeks: number}}
 */
export function weekStreak(db, today) {
  const weeks = new Set((db.visits || []).filter((v) => v.date && v.date <= today).map((v) => weekStart(v.date)));
  const sorted = [...weeks].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const w of sorted) {
    run = prev && diffDays(prev, w) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  const thisW = weekStart(today);
  let cursor = weeks.has(thisW) ? thisW : addDays(thisW, -7);
  let current = 0;
  while (weeks.has(cursor)) {
    current++;
    cursor = addDays(cursor, -7);
  }
  return { current, best, thisWeek: weeks.has(thisW), weeks: weeks.size };
}

// ---- Nhiệm vụ tuần ----

const inWeek = (date, start) => !!date && date >= start && date <= addDays(start, 6);

/** Kho nhiệm vụ. `value(ctx)` trả về tiến độ trong tuần; `target` là mốc cần đạt. */
const QUESTS = [
  { id: 'new-place', text: 'Ghé một nơi chưa từng đến', target: 1, value: (c) => c.weekVisits.filter((v) => c.ix.firstPlace.get(v.placeId) === v.id).length },
  { id: 'three-stops', text: 'Ghé ba nơi trong một ngày', target: 3, value: (c) => Math.max(0, ...Object.values(c.weekVisits.reduce((m, v) => ({ ...m, [v.date]: (m[v.date] || 0) + 1 }), {}))) },
  { id: 'two-kinds', text: 'Ghé hai loại địa điểm khác nhau', target: 2, value: (c) => new Set(c.weekVisits.map((v) => c.ix.placeById.get(v.placeId).category)).size },
  { id: 'nature', text: 'Ghé một nơi thiên nhiên', target: 1, value: (c) => c.weekVisits.filter((v) => category(c.ix.placeById.get(v.placeId).category).group === 'nature').length },
  { id: 'culture', text: 'Ghé một nơi văn hoá, lịch sử', target: 1, value: (c) => c.weekVisits.filter((v) => category(c.ix.placeById.get(v.placeId).category).group === 'culture').length },
  { id: 'faith', text: 'Viếng một ngôi chùa hoặc đền', target: 1, value: (c) => c.weekVisits.filter((v) => category(c.ix.placeById.get(v.placeId).category).group === 'faith').length },
  { id: 'item', text: 'Nhận một goshuin hoặc con dấu', target: 1, value: (c) => (c.db.items || []).filter((it) => inWeek(it.date, c.start)).length },
  { id: 'photos', text: 'Lưu ba tấm ảnh', target: 3, value: (c) => c.weekVisits.reduce((n, v) => n + (v.photoIds?.length || 0), 0) },
  { id: 'food', text: 'Ghi lại một món ăn', target: 1, value: (c) => (c.db.foods || []).filter((f) => !f.wish && inWeek(f.date, c.start)).length },
  { id: 'notes', text: 'Viết ghi chú cho một lượt ghé', target: 1, value: (c) => c.weekVisits.filter((v) => (v.notes || '').trim().length >= 10).length },
  { id: 'ride', text: 'Ghi lại một chuyến tàu', target: 1, value: (c) => (c.db.rides || []).filter((r) => inWeek(r.date, c.start)).length },
];

/** Bộ sinh số giả ngẫu nhiên có hạt giống, để mỗi tuần có đúng một bộ nhiệm vụ cố định. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0;
    return ((s ^= s >>> 16) >>> 0) / 4294967296;
  };
}

function pickQuests(start) {
  const rnd = seeded(Number(start.replace(/-/g, '')));
  const pool = QUESTS.slice();
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  return out;
}

/**
 * Ba nhiệm vụ của tuần chứa `date` kèm tiến độ.
 * @returns {{start: string, end: string, quests: Array<{id, text, value, target, done}>, done: number}}
 */
export function weeklyQuests(db, date, ix = index(db)) {
  const start = weekStart(date);
  const weekVisits = ix.visits.filter((v) => inWeek(v.date, start));
  const ctx = { db, ix, start, weekVisits };
  const quests = pickQuests(start).map((q) => {
    const value = Math.min(q.target, q.value(ctx));
    return { id: q.id, text: q.text, value, target: q.target, done: value >= q.target };
  });
  return { start, end: addDays(start, 6), quests, done: quests.filter((q) => q.done).length };
}

/** Tổng số nhiệm vụ đã hoàn thành ở mọi tuần có đi chơi (kể cả tuần này). */
export function questHistory(db, today) {
  const ix = index(db);
  const weeks = new Set(ix.visits.filter((v) => v.date <= today).map((v) => weekStart(v.date)));
  let done = 0;
  let perfect = 0;
  for (const w of weeks) {
    const r = weeklyQuests(db, w, ix);
    done += r.done;
    if (r.done === 3) perfect++;
  }
  return { done, perfect, weeks: weeks.size };
}

// ---- Bingo ----

/**
 * Bảng bingo 5×5 khám phá Nhật Bản. Mỗi ô tự đánh dấu khi dữ liệu thoả điều kiện.
 * @returns {{cells: Array<{id, text, done}>, lines: number, done: number}}
 */
export function bingo(db, checks = {}) {
  const ix = index(db);
  const visitedCats = new Set(ix.visits.map((v) => ix.placeById.get(v.placeId).category));
  const prefs = new Set(ix.visits.map((v) => ix.placeById.get(v.placeId).pref).filter(Boolean));
  const perDay = {};
  for (const v of ix.visits) perDay[v.date] = (perDay[v.date] || 0) + 1;
  const seasonVisit = (themeId) => ix.visits.some((v) => {
    const p = ix.placeById.get(v.placeId);
    const w = windowFor(themeId, { prefCode: p.pref });
    return !!w && (p.seasons || []).includes(themeId) && inWindow(v.date.slice(5), w[0], w[1]);
  });
  const foods = (db.foods || []).filter((f) => !f.wish);
  const photoCount = ix.visits.reduce((n, v) => n + (v.photoIds?.length || 0), 0);
  const tripWithNight = (db.trips || []).some((t) => t.endDate && t.endDate > t.startDate && ix.visits.some((v) => v.tripId === t.id));
  const has = (cat) => visitedCats.has(cat);

  const cells = [
    ['temple', 'Viếng một ngôi chùa', has('temple')],
    ['castle', 'Thăm một lâu đài', has('castle')],
    ['sakura', 'Ngắm hoa anh đào đúng mùa', seasonVisit('sakura')],
    ['onsen', 'Tắm onsen', has('onsen')],
    ['goshuin', 'Nhận một goshuin', (db.items || []).some((it) => it.kind === 'goshuin')],

    ['museum', 'Vào một bảo tàng', has('museum')],
    ['pref5', 'Đặt chân tới 5 tỉnh', prefs.size >= 5],
    ['specialty', 'Ăn một món đặc sản', foods.some((f) => f.specialty)],
    ['nature', 'Đến một nơi thiên nhiên', has('nature')],
    ['omikuji', 'Rút một quẻ omikuji', (db.fortunes || []).length > 0],

    ['shrine', 'Viếng một ngôi đền', has('shrine')],
    ['three', 'Ghé ba nơi trong một ngày', Object.values(perDay).some((n) => n >= 3)],
    ['photos', 'Lưu 10 tấm ảnh', photoCount >= 10],
    ['unesco', 'Tới một di sản UNESCO', Object.keys(checks.unesco || {}).length > 0],
    ['garden', 'Dạo một khu vườn', has('garden')],

    ['koyo', 'Ngắm lá đỏ đúng mùa', seasonVisit('koyo')],
    ['ride', 'Ghi một chuyến tàu', (db.rides || []).length > 0],
    ['overnight', 'Đi một chuyến qua đêm', tripWithNight],
    ['far', 'Tới Hokkaidō hoặc Okinawa', prefs.has(1) || prefs.has(47)],
    ['town', 'Dạo một khu phố cổ', has('town')],

    ['omamori', 'Thỉnh một omamori', (db.charms || []).length > 0],
    ['ramen', 'Ăn một bát ramen', foods.some((f) => f.kind === 'ramen')],
    ['pilgrim', 'Ghé một điểm hành hương', (db.progress || []).length > 0],
    ['festival', 'Dự một lễ hội hoặc xem pháo hoa', has('fun') || seasonVisit('hanabi') || seasonVisit('matsuri')],
    ['diary', 'Viết nhật ký một chuyến đi', (db.trips || []).some((t) => (t.diary || '').trim().length > 0)],
  ].map(([id, text, done]) => ({ id, text, done: !!done }));

  const lineIdx = [];
  for (let i = 0; i < 5; i++) {
    lineIdx.push([0, 1, 2, 3, 4].map((j) => i * 5 + j));
    lineIdx.push([0, 1, 2, 3, 4].map((j) => j * 5 + i));
  }
  lineIdx.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);
  const lines = lineIdx.filter((line) => line.every((i) => cells[i].done)).length;
  return { cells, lines, done: cells.filter((c) => c.done).length };
}

// ---- Danh hiệu ----

/**
 * Danh hiệu ba bậc. @returns {Array<{id, name, glyph, desc, value, steps: number[], tier: 0|1|2|3, next: number|null}>}
 */
export function titles(db) {
  const ix = index(db);
  const placesOf = (pred) => new Set(ix.visits.filter((v) => pred(ix.placeById.get(v.placeId))).map((v) => v.placeId)).size;
  const sakura = ix.visits.filter((v) => {
    const p = ix.placeById.get(v.placeId);
    const w = windowFor('sakura', { prefCode: p.pref });
    return !!w && inWindow(v.date.slice(5), w[0], w[1]) && ['faith', 'nature', 'culture'].includes(category(p.category).group);
  }).length;
  const prefs = new Set(ix.visits.map((v) => ix.placeById.get(v.placeId).pref).filter(Boolean)).size;
  const defs = [
    ['temple', 'Temple Explorer', '寺', 'Chùa và đền đã viếng', placesOf((p) => category(p.category).group === 'faith'), [5, 20, 50]],
    ['rail', 'Railway Master', '鉄', 'Chuyến tàu đã ghi', (db.rides || []).length, [10, 50, 150]],
    ['castle', 'Castle Hunter', '城', 'Lâu đài và di tích đã thăm', placesOf((p) => p.category === 'castle'), [3, 10, 30]],
    ['japan', 'Japan Explorer', '旅', 'Tỉnh đã đặt chân tới', prefs, [5, 20, 47]],
    ['sakura', 'Sakura Hunter', '桜', 'Lượt ghé trong mùa hoa anh đào', sakura, [3, 10, 25]],
    ['mountain', 'Mountain Seeker', '山', 'Nơi thiên nhiên đã tới', placesOf((p) => p.category === 'nature'), [3, 10, 30]],
    ['onsen', 'Onsen Master', '湯', 'Onsen đã tắm', placesOf((p) => p.category === 'onsen'), [3, 10, 30]],
    ['food', 'Food Hunter', '食', 'Món đã thử', (db.foods || []).filter((f) => !f.wish).length, [10, 40, 100]],
  ];
  return defs.map(([id, name, glyph, desc, value, steps]) => {
    const tier = steps.filter((s) => value >= s).length;
    return { id, name, glyph, desc, value, steps, tier, next: tier < 3 ? steps[tier] : null };
  });
}

export const TIER_NAMES = ['Chưa đạt', 'Đồng', 'Bạc', 'Vàng'];
