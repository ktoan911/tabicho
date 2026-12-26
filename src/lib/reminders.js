// Lịch nhắc: goshuin giới hạn, lễ hội, ngày lễ hằng tháng, và hạn mang trả omamori.
// App không có máy chủ nên không tự gửi thông báo đẩy; lịch nhắc hiện trong app
// và có thể xuất ra tệp .ics để lịch của điện thoại nhắc thay.

import { addDays, diffDays, toDate, ymd, isYmd } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');

function clampDay(year, month, day) {
  const last = new Date(year, month, 0).getDate();
  return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
}

/**
 * Lần diễn ra kế tiếp (đang diễn ra hoặc sắp tới) của một lịch nhắc tính từ ngày `from`.
 * reminder = { repeat: 'none'|'yearly'|'monthly', startDate, endDate? }
 * @returns {{start: string, end: string} | null}
 */
export function nextOccurrence(reminder, from) {
  const { startDate } = reminder;
  if (!isYmd(startDate)) return null;
  const endDate = isYmd(reminder.endDate) && reminder.endDate >= startDate ? reminder.endDate : startDate;
  const span = diffDays(startDate, endDate);
  const repeat = reminder.repeat || 'none';

  if (repeat === 'none') return endDate >= from ? { start: startDate, end: endDate } : null;

  const [, sm, sd] = startDate.split('-').map(Number);
  const f = toDate(from);
  if (repeat === 'yearly') {
    for (let y = f.getFullYear() - 1; y <= f.getFullYear() + 1; y++) {
      const start = clampDay(y, sm, sd);
      const end = addDays(start, span);
      if (end >= from && start >= startDate) return { start, end };
    }
    // Lịch bắt đầu trong tương lai xa hơn 1 năm
    return { start: startDate, end: endDate };
  }
  if (repeat === 'monthly') {
    const monthSpan = Math.min(span, 27);
    for (let i = -1; i <= 1; i++) {
      const d = new Date(f.getFullYear(), f.getMonth() + i, 1);
      const start = clampDay(d.getFullYear(), d.getMonth() + 1, sd);
      const end = addDays(start, monthSpan);
      if (end >= from && start >= startDate) return { start, end };
    }
    return { start: startDate, end: addDays(startDate, monthSpan) };
  }
  return null;
}

/**
 * Trạng thái so với hôm nay.
 * 'active' đang diễn ra · 'soon' trong khoảng nhắc trước · 'later' còn xa · 'overdue' đã quá hạn
 */
export function statusOf(occ, today, leadDays = 7) {
  if (!occ) return 'done';
  if (occ.end < today) return 'overdue';
  if (occ.start <= today) return 'active';
  return diffDays(today, occ.start) <= leadDays ? 'soon' : 'later';
}

/**
 * Danh sách việc sắp tới, gộp lịch nhắc và hạn trả omamori, sắp theo ngày.
 * @returns {Array<{id, title, kind, start, end, status, daysUntil, placeId?, charmId?, reminder?}>}
 */
export function upcoming(reminders, charms, today, horizonDays = 60) {
  const out = [];
  for (const r of reminders || []) {
    const occ = nextOccurrence(r, today);
    if (!occ) continue;
    const lead = r.leadDays ?? 7;
    const status = statusOf(occ, today, lead);
    const daysUntil = diffDays(today, occ.start);
    if (daysUntil > horizonDays) continue;
    out.push({ id: r.id, title: r.title, kind: r.kind || 'other', start: occ.start, end: occ.end, status, daysUntil, placeId: r.placeId || null, reminder: r });
  }
  for (const c of charms || []) {
    if (c.returned || !isYmd(c.returnBy)) continue;
    const daysUntil = diffDays(today, c.returnBy);
    if (daysUntil > horizonDays) continue;
    out.push({
      id: `charm:${c.id}`,
      title: `Mang trả omamori: ${c.name || 'omamori'}`,
      kind: 'omamori',
      start: c.returnBy,
      end: c.returnBy,
      status: daysUntil < 0 ? 'overdue' : daysUntil <= 30 ? 'soon' : 'later',
      daysUntil,
      placeId: c.placeId || null,
      charmId: c.id,
    });
  }
  const rank = { overdue: 0, active: 1, soon: 2, later: 3 };
  return out.sort((a, b) => rank[a.status] - rank[b.status] || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

// ---- Xuất iCalendar (.ics) ----

function icsEscape(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Gập dòng theo RFC 5545: tối đa 75 byte UTF-8 mỗi dòng, không cắt giữa một ký tự. */
function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75;
    if (bytes + n > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const icsDate = (s) => s.replace(/-/g, '');

/**
 * @param {object[]} reminders
 * @param {object[]} charms
 * @param {(placeId: string) => string} placeName
 */
export function toICS(reminders, charms, placeName = () => '', now = new Date()) {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tabicho//Lich nhac//VI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Tabichō'];

  const event = ({ uid, title, start, end, rrule, desc, location, lead }) => {
    lines.push('BEGIN:VEVENT', `UID:${uid}@tabicho`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(start)}`, `DTEND;VALUE=DATE:${icsDate(addDays(end, 1))}`,
      `SUMMARY:${icsEscape(title)}`);
    if (rrule) lines.push(`RRULE:${rrule}`);
    if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
    if (location) lines.push(`LOCATION:${icsEscape(location)}`);
    lines.push('TRANSP:TRANSPARENT');
    if (lead > 0) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(title)}`, `TRIGGER:-P${lead}D`, 'END:VALARM');
    lines.push('END:VEVENT');
  };

  for (const r of reminders || []) {
    if (!isYmd(r.startDate)) continue;
    const end = isYmd(r.endDate) && r.endDate >= r.startDate ? r.endDate : r.startDate;
    const span = diffDays(r.startDate, end);
    event({
      uid: `reminder-${r.id}`,
      title: r.title,
      start: r.startDate,
      end: r.repeat === 'monthly' ? addDays(r.startDate, Math.min(span, 27)) : end,
      rrule: r.repeat === 'yearly' ? 'FREQ=YEARLY' : r.repeat === 'monthly' ? 'FREQ=MONTHLY' : '',
      desc: r.notes,
      location: r.placeId ? placeName(r.placeId) : '',
      lead: r.leadDays ?? 7,
    });
  }
  for (const c of charms || []) {
    if (c.returned || !isYmd(c.returnBy)) continue;
    event({
      uid: `charm-${c.id}`,
      title: `Mang trả omamori: ${c.name || 'omamori'}`,
      start: c.returnBy,
      end: c.returnBy,
      desc: c.notes,
      location: c.placeId ? placeName(c.placeId) : c.placeName || '',
      lead: 14,
    });
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** Ngày mặc định nên mang trả omamori: một năm sau ngày nhận. */
export function defaultReturnBy(date) {
  if (!isYmd(date)) return '';
  const d = toDate(date);
  d.setFullYear(d.getFullYear() + 1);
  return ymd(d);
}
