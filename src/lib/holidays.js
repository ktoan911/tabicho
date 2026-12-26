// Ngày lễ Nhật Bản (国民の祝日) tính theo luật hiện hành, và công cụ tìm kỳ nghỉ dài.
// Xuân phân và thu phân tính bằng công thức thiên văn gần đúng (đúng cho 1980–2099);
// ngày chính thức do Đài thiên văn quốc gia công bố vào tháng 2 năm trước đó.

import { addDays, toDate, ymd, diffDays } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');
const d = (y, m, day) => `${y}-${pad(m)}-${pad(day)}`;

/** Thứ hai lần thứ n của tháng. */
function nthMonday(y, m, n) {
  const first = new Date(y, m - 1, 1, 12).getDay();
  return d(y, m, 1 + ((8 - first) % 7) + (n - 1) * 7);
}

export function vernalEquinoxDay(y) {
  return Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

export function autumnalEquinoxDay(y) {
  return Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

const cache = new Map();

/**
 * Ngày lễ của một năm (hỗ trợ từ 2020). Gồm cả ngày nghỉ bù (振替休日) và ngày nghỉ kẹp giữa (国民の休日).
 * @returns {Map<string, {vi: string, ja: string}>} khoá 'YYYY-MM-DD', đã sắp theo ngày
 */
export function holidaysOf(year) {
  if (cache.has(year)) return cache.get(year);
  const out = new Map();
  if (!Number.isInteger(year) || year < 2020 || year > 2099) return out;
  const add = (date, vi, ja) => out.set(date, { vi, ja });

  add(d(year, 1, 1), 'Năm mới', '元日');
  add(nthMonday(year, 1, 2), 'Lễ thành nhân', '成人の日');
  add(d(year, 2, 11), 'Quốc khánh', '建国記念の日');
  add(d(year, 2, 23), 'Sinh nhật Thiên hoàng', '天皇誕生日');
  add(d(year, 3, vernalEquinoxDay(year)), 'Xuân phân', '春分の日');
  add(d(year, 4, 29), 'Ngày Chiêu Hoà', '昭和の日');
  add(d(year, 5, 3), 'Ngày Hiến pháp', '憲法記念日');
  add(d(year, 5, 4), 'Ngày cây xanh', 'みどりの日');
  add(d(year, 5, 5), 'Tết thiếu nhi', 'こどもの日');
  // Năm 2020 và 2021 ba ngày lễ mùa hè được dời vì Olympic Tokyo.
  if (year === 2020) {
    add('2020-07-23', 'Ngày của biển', '海の日');
    add('2020-07-24', 'Ngày thể thao', 'スポーツの日');
    add('2020-08-10', 'Ngày của núi', '山の日');
  } else if (year === 2021) {
    add('2021-07-22', 'Ngày của biển', '海の日');
    add('2021-07-23', 'Ngày thể thao', 'スポーツの日');
    add('2021-08-08', 'Ngày của núi', '山の日');
  } else {
    add(nthMonday(year, 7, 3), 'Ngày của biển', '海の日');
    add(d(year, 8, 11), 'Ngày của núi', '山の日');
    add(nthMonday(year, 10, 2), 'Ngày thể thao', 'スポーツの日');
  }
  add(nthMonday(year, 9, 3), 'Ngày kính lão', '敬老の日');
  add(d(year, 9, autumnalEquinoxDay(year)), 'Thu phân', '秋分の日');
  add(d(year, 11, 3), 'Ngày văn hoá', '文化の日');
  add(d(year, 11, 23), 'Ngày cảm tạ lao động', '勤労感謝の日');

  // Hai quy tắc dưới đây chỉ xét các ngày lễ gốc (国民の祝日), không xét ngày nghỉ sinh ra từ chính chúng.
  const base = [...out.keys()].sort();
  const isBase = new Set(base);
  // Ngày thường kẹp giữa hai ngày lễ cũng được nghỉ (ví dụ 22/9/2026).
  for (const date of base) {
    const mid = addDays(date, 1);
    if (!isBase.has(mid) && isBase.has(addDays(date, 2)) && toDate(mid).getDay() !== 0) out.set(mid, { vi: 'Ngày nghỉ quốc dân', ja: '国民の休日' });
  }
  // Nghỉ bù: lễ rơi vào chủ nhật thì ngày gần nhất sau đó chưa phải ngày lễ được nghỉ.
  for (const date of base) {
    if (toDate(date).getDay() !== 0) continue;
    let next = addDays(date, 1);
    while (isBase.has(next)) next = addDays(next, 1);
    if (!out.has(next)) out.set(next, { vi: 'Nghỉ bù', ja: '振替休日' });
  }
  const sorted = new Map([...out.entries()].sort(([a], [b]) => a.localeCompare(b)));
  cache.set(year, sorted);
  return sorted;
}

export function holidayOn(date) {
  return holidaysOf(Number(date.slice(0, 4))).get(date) || null;
}

export const isWeekend = (date) => [0, 6].includes(toDate(date).getDay());
/** Ngày không phải đi làm: thứ bảy, chủ nhật hoặc ngày lễ. */
export const isOffDay = (date) => isWeekend(date) || !!holidayOn(date);

/** Ngày lễ từ `from` trong `days` ngày tới. */
export function upcomingHolidays(from, days = 120) {
  const out = [];
  const end = addDays(from, days);
  for (const y of [Number(from.slice(0, 4)), Number(end.slice(0, 4))]) {
    for (const [date, h] of holidaysOf(y)) if (date >= from && date <= end && !out.some((x) => x.date === date)) out.push({ date, ...h });
  }
  return out;
}

/**
 * Tìm kỳ nghỉ dài: những đợt nghỉ liên tục dài nhất có được khi xin tối đa `maxLeave` ngày phép.
 * Mỗi kết quả là một đợt cực đại (hai đầu đều là ngày nghỉ sẵn), không lồng nhau.
 * `isOff` cho phép tính thêm ngày nghỉ riêng (nghỉ cuối năm, Obon của công ty).
 * @returns {Array<{start: string, end: string, days: number, leave: string[], holidays: string[], score: number}>}
 */
export function longBreaks(from, to, { maxLeave = 2, minDays = 4, isOff = isOffDay } = {}) {
  const n = diffDays(from, to) + 1;
  if (n <= 0) return [];
  const dates = Array.from({ length: n }, (_, i) => addDays(from, i));
  const off = dates.map((x) => !!isOff(x));
  const best = new Map(); // khoá start|end → kết quả

  for (let leave = 0; leave <= maxLeave; leave++) {
    let lo = 0;
    let used = 0;
    for (let hi = 0; hi < n; hi++) {
      if (!off[hi]) used++;
      while (used > leave) {
        if (!off[lo]) used--;
        lo++;
      }
      // Co hai đầu về ngày nghỉ sẵn: xin phép ở rìa không làm kỳ nghỉ "liền" thêm.
      let a = lo;
      let b = hi;
      while (a <= b && !off[a]) a++;
      while (b >= a && !off[b]) b--;
      if (a > b) continue;
      const days = b - a + 1;
      if (days < minDays) continue;
      // Chỉ nhận đợt cực đại: ngày liền trước và liền sau (nếu có) không phải ngày nghỉ.
      if ((a > 0 && off[a - 1]) || (b < n - 1 && off[b + 1])) continue;
      const leaveDays = dates.slice(a, b + 1).filter((_, i) => !off[a + i]);
      const key = `${a}|${b}`;
      if (!best.has(key)) {
        best.set(key, {
          start: dates[a],
          end: dates[b],
          days,
          leave: leaveDays,
          holidays: dates.slice(a, b + 1).filter((x) => holidayOn(x)),
          score: days / (leaveDays.length + 1),
        });
      }
    }
  }
  // Bỏ đợt nằm trọn trong đợt khác dùng cùng số ngày phép hoặc ít hơn.
  const list = [...best.values()];
  const kept = list.filter((x) => !list.some((y) => y !== x && y.start <= x.start && y.end >= x.end && y.leave.length <= x.leave.length));
  return kept.sort((x, y) => x.start.localeCompare(y.start) || y.days - x.days);
}

/**
 * Các cuối tuần (kể cả ngày lễ liền kề) chưa có kế hoạch.
 * @param {Array<{start: string, end: string}>} busy khoảng ngày đã bận (chuyến đi…)
 * @returns {Array<{start: string, end: string, days: number, holiday: boolean}>}
 */
export function freeWeekends(from, weeks = 8, busy = [], isOff = isOffDay) {
  const out = [];
  const end = addDays(from, weeks * 7);
  let cur = from;
  while (cur <= end) {
    if (!isOff(cur)) {
      cur = addDays(cur, 1);
      continue;
    }
    let last = cur;
    while (isOff(addDays(last, 1))) last = addDays(last, 1);
    const taken = busy.some((b) => b.start <= last && (b.end || b.start) >= cur);
    const span = diffDays(cur, last) + 1;
    if (!taken && span >= 2) out.push({ start: cur, end: last, days: span, holiday: span > 2 });
    cur = addDays(last, 1);
  }
  return out;
}

/** Lưới ngày của một tháng (tuần bắt đầu từ thứ hai), ô ngoài tháng là null. */
export function monthGrid(year, month) {
  const first = new Date(year, month - 1, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month, 0).getDate();
  const cells = [...new Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => ymd(new Date(year, month - 1, i + 1, 12)))];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/**
 * Ngày nghỉ riêng thường gặp ở công ty Nhật, bật tắt được trong lịch.
 * @param {{newYear?: boolean, obon?: boolean}} opts
 */
export function companyOff(opts = {}) {
  return (date) => {
    const md = date.slice(5);
    if (opts.newYear && (md >= '12-29' || md <= '01-03')) return true;
    if (opts.obon && md >= '08-13' && md <= '08-16') return true;
    return false;
  };
}
