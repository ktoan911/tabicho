// Đường dẫn ra ngoài app: thêm sự kiện vào Google Calendar, tra cứu trên Google.

import { addDays } from './dates.js';

/** Sự kiện cả ngày trong Google Calendar (ngày kết thúc trong URL là ngày liền sau, theo quy ước của Google). */
export function gcalUrl({ title, start, end = '', details = '', location = '' }) {
  const compact = (d) => d.replace(/-/g, '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${compact(start)}/${compact(addDays(end && end >= start ? end : start, 1))}` });
  if (details) q.set('details', details);
  if (location) q.set('location', location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

export const searchUrl = (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}`;
