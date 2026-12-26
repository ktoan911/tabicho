// Tiện ích ngày tháng. Mọi ngày trong dữ liệu là chuỗi 'YYYY-MM-DD' theo giờ địa phương,
// không dùng Date ISO/UTC để tránh lệch ngày theo múi giờ.

const pad = (n) => String(n).padStart(2, '0');

export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today() {
  return ymd(new Date());
}

/**
 * Ngày theo giờ địa phương của một mốc thời gian ISO (lưu ở giờ UTC).
 * Không được cắt 10 ký tự đầu của chuỗi ISO: ở Nhật, từ 0 giờ tới 9 giờ sáng ngày UTC vẫn là hôm trước.
 */
export function localDay(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : ymd(d);
}

export function isYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = toDate(s);
  return ymd(d) === s;
}

/** 'YYYY-MM-DD' → Date lúc 12:00 trưa giờ địa phương (tránh lỗi đổi giờ). */
export function toDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(s, n) {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function addYears(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  // 29/2 + 1 năm → 28/2
  const last = new Date(y + n, m, 0).getDate();
  return `${y + n}-${pad(m)}-${pad(Math.min(d, last))}`;
}

/** Số ngày từ a tới b (b - a). */
export function diffDays(a, b) {
  return Math.round((toDate(b) - toDate(a)) / 86400000);
}

export const yearOf = (s) => (s ? Number(s.slice(0, 4)) : null);
export const monthOf = (s) => (s ? Number(s.slice(5, 7)) : null);
export const monthDay = (s) => (s ? s.slice(5) : '');

/** 26/12/2026 */
export function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/** 26/12 */
export function fmtDayMonth(s) {
  if (!s) return '';
  const [, m, d] = s.split('-');
  return `${d}/${m}`;
}

const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

/** Thứ bảy, 26/12/2026 */
export function fmtDateLong(s) {
  if (!s) return '';
  return `${WEEKDAYS[toDate(s).getDay()]}, ${fmtDate(s)}`;
}

/** "hôm nay", "hôm qua", "3 ngày trước", "còn 5 ngày"… so với mốc `ref`. */
export function relDays(s, ref = today()) {
  const n = diffDays(ref, s);
  if (n === 0) return 'hôm nay';
  if (n === 1) return 'ngày mai';
  if (n === -1) return 'hôm qua';
  if (n > 0) return `còn ${n} ngày`;
  const ago = -n;
  if (ago < 60) return `${ago} ngày trước`;
  if (ago < 730) return `${Math.round(ago / 30.4)} tháng trước`;
  return `${Math.floor(ago / 365.25)} năm trước`;
}

/** 'HH:MM' → số phút từ nửa đêm; chuỗi rỗng/sai → null. */
export function hmToMin(hm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function minToHm(min) {
  if (min == null || Number.isNaN(min)) return '';
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  return `${pad(h % 24)}:${pad(m % 60)}${h >= 24 ? ' (+1)' : ''}`;
}

/** 95 → "1 giờ 35 phút" */
export function fmtDuration(min) {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} phút`;
  return r ? `${h} giờ ${r} phút` : `${h} giờ`;
}

/** Mùa theo tháng ở Nhật: 3–5 xuân, 6–8 hè, 9–11 thu, 12–2 đông. */
export function seasonOf(s) {
  const m = monthOf(s);
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

// ---- Ngày viết kiểu Nhật trên goshuin: 令和八年十二月二十六日, 令和8年12月26日, R8.12.26 ----

const ERAS = [
  { names: ['令和', 'R', 'r'], base: 2018 },
  { names: ['平成', 'H', 'h'], base: 1988 },
  { names: ['昭和', 'S', 's'], base: 1925 },
];

const KANJI_DIGITS = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 元: 1 };

/** "二十六" / "廿六" / "十" / "26" / "２６" → số; không đọc được → null. */
export function kanjiToNumber(str) {
  let s = String(str || '').trim().normalize('NFKC');
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);
  s = s.replace(/廿/g, '二十').replace(/卅/g, '三十');
  if (!/^[〇零一二三四五六七八九十百元]+$/.test(s)) return null;
  let total = 0;
  let cur = 0;
  let positional = '';
  for (const ch of s) {
    if (ch === '十') {
      total += (cur || 1) * 10;
      cur = 0;
      positional = '';
    } else if (ch === '百') {
      total += (cur || 1) * 100;
      cur = 0;
      positional = '';
    } else {
      // dạng "二〇二六" (từng chữ số) hoặc "二十六"
      positional += KANJI_DIGITS[ch];
      cur = Number(positional);
    }
  }
  return total + cur;
}

/**
 * Đọc ngày kiểu Nhật (niên hiệu hoặc dương lịch) → 'YYYY-MM-DD' hoặc null.
 * Chấp nhận: 令和八年十二月二十六日, 令和8年12月26日, 令和元年五月一日, R8.12.26, 2026年12月26日, 2026/12/26.
 */
export function parseJapaneseDate(input) {
  const s = String(input || '').normalize('NFKC').replace(/\s+/g, '');
  if (!s) return null;
  const num = '([0-9〇零一二三四五六七八九十廿卅元]+)';
  let y = null;
  let m = null;
  let d = null;

  const era = new RegExp(`(令和|平成|昭和)${num}年${num}月${num}日`).exec(s);
  if (era) {
    const e = ERAS.find((x) => x.names.includes(era[1]));
    const n = kanjiToNumber(era[2]);
    if (e && n) y = e.base + n;
    m = kanjiToNumber(era[3]);
    d = kanjiToNumber(era[4]);
  } else {
    const short = /(?:^|[^A-Za-z])([RHSrhs])(\d{1,2})[./-](\d{1,2})[./-](\d{1,2})/.exec(s);
    const greg = new RegExp(`${num}年${num}月${num}日`).exec(s);
    const slash = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(s);
    if (short) {
      const e = ERAS.find((x) => x.names.includes(short[1]));
      y = e.base + Number(short[2]);
      m = Number(short[3]);
      d = Number(short[4]);
    } else if (greg) {
      y = kanjiToNumber(greg[1]);
      m = kanjiToNumber(greg[2]);
      d = kanjiToNumber(greg[3]);
    } else if (slash) {
      y = Number(slash[1]);
      m = Number(slash[2]);
      d = Number(slash[3]);
    }
  }
  if (!y || !m || !d) return null;
  const out = `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
  return isYmd(out) ? out : null;
}
