// Mùa hoa, lá đỏ và lễ hội: khoảng thời gian THƯỜNG GẶP theo từng vùng (mỗi năm có thể xê dịch 1–2 tuần),
// lễ hội người dùng theo dõi, và ước đoán mức độ đông theo lịch.

import { addDays, diffDays, toDate } from './dates.js';
import { pref } from '../data/prefectures.js';
import { holidayOn, isOffDay } from './holidays.js';

const ALL = ['hokkaido', 'tohoku', 'kanto', 'chubu', 'kinki', 'chugoku', 'shikoku', 'kyushu'];
const every = (from, to) => Object.fromEntries(ALL.map((r) => [r, [from, to]]));

/**
 * windows: vùng → ['MM-DD' bắt đầu, 'MM-DD' kết thúc]. Khoảng có thể vắt qua năm mới (illumination).
 * Okinawa (mã tỉnh 47) có khí hậu khác hẳn nên có ngoại lệ riêng trong `okinawa`.
 */
export const THEMES = [
  { id: 'ume', vi: 'Hoa mơ', ja: '梅', glyph: '梅', season: 'winter',
    windows: { ...every('02-05', '03-15'), tohoku: ['03-20', '04-20'], hokkaido: ['04-28', '05-15'] }, okinawa: null },
  { id: 'sakura', vi: 'Hoa anh đào', ja: '桜', glyph: '桜', season: 'spring',
    windows: { hokkaido: ['04-25', '05-10'], tohoku: ['04-08', '04-28'], kanto: ['03-24', '04-07'], chubu: ['03-27', '04-15'], kinki: ['03-27', '04-08'], chugoku: ['03-26', '04-08'], shikoku: ['03-24', '04-06'], kyushu: ['03-22', '04-05'] },
    okinawa: ['01-20', '02-10'] },
  { id: 'tulip', vi: 'Hoa tulip', ja: 'チューリップ', glyph: '花', season: 'spring',
    windows: { ...every('04-05', '04-25'), chubu: ['04-15', '05-05'], tohoku: ['04-20', '05-10'], hokkaido: ['05-10', '06-05'] }, okinawa: null },
  { id: 'fuji', vi: 'Hoa tử đằng', ja: '藤', glyph: '藤', season: 'spring',
    windows: { ...every('04-18', '05-08'), kyushu: ['04-15', '05-03'], tohoku: ['05-05', '05-25'], hokkaido: ['05-20', '06-10'] }, okinawa: null },
  { id: 'ajisai', vi: 'Hoa cẩm tú cầu', ja: '紫陽花', glyph: '紫', season: 'summer',
    windows: { ...every('06-05', '07-05'), tohoku: ['06-25', '07-20'], hokkaido: ['07-10', '08-15'] }, okinawa: ['05-10', '06-20'] },
  { id: 'hanabi', vi: 'Pháo hoa', ja: '花火', glyph: '火', season: 'summer', windows: every('07-20', '08-31') },
  { id: 'matsuri', vi: 'Lễ hội mùa hè', ja: '夏祭り', glyph: '祭', season: 'summer', windows: { ...every('07-01', '08-20'), tohoku: ['08-01', '08-08'] } },
  { id: 'koyo', vi: 'Lá đỏ, lá vàng', ja: '紅葉', glyph: '紅', season: 'autumn',
    windows: { hokkaido: ['09-20', '10-31'], tohoku: ['10-10', '11-15'], kanto: ['10-20', '12-08'], chubu: ['10-10', '11-30'], kinki: ['11-10', '12-08'], chugoku: ['11-01', '11-30'], shikoku: ['11-01', '11-30'], kyushu: ['11-05', '12-05'] },
    okinawa: null },
  { id: 'aki', vi: 'Lễ hội mùa thu', ja: '秋祭り', glyph: '秋', season: 'autumn', windows: every('09-15', '11-10') },
  { id: 'illumi', vi: 'Illumination', ja: 'イルミネーション', glyph: '灯', season: 'winter', windows: every('11-10', '02-14') },
  { id: 'yuki', vi: 'Tuyết, lễ hội tuyết', ja: '雪', glyph: '雪', season: 'winter',
    windows: { hokkaido: ['12-10', '03-10'], tohoku: ['12-20', '03-05'], chubu: ['12-25', '02-28'] }, okinawa: null },
  { id: 'hatsumode', vi: 'Lễ đầu năm', ja: '初詣', glyph: '詣', season: 'winter', windows: every('01-01', '01-07') },
];

export const SEASON_NAMES = { spring: 'Mùa xuân', summer: 'Mùa hè', autumn: 'Mùa thu', winter: 'Mùa đông' };
export const theme = (id) => THEMES.find((t) => t.id === id) || null;

/** md ('MM-DD') có nằm trong khoảng [from, to] không; khoảng có thể vắt qua năm mới. */
export function inWindow(md, from, to) {
  if (!md || !from || !to) return false;
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

/** Khoảng thời gian của một chủ đề tại một vùng hoặc một tỉnh; null nếu nơi đó không có. */
export function windowFor(themeId, { region = null, prefCode = null } = {}) {
  const t = theme(themeId);
  if (!t) return null;
  if (Number(prefCode) === 47 && 'okinawa' in t) return t.okinawa;
  const r = region || pref(prefCode)?.region;
  return (r && t.windows[r]) || null;
}

/** Lần tới (hoặc lần đang diễn ra) của một khoảng 'MM-DD'–'MM-DD', tính từ ngày `from`. */
export function nextWindow(fromMd, toMd, from) {
  const y = Number(from.slice(0, 4));
  for (const year of [y - 1, y, y + 1]) {
    const start = `${year}-${fromMd}`;
    const end = `${fromMd <= toMd ? year : year + 1}-${toMd}`;
    if (end >= from) return { start, end, active: start <= from, daysUntil: Math.max(0, diffDays(from, start)), daysLeft: diffDays(from, end) };
  }
  return null;
}

/**
 * Các chủ đề đang diễn ra hoặc sắp tới ở một vùng.
 * @returns {Array<{theme: object, start: string, end: string, active: boolean, daysUntil: number, daysLeft: number}>}
 */
export function themesAround(date, region, soonDays = 30) {
  const out = [];
  for (const t of THEMES) {
    const w = t.windows[region];
    if (!w) continue;
    const next = nextWindow(w[0], w[1], date);
    if (next && (next.active || next.daysUntil <= soonDays)) out.push({ theme: t, ...next });
  }
  return out.sort((a, b) => Number(b.active) - Number(a.active) || (a.active ? a.daysLeft - b.daysLeft : a.daysUntil - b.daysUntil));
}

/** Cả năm của một vùng, sắp theo ngày bắt đầu. */
export function regionCalendar(region) {
  return THEMES.filter((t) => t.windows[region]).map((t) => ({ theme: t, from: t.windows[region][0], to: t.windows[region][1] }))
    .sort((a, b) => a.from.localeCompare(b.from));
}

/**
 * Mùa đẹp của một địa điểm: ưu tiên khoảng người dùng tự ghi (bestFrom/bestTo),
 * nếu không có thì lấy theo các chủ đề đã gắn cho nơi đó và vùng của nó.
 * @returns {Array<{label: string, glyph: string, start: string, end: string, active: boolean, daysUntil: number, daysLeft: number}>}
 */
export function placeSeasons(place, date) {
  const out = [];
  const mdOk = (s) => /^\d{2}-\d{2}$/.test(s || '');
  if (mdOk(place.bestFrom) && mdOk(place.bestTo)) {
    const next = nextWindow(place.bestFrom, place.bestTo, date);
    if (next) out.push({ label: place.bestNote || 'Mùa đẹp bạn đã ghi', glyph: '旬', ...next });
  }
  for (const id of place.seasons || []) {
    const t = theme(id);
    const w = windowFor(id, { prefCode: place.pref });
    if (!t || !w) continue;
    const next = nextWindow(w[0], w[1], date);
    if (next) out.push({ label: t.vi, glyph: t.glyph, themeId: id, ...next });
  }
  return out;
}

/**
 * Những nơi đang vào mùa hoặc sắp vào mùa.
 * @returns {Array<{place: object, label: string, glyph: string, active: boolean, daysUntil: number, daysLeft: number, start: string, end: string}>}
 */
export function placesInSeason(places, date, { soonDays = 21 } = {}) {
  const out = [];
  for (const p of places) {
    const best = placeSeasons(p, date).filter((s) => s.active || s.daysUntil <= soonDays)
      .sort((a, b) => Number(b.active) - Number(a.active) || a.daysLeft - b.daysLeft)[0];
    if (best) out.push({ place: p, ...best });
  }
  return out.sort((a, b) => Number(b.active) - Number(a.active) || (a.active ? a.daysLeft - b.daysLeft : a.daysUntil - b.daysUntil));
}

// ---- Lễ hội và sự kiện hằng năm ----

export const EVENT_TYPES = [
  { id: 'matsuri', vi: 'Lễ hội', glyph: '祭' },
  { id: 'hanabi', vi: 'Pháo hoa', glyph: '火' },
  { id: 'flower', vi: 'Mùa hoa', glyph: '花' },
  { id: 'illumi', vi: 'Thắp đèn', glyph: '灯' },
  { id: 'other', vi: 'Khác', glyph: '他' },
];

/** Lễ hội lớn có ngày cố định hằng năm, để theo dõi bằng một lần chạm. Lịch có thể đổi: hãy xem trang chính thức trước khi đi. */
export const FESTIVALS = [
  { key: 'yosakoi', name: 'Yosakoi Matsuri', ja: 'よさこい祭り', pref: 39, from: '08-09', to: '08-12' },
  { key: 'aoi', name: 'Aoi Matsuri', ja: '葵祭', pref: 26, from: '05-15', to: '05-15' },
  { key: 'dontaku', name: 'Hakata Dontaku', ja: '博多どんたく', pref: 40, from: '05-03', to: '05-04' },
  { key: 'yamakasa', name: 'Hakata Gion Yamakasa', ja: '博多祇園山笠', pref: 40, from: '07-01', to: '07-15' },
  { key: 'gion', name: 'Gion Matsuri', ja: '祇園祭', pref: 26, from: '07-01', to: '07-31', note: 'Rước kiệu Yamaboko ngày 17/7 và 24/7.' },
  { key: 'tenjin', name: 'Tenjin Matsuri', ja: '天神祭', pref: 27, from: '07-24', to: '07-25' },
  { key: 'sansa', name: 'Morioka Sansa Odori', ja: '盛岡さんさ踊り', pref: 3, from: '08-01', to: '08-04' },
  { key: 'neputa', name: 'Hirosaki Neputa', ja: '弘前ねぷた', pref: 2, from: '08-01', to: '08-07' },
  { key: 'nebuta', name: 'Aomori Nebuta', ja: '青森ねぶた祭', pref: 2, from: '08-02', to: '08-07' },
  { key: 'nagaoka', name: 'Pháo hoa Nagaoka', ja: '長岡まつり大花火大会', pref: 15, from: '08-02', to: '08-03', type: 'hanabi' },
  { key: 'kanto', name: 'Akita Kantō', ja: '秋田竿燈まつり', pref: 5, from: '08-03', to: '08-06' },
  { key: 'hanagasa', name: 'Yamagata Hanagasa', ja: '山形花笠まつり', pref: 6, from: '08-05', to: '08-07' },
  { key: 'tanabata', name: 'Sendai Tanabata', ja: '仙台七夕まつり', pref: 4, from: '08-06', to: '08-08' },
  { key: 'awa', name: 'Awa Odori', ja: '阿波おどり', pref: 36, from: '08-12', to: '08-15' },
  { key: 'okuribi', name: 'Gozan no Okuribi', ja: '五山送り火', pref: 26, from: '08-16', to: '08-16' },
  { key: 'owara', name: 'Owara Kaze no Bon', ja: 'おわら風の盆', pref: 16, from: '09-01', to: '09-03' },
  { key: 'kunchi', name: 'Nagasaki Kunchi', ja: '長崎くんち', pref: 42, from: '10-07', to: '10-09' },
  { key: 'takayama-aki', name: 'Takayama Matsuri (mùa thu)', ja: '秋の高山祭', pref: 21, from: '10-09', to: '10-10' },
  { key: 'takayama-haru', name: 'Takayama Matsuri (mùa xuân)', ja: '春の高山祭', pref: 21, from: '04-14', to: '04-15' },
  { key: 'jidai', name: 'Jidai Matsuri', ja: '時代祭', pref: 26, from: '10-22', to: '10-22' },
  { key: 'karatsu', name: 'Karatsu Kunchi', ja: '唐津くんち', pref: 41, from: '11-02', to: '11-04' },
  { key: 'chichibu', name: 'Chichibu Yomatsuri', ja: '秩父夜祭', pref: 11, from: '12-02', to: '12-03' },
];

/**
 * Lần diễn ra kế tiếp của một sự kiện.
 * Sự kiện hằng năm dùng from/to ('MM-DD'); sự kiện ngày không cố định dùng date/endDate ('YYYY-MM-DD').
 * @returns {{start: string, end: string, active: boolean, daysUntil: number, daysLeft: number, past: boolean}|null}
 */
export function nextEvent(ev, from) {
  if (ev.date) {
    const end = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
    return { start: ev.date, end, active: ev.date <= from && end >= from, daysUntil: Math.max(0, diffDays(from, ev.date)), daysLeft: diffDays(from, end), past: end < from };
  }
  if (!/^\d{2}-\d{2}$/.test(ev.from || '')) return null;
  const next = nextWindow(ev.from, /^\d{2}-\d{2}$/.test(ev.to || '') ? ev.to : ev.from, from);
  return next ? { ...next, past: false } : null;
}

/** Sự kiện sắp theo lần diễn ra kế tiếp; sự kiện một lần đã qua nằm cuối. */
export function upcomingEvents(events, from) {
  return events.map((ev) => ({ ev, next: nextEvent(ev, from) })).filter((x) => x.next)
    .sort((a, b) => Number(a.next.past) - Number(b.next.past) || Number(b.next.active) - Number(a.next.active) || a.next.start.localeCompare(b.next.start));
}

// ---- Ước đoán mức độ đông ----

export const CROWD_LABELS = ['', 'Thường vắng', 'Vừa phải', 'Đông', 'Rất đông'];

/**
 * Ước đoán theo lịch (không phải số liệu thật): ngày thường, cuối tuần, kỳ nghỉ dài, đúng mùa của nơi đó.
 * @param {string} date
 * @param {object|null} place địa điểm (để biết có đang đúng mùa không)
 * @returns {{level: 1|2|3|4, label: string, reasons: string[]}}
 */
export function crowdLevel(date, place = null) {
  const reasons = [];
  let level = 1;
  const md = date.slice(5);
  const dow = toDate(date).getDay();
  const hol = holidayOn(date);
  if (hol) {
    level = 3;
    reasons.push(`ngày lễ (${hol.ja})`);
  } else if (dow === 0 || dow === 6) {
    level = 2;
    reasons.push('cuối tuần');
  }
  // Kỳ nghỉ từ ba ngày liên tiếp trở lên.
  let run = 0;
  if (isOffDay(date)) {
    let a = date;
    let b = date;
    while (isOffDay(addDays(a, -1))) a = addDays(a, -1);
    while (isOffDay(addDays(b, 1))) b = addDays(b, 1);
    run = diffDays(a, b) + 1;
  }
  if (run >= 3) {
    level = Math.max(level, 3);
    reasons.push(`kỳ nghỉ ${run} ngày`);
  }
  if (inWindow(md, '04-29', '05-05')) {
    level = 4;
    reasons.push('Tuần lễ vàng');
  } else if (inWindow(md, '08-11', '08-16')) {
    level = Math.max(level, 3) + (level >= 2 ? 1 : 0);
    reasons.push('dịp Obon');
  } else if (inWindow(md, '12-29', '01-03')) {
    level = Math.max(level, 3);
    reasons.push('nghỉ cuối năm');
  }
  if (place) {
    const peak = placeSeasons(place, date).find((s) => s.active);
    if (peak) {
      level += 1;
      reasons.push(`đang mùa ${peak.label.toLowerCase()}`);
    }
    if (inWindow(md, '01-01', '01-03') && ['temple', 'shrine'].includes(place.category)) {
      level = 4;
      reasons.push('lễ đầu năm');
    }
  }
  level = Math.max(1, Math.min(4, level));
  return { level, label: CROWD_LABELS[level], reasons };
}
