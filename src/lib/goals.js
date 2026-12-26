// Mục tiêu khám phá: các mục dựng sẵn (47 tỉnh, 23 quận Tokyo, di sản UNESCO…) và mục tiêu tự đặt.

import { UNESCO, TOKYO_WARDS, ONSEN_TYPES, ISLANDS } from '../data/goals.js';
import { addDays, diffDays, yearOf, monthOf } from './dates.js';
import { normalize } from './text.js';

/** Ngày ghé đầu tiên của từng địa điểm và từng tỉnh. */
function firsts(db) {
  const placeById = new Map((db.places || []).map((p) => [p.id, p]));
  const place = new Map();
  const pref = new Map();
  for (const v of db.visits || []) {
    const p = placeById.get(v.placeId);
    if (!p || !v.date) continue;
    if (!place.has(p.id) || v.date < place.get(p.id)) place.set(p.id, v.date);
    if (p.pref && (!pref.has(p.pref) || v.date < pref.get(p.pref))) pref.set(p.pref, v.date);
  }
  return { placeById, place, pref };
}

const plainLower = (str) => String(str || '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Quận của Tokyo mà một địa điểm thuộc về, dựa vào ô "Thành phố, địa chỉ".
 * Nhận tên tiếng Nhật (新宿区) hoặc romaji kèm hậu tố (Shinjuku-ku, Shinjuku City), hoặc đúng tên quận.
 * Romaji trần lẫn trong chuỗi dài không được tính vì dễ nhầm (Kita-Senju thuộc Adachi chứ không phải Kita).
 */
export function wardOf(place) {
  if (!place || Number(place.pref) !== 13 || !place.city) return null;
  const raw = String(place.city);
  const plain = plainLower(raw).trim();
  for (const w of TOKYO_WARDS) {
    if (raw.includes(w.ja)) return w.id;
    const name = plainLower(w.name);
    if (plain === name || new RegExp(`(^|[\\s,])${name}(-ku| ku| city| ward)($|[\\s,])`).test(plain)) return w.id;
  }
  return null;
}

const sumDone = (items) => items.filter((i) => i.done).length;

/**
 * Các mục tiêu dựng sẵn kèm tiến độ.
 * `checks` là những mục người dùng tự đánh dấu: { unesco: {id: 'YYYY-MM-DD'}, onsen: {...}, wards: {...} }.
 * @returns {Array<{id, title, ja, glyph, done, total, items?, dates: string[], auto: boolean, hint?: string, href?: string}>}
 */
export function builtinGoals(db, checks = {}) {
  const f = firsts(db);
  const out = [];

  out.push({ id: 'pref47', title: '47 tỉnh của Nhật Bản', ja: '47都道府県', glyph: '県', done: f.pref.size, total: 47, dates: [...f.pref.values()], auto: true, href: '#/prefectures', hint: 'Tự tính từ những nơi bạn đã ghé.' });

  const wardFirst = new Map();
  for (const [pid, date] of f.place) {
    const w = wardOf(f.placeById.get(pid));
    if (w && (!wardFirst.has(w) || date < wardFirst.get(w))) wardFirst.set(w, date);
  }
  const wards = TOKYO_WARDS.map((w) => {
    const manual = checks.wards?.[w.id];
    return { id: w.id, name: w.name, ja: w.ja, done: wardFirst.has(w.id) || !!manual, date: wardFirst.get(w.id) || manual || '', auto: wardFirst.has(w.id) };
  });
  out.push({ id: 'wards', title: '23 quận của Tokyo', ja: '東京23区', glyph: '区', items: wards, done: sumDone(wards), total: 23, dates: wards.map((w) => w.date).filter(Boolean), auto: false, hint: 'Tự nhận ra khi địa chỉ của địa điểm có tên quận; chạm để tự đánh dấu.' });

  const unesco = UNESCO.map((u) => ({ id: u.id, name: u.name, ja: u.ja, sub: `${u.type === 'nature' ? 'Thiên nhiên' : 'Văn hoá'}, ${u.year}`, prefs: u.prefs, done: !!checks.unesco?.[u.id], date: checks.unesco?.[u.id] || '', auto: false }));
  out.push({ id: 'unesco', title: 'Di sản thế giới UNESCO', ja: '世界遺産', glyph: '遺', items: unesco, done: sumDone(unesco), total: unesco.length, dates: unesco.map((u) => u.date).filter(Boolean), auto: false, hint: 'Chạm vào từng di sản khi bạn đã tới.' });

  const castleStamps = new Map();
  for (const it of db.items || []) {
    if (it.kind !== 'castle100' || !it.date) continue;
    const key = it.placeId || it.placeName || it.id;
    if (!castleStamps.has(key) || it.date < castleStamps.get(key)) castleStamps.set(key, it.date);
  }
  out.push({ id: 'castle100', title: '100 lâu đài nổi tiếng', ja: '日本100名城', glyph: '城', done: Math.min(100, castleStamps.size), total: 100, dates: [...castleStamps.values()], auto: true, href: '#/collections', hint: 'Đếm theo số dấu 100 lâu đài trong mục Sưu tập khác.' });

  const onsen = ONSEN_TYPES.map((o) => ({ id: o.id, name: o.name, ja: o.ja, done: !!checks.onsen?.[o.id], date: checks.onsen?.[o.id] || '', auto: false }));
  out.push({ id: 'onsen', title: '10 loại suối onsen', ja: '泉質10種', glyph: '湯', items: onsen, done: sumDone(onsen), total: onsen.length, dates: onsen.map((o) => o.date).filter(Boolean), auto: false, hint: 'Loại suối thường ghi trên bảng phân tích (温泉分析書) ở phòng thay đồ.' });

  const islands = ISLANDS.map((i) => {
    const dates = i.prefs.map((c) => f.pref.get(c)).filter(Boolean).sort();
    return { id: i.id, name: i.name, ja: i.ja, done: dates.length > 0, date: dates[0] || '', auto: true };
  });
  out.push({ id: 'islands', title: '5 đảo chính', ja: '主要5島', glyph: '島', items: islands, done: sumDone(islands), total: 5, dates: islands.map((i) => i.date).filter(Boolean), auto: true, hint: 'Tự tính từ tỉnh bạn đã đặt chân tới.' });

  return out.map((g) => ({ ...g, complete: g.done >= g.total }));
}

export const GOAL_SOURCES = [
  { id: 'manual', vi: 'Tự đếm' },
  { id: 'outings', vi: 'Số ngày đi chơi' },
  { id: 'trips', vi: 'Số chuyến đi' },
  { id: 'places', vi: 'Số địa điểm mới' },
  { id: 'cat', vi: 'Số nơi thuộc một loại' },
  { id: 'tag', vi: 'Số nơi có một thẻ' },
  { id: 'kind', vi: 'Số vật sưu tầm một loại' },
  { id: 'foods', vi: 'Số món đã thử' },
];

const inPeriod = (date, goal, today) => {
  if (!date) return false;
  if (goal.period === 'year') return yearOf(date) === yearOf(today);
  if (goal.period === 'month') return date.slice(0, 7) === today.slice(0, 7);
  return true;
};

/**
 * Tiến độ của một mục tiêu tự đặt.
 * kind: 'count' (đếm tới target), 'list' (danh sách việc), 'once' (làm một lần).
 * source (với 'count'): xem GOAL_SOURCES; period: 'all' | 'year' | 'month'.
 * @returns {{value: number, target: number, pct: number, complete: boolean, dates: string[]}}
 */
export function goalProgress(goal, db, today) {
  let value = 0;
  let target = Math.max(1, Number(goal.target) || 1);
  let dates = [];
  if (goal.kind === 'once') {
    target = 1;
    value = goal.doneDate ? 1 : 0;
    dates = goal.doneDate ? [goal.doneDate] : [];
  } else if (goal.kind === 'list') {
    const items = goal.items || [];
    target = Math.max(1, items.length);
    value = items.filter((i) => i.done).length;
    dates = items.map((i) => i.date).filter(Boolean);
  } else {
    const f = firsts(db);
    const src = goal.source || 'manual';
    if (src === 'manual') {
      value = Math.max(0, Number(goal.count) || 0);
    } else if (src === 'outings') {
      dates = [...new Set((db.visits || []).map((v) => v.date).filter((d) => inPeriod(d, goal, today)))];
    } else if (src === 'trips') {
      dates = (db.trips || []).filter((t) => t.startDate <= today && inPeriod(t.startDate, goal, today)).map((t) => t.startDate);
    } else if (src === 'foods') {
      dates = (db.foods || []).filter((x) => !x.wish && inPeriod(x.date, goal, today)).map((x) => x.date);
    } else if (src === 'kind') {
      dates = (db.items || []).filter((it) => it.kind === goal.param && inPeriod(it.date, goal, today)).map((it) => it.date);
    } else {
      const tag = normalize(goal.param || '');
      for (const [pid, date] of f.place) {
        const p = f.placeById.get(pid);
        if (!inPeriod(date, goal, today)) continue;
        if (src === 'places' || (src === 'cat' && p.category === goal.param) || (src === 'tag' && tag && (p.tags || []).some((t) => normalize(t) === tag))) dates.push(date);
      }
    }
    if (src !== 'manual') value = dates.length;
  }
  const shown = Math.min(value, target);
  return { value, target, pct: Math.round((shown / target) * 100), complete: value >= target, dates: dates.slice().sort() };
}

/**
 * Ước tính bao lâu nữa thì xong, dựa vào nhịp độ 12 tháng gần nhất.
 * @returns {{perYear: number, remaining: number, years: number|null, eta: string|null}}
 */
export function forecast(done, total, dates, today) {
  const since = addDays(today, -365);
  const perYear = (dates || []).filter((d) => d > since && d <= today).length;
  const remaining = Math.max(0, total - done);
  if (!remaining) return { perYear, remaining: 0, years: 0, eta: today };
  if (!perYear) return { perYear: 0, remaining, years: null, eta: null };
  const years = remaining / perYear;
  return { perYear, remaining, years: Math.round(years * 10) / 10, eta: addDays(today, Math.round(years * 365)) };
}

/** Còn bao nhiêu ngày tới hạn và cần nhịp độ nào để kịp. */
export function deadlineState(goal, progress, today) {
  if (!goal.deadline) return null;
  const daysLeft = diffDays(today, goal.deadline);
  const remaining = Math.max(0, progress.target - progress.value);
  return { daysLeft, remaining, overdue: daysLeft < 0 && remaining > 0, perMonth: daysLeft > 0 && remaining ? Math.round((remaining / (daysLeft / 30.4)) * 10) / 10 : null };
}

/** Số ngày đi chơi theo tháng của một năm (để đặt và theo dõi mục tiêu năm). */
export function outingsByMonth(db, year) {
  const months = Array.from({ length: 12 }, () => new Set());
  for (const v of db.visits || []) if (yearOf(v.date) === year) months[monthOf(v.date) - 1].add(v.date);
  return months.map((s) => s.size);
}
