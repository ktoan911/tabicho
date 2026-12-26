// Chia sẻ một chuyến đi: bản văn bản ngắn và một trang HTML độc lập (kèm ảnh) gửi được cho bạn bè.

import { fmtDate, fmtDateLong, diffDays } from './dates.js';
import { fmtYen } from './text.js';
import { category } from '../models.js';
import { prefShortJa } from '../data/prefectures.js';

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Gom các lượt ghé của chuyến đi theo ngày.
 * @param {object[]} visits các lượt ghé thuộc chuyến (đã kèm `place`)
 * @returns {Array<{date: string, stops: object[]}>}
 */
export function groupByDay(visits) {
  const sorted = visits.slice().sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '99:99').localeCompare(b.time || '99:99') || (a.createdAt || '').localeCompare(b.createdAt || ''));
  const days = [];
  for (const v of sorted) {
    let day = days[days.length - 1];
    if (!day || day.date !== v.date) {
      day = { date: v.date, stops: [] };
      days.push(day);
    }
    day.stops.push(v);
  }
  return days;
}

export function tripRange(trip) {
  if (!trip.startDate) return '';
  if (!trip.endDate || trip.endDate === trip.startDate) return fmtDate(trip.startDate);
  return `${fmtDate(trip.startDate)} – ${fmtDate(trip.endDate)}`;
}

export function tripLength(trip) {
  if (!trip.startDate) return 0;
  return diffDays(trip.startDate, trip.endDate && trip.endDate >= trip.startDate ? trip.endDate : trip.startDate) + 1;
}

/** Bản tóm tắt dạng văn bản để dán vào tin nhắn. */
export function tripText(trip, days, { total = 0 } = {}) {
  const lines = [`${trip.name}${tripRange(trip) ? ` (${tripRange(trip)})` : ''}`];
  for (const day of days) {
    lines.push('', fmtDateLong(day.date));
    for (const s of day.stops) {
      const p = s.place;
      lines.push(`- ${s.time ? `${s.time} ` : ''}${p.name}${p.reading ? ` (${p.reading})` : ''}${p.pref ? `, ${prefShortJa(p.pref)}` : ''}`);
      if (s.notes) lines.push(`  ${s.notes.replace(/\n+/g, ' ')}`);
    }
  }
  if (trip.diary) lines.push('', trip.diary);
  if (total) lines.push('', `Tổng chi: ${fmtYen(total)}`);
  return lines.join('\n');
}

/**
 * Trang HTML độc lập của chuyến đi. Mọi nội dung người dùng nhập đều được escape.
 * @param {object} trip
 * @param {Array<{date, stops: Array<{place, time, notes, photos: string[]}>}>} days `photos` là data URL
 */
export function tripHtml(trip, days, { total = 0 } = {}) {
  const stop = (s) => {
    const cat = category(s.place.category);
    return `<article>
      <h3><span class="g">${escHtml(cat.glyph)}</span>${escHtml(s.place.name)}${s.place.reading ? ` <small>${escHtml(s.place.reading)}</small>` : ''}</h3>
      <p class="meta">${escHtml([s.time, cat.vi, prefShortJa(s.place.pref), s.place.city].filter(Boolean).join(' / '))}</p>
      ${s.notes ? `<p class="notes">${escHtml(s.notes)}</p>` : ''}
      ${s.photos?.length ? `<div class="photos">${s.photos.map((src) => `<img src="${escHtml(src)}" alt="">`).join('')}</div>` : ''}
    </article>`;
  };
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${escHtml(trip.name)}</title>
<style>
  body { margin: 0; background: #eef1f5; color: #14274e; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 20px 16px 48px; }
  header { background: #fff; border: 1px solid #d8dde5; border-bottom: 10px solid #257de0; border-radius: 6px; padding: 22px 16px 16px; text-align: center; }
  h1 { margin: 0; font-size: 28px; line-height: 1.25; }
  header p { margin: 6px 0 0; color: #5a6478; }
  h2 { margin: 28px 0 8px; font-size: 15px; color: #5a6478; }
  article { background: #fff; border: 1px solid #d8dde5; border-radius: 6px; padding: 14px 16px; margin-bottom: 10px; }
  h3 { margin: 0; font-size: 18px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  h3 small { font-weight: 400; font-size: 13px; color: #5a6478; }
  .g { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border: 3px solid #257de0; border-radius: 50%; font-size: 14px; flex: none; }
  .meta { margin: 4px 0 0; font-size: 13px; color: #5a6478; }
  .notes, .diary { white-space: pre-line; margin: 8px 0 0; }
  .photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 6px; margin-top: 10px; }
  .photos img { width: 100%; border-radius: 4px; display: block; }
  footer { margin-top: 28px; font-size: 13px; color: #5a6478; text-align: center; }
</style>
</head>
<body>
<main>
<header>
  <h1>${escHtml(trip.name)}</h1>
  <p>${escHtml([tripRange(trip), `${days.reduce((n, d) => n + d.stops.length, 0)} điểm dừng`, total ? `tổng chi ${fmtYen(total)}` : ''].filter(Boolean).join(' / '))}</p>
</header>
${trip.diary ? `<article style="margin-top:16px"><p class="diary">${escHtml(trip.diary)}</p></article>` : ''}
${days.map((d) => `<h2>${escHtml(fmtDateLong(d.date))}</h2>\n${d.stops.map(stop).join('\n')}`).join('\n')}
<footer>Tạo bằng Tabichō — sổ tay du lịch Nhật Bản</footer>
</main>
</body>
</html>
`;
}
