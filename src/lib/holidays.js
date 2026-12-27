// Ngày lễ Nhật Bản (国民の祝日) tính theo luật hiện hành.
// Xuân phân và thu phân tính bằng công thức thiên văn gần đúng (đúng cho 1980–2099);
// ngày chính thức do Đài thiên văn quốc gia công bố vào tháng 2 năm trước đó.

import { addDays, toDate } from './dates.js';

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

