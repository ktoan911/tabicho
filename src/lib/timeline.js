// Lịch trình theo giờ của một chuyến đi, checklist chuẩn bị, vé và đặt chỗ, tổng kết chuyến.
// Thuần tính toán: mọi hàm nhận dữ liệu và trả về dữ liệu mới, không đụng tới kho lưu trữ.

import { hmToMin, diffDays } from './dates.js';
import { distanceKm, hasPos } from './geo.js';

export const ENTRY_TYPES = [
  { id: 'move', vi: 'Di chuyển', glyph: '移' },
  { id: 'visit', vi: 'Tham quan', glyph: '観' },
  { id: 'eat', vi: 'Ăn uống', glyph: '食' },
  { id: 'rest', vi: 'Nghỉ ngơi', glyph: '休' },
  { id: 'stay', vi: 'Chỗ ở', glyph: '宿' },
  { id: 'note', vi: 'Chuyện đáng nhớ', glyph: '記' },
];

export const BOOKING_TYPES = [
  { id: 'train', vi: 'Vé tàu', glyph: '鉄' },
  { id: 'flight', vi: 'Vé máy bay', glyph: '空' },
  { id: 'bus', vi: 'Vé xe buýt', glyph: 'バ' },
  { id: 'hotel', vi: 'Chỗ ở', glyph: '宿' },
  { id: 'ticket', vi: 'Vé tham quan', glyph: '券' },
  { id: 'other', vi: 'Khác', glyph: '他' },
];

/** Mẫu checklist theo loại chuyến đi. */
export const CHECKLISTS = [
  { id: 'day', name: 'Đi trong ngày', items: ['Thẻ IC (Suica, PASMO…) đã nạp tiền', 'Tiền mặt, nhất là tiền xu', 'Sạc dự phòng và cáp', 'Nước uống', 'Ô gấp', 'Khăn tay'] },
  { id: 'overnight', name: 'Qua đêm', items: ['Xác nhận đặt phòng', 'Vé tàu hoặc vé máy bay', 'Thẻ cư trú hoặc hộ chiếu', 'Quần áo theo số ngày', 'Đồ vệ sinh cá nhân', 'Thuốc hay dùng', 'Sạc điện thoại', 'Túi đựng đồ bẩn'] },
  { id: 'goshuin', name: 'Đi chùa đền, xin goshuin', items: ['Sổ goshuincho', 'Túi bọc sổ', 'Tiền xu 100 và 500 yên', 'Kiểm tra giờ nhận goshuin', 'Giấy lót hoặc kẹp cho goshuin giấy rời'] },
  { id: 'hike', name: 'Leo núi, đi bộ đường dài', items: ['Giày leo núi', 'Áo mưa', 'Đèn đội đầu', 'Nước ít nhất 1 lít', 'Đồ ăn nhẹ', 'Bản đồ ngoại tuyến', 'Túi đựng rác', 'Báo lịch trình cho người thân'] },
  { id: 'onsen', name: 'Onsen', items: ['Khăn nhỏ và khăn tắm', 'Đồ thay', 'Dây buộc tóc', 'Tiền xu cho tủ khoá', 'Kiểm tra quy định về hình xăm'] },
  { id: 'winter', name: 'Mùa đông, vùng tuyết', items: ['Áo giữ nhiệt', 'Găng tay, mũ, khăn', 'Giày chống trượt', 'Miếng dán giữ ấm (kairo)', 'Kem dưỡng ẩm'] },
  { id: 'summer', name: 'Mùa hè, lễ hội', items: ['Mũ và kem chống nắng', 'Quạt cầm tay', 'Khăn lạnh', 'Viên muối hoặc nước điện giải', 'Thuốc chống côn trùng', 'Tấm trải ngồi xem pháo hoa'] },
];

const startKey = (e) => e.start || e.aStart || '99:99';

/** Sắp theo ngày rồi giờ bắt đầu; mục không có giờ nằm cuối ngày, giữ thứ tự nhập. */
export function sortEntries(entries = []) {
  return entries.map((e, i) => [e, i]).sort(([a, ia], [b, ib]) => (a.date || '').localeCompare(b.date || '') || startKey(a).localeCompare(startKey(b)) || ia - ib).map(([e]) => e);
}

/** @returns {Array<{date: string, entries: object[]}>} */
export function byDay(entries = []) {
  const days = [];
  for (const e of sortEntries(entries)) {
    let day = days[days.length - 1];
    if (!day || day.date !== e.date) {
      day = { date: e.date, entries: [] };
      days.push(day);
    }
    day.entries.push(e);
  }
  return days;
}

const pad = (n) => String(n).padStart(2, '0');
const toHm = (min) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
const clampDay = (min) => Math.max(0, Math.min(23 * 60 + 59, min));

/**
 * Dời một mục và mọi mục CHƯA làm xếp sau nó trong cùng ngày đi `minutes` phút (âm = sớm lên).
 * Mục đã xong hoặc đã bỏ lỡ không đổi. Trả về mảng mới.
 */
export function shiftFrom(entries, id, minutes) {
  const target = entries.find((e) => e.id === id);
  const delta = Math.round(Number(minutes) || 0);
  if (!target || !delta) return entries;
  const from = hmToMin(target.start);
  return entries.map((e) => {
    if (e.date !== target.date || (e.status && e.status !== 'plan')) return e;
    const s = hmToMin(e.start);
    if (e.id !== id && (s == null || from == null || s < from)) return e;
    const out = { ...e };
    if (s != null) out.start = toHm(clampDay(s + delta));
    const en = hmToMin(e.end);
    if (en != null) out.end = toHm(clampDay(en + delta));
    return out;
  });
}

/**
 * Đang trễ bao nhiêu so với lịch? Lấy mục chưa làm đầu tiên của ngày mà giờ bắt đầu đã qua.
 * @returns {{entry: object, minutes: number}|null}
 */
export function lateness(entries, date, nowMin) {
  const pending = sortEntries(entries).filter((e) => e.date === date && (!e.status || e.status === 'plan') && !e.aStart && hmToMin(e.start) != null);
  const first = pending[0];
  if (!first) return null;
  const minutes = nowMin - hmToMin(first.start);
  return minutes > 0 ? { entry: first, minutes } : null;
}

/**
 * Cảnh báo cho một ngày: mục chồng giờ, tới nơi sau giờ đóng cửa, kết thúc sau chuyến tàu cuối.
 * @param {object[]} dayEntries các mục cùng một ngày
 * @param {{placeOf?: (id: string) => object|null, lastTrain?: string}} ctx
 * @returns {Array<{id: string, kind: 'overlap'|'closed'|'lasttrain', text: string}>}
 */
export function warnings(dayEntries, { placeOf = () => null, lastTrain = '' } = {}) {
  const out = [];
  const list = sortEntries(dayEntries).filter((e) => !e.status || e.status === 'plan');
  let prevEnd = null;
  let prevTitle = '';
  const last = hmToMin(lastTrain);
  for (const e of list) {
    const s = hmToMin(e.start);
    const en = hmToMin(e.end);
    if (s != null && prevEnd != null && s < prevEnd) out.push({ id: e.id, kind: 'overlap', text: `Bắt đầu khi “${prevTitle}” chưa xong` });
    const place = e.placeId ? placeOf(e.placeId) : null;
    const close = place ? hmToMin(place.openTo) : null;
    const open = place ? hmToMin(place.openFrom) : null;
    if (close != null && ((en != null && en > close) || (s != null && s >= close))) out.push({ id: e.id, kind: 'closed', text: `${place.name} đóng cửa lúc ${place.openTo}` });
    else if (open != null && s != null && s < open) out.push({ id: e.id, kind: 'closed', text: `${place.name} mở cửa từ ${place.openFrom}` });
    if (last != null && en != null && en > last) out.push({ id: e.id, kind: 'lasttrain', text: `Kết thúc sau chuyến tàu cuối (${lastTrain})` });
    if (en != null && (prevEnd == null || en > prevEnd)) {
      prevEnd = en;
      prevTitle = e.title || '';
    }
  }
  return out;
}

/** So giờ dự kiến với giờ thực tế của các mục đã có giờ thực. */
export function punctuality(entries = []) {
  const rows = [];
  for (const e of entries) {
    const plan = hmToMin(e.start);
    const real = hmToMin(e.aStart);
    if (plan == null || real == null) continue;
    const planDur = hmToMin(e.end) != null ? hmToMin(e.end) - plan : null;
    const realDur = hmToMin(e.aEnd) != null ? hmToMin(e.aEnd) - real : null;
    rows.push({ id: e.id, title: e.title, delay: real - plan, planDur, realDur });
  }
  if (!rows.length) return { count: 0, onTime: 0, avgDelay: 0, rows };
  const onTime = rows.filter((r) => Math.abs(r.delay) <= 10).length;
  const avgDelay = Math.round(rows.reduce((n, r) => n + r.delay, 0) / rows.length);
  return { count: rows.length, onTime, avgDelay, rows };
}

/** Tiến độ checklist. */
export function checklistProgress(list = []) {
  const done = list.filter((i) => i.done).length;
  return { done, total: list.length, left: list.length - done };
}

/** Gộp một mẫu checklist vào danh sách hiện có, bỏ mục trùng chữ. */
export function mergeChecklist(list = [], template, makeId) {
  const have = new Set(list.map((i) => i.text.trim().toLowerCase()));
  const extra = (template?.items || []).filter((t) => !have.has(t.trim().toLowerCase())).map((text) => ({ id: makeId(), text, done: false }));
  return [...list, ...extra];
}

/** Vé và đặt chỗ sắp theo ngày giờ; mục không có ngày nằm cuối. */
export function sortBookings(list = []) {
  return list.slice().sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99:99').localeCompare(b.time || '99:99'));
}

/**
 * Tổng kết một chuyến đi.
 * @param {{trip: object, visits: object[], expenses: object[], places: object[], allVisits: object[]}} input
 *   visits: lượt ghé thuộc chuyến; allVisits: mọi lượt ghé (để biết nơi nào là lần đầu).
 */
export function tripSummary({ trip, visits = [], expenses = [], places = [], allVisits = [] }) {
  const placeById = new Map(places.map((p) => [p.id, p]));
  const start = trip.startDate;
  const end = trip.endDate && trip.endDate >= start ? trip.endDate : start;
  const days = start ? diffDays(start, end) + 1 : 0;
  const mine = visits.filter((v) => placeById.has(v.placeId)).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '99:99').localeCompare(b.time || '99:99'));

  const firstVisit = new Map();
  for (const v of allVisits) if (!firstVisit.has(v.placeId) || v.date < firstVisit.get(v.placeId)) firstVisit.set(v.placeId, v.date);
  const firstPref = new Map();
  for (const v of allVisits) {
    const pref = placeById.get(v.placeId)?.pref;
    if (pref && (!firstPref.has(pref) || v.date < firstPref.get(pref))) firstPref.set(pref, v.date);
  }
  const placeIds = [...new Set(mine.map((v) => v.placeId))];
  const newPlaces = placeIds.filter((id) => firstVisit.get(id) >= start && firstVisit.get(id) <= end);
  const prefs = [...new Set(placeIds.map((id) => placeById.get(id)?.pref).filter(Boolean))];
  const newPrefs = prefs.filter((p) => firstPref.get(p) >= start && firstPref.get(p) <= end);

  let km = 0;
  let prev = null;
  for (const v of mine) {
    const p = placeById.get(v.placeId);
    if (!hasPos(p)) continue;
    if (prev && prev.date === v.date) km += distanceKm(prev.pos, p);
    prev = { date: v.date, pos: p };
  }

  const onSite = mine.reduce((n, v) => n + (Number(v.cost) || 0), 0);
  const spent = expenses.reduce((n, e) => n + (Number(e.amount) || 0), 0) + onSite;
  const timeline = trip.timeline || [];
  const skipped = timeline.filter((e) => e.status === 'skip');
  const best = placeIds.map((id) => placeById.get(id)).filter((p) => Number(p.rating) > 0).sort((a, b) => b.rating - a.rating)[0] || null;

  return {
    days,
    stops: mine.length,
    places: placeIds.length,
    newPlaces: newPlaces.length,
    prefs,
    newPrefs,
    km: Math.round(km * 10) / 10,
    spent,
    perDay: days ? Math.round(spent / days) : 0,
    budget: Number(trip.budget) || 0,
    overBudget: Number(trip.budget) > 0 && spent > Number(trip.budget),
    planned: timeline.length,
    done: timeline.filter((e) => e.status === 'done').length,
    skipped: skipped.map((e) => ({ id: e.id, title: e.title, placeId: e.placeId || null })),
    punctuality: punctuality(timeline),
    photos: mine.reduce((n, v) => n + (v.photoIds?.length || 0), 0),
    best: best ? { placeId: best.id, name: best.name, rating: best.rating } : null,
  };
}
