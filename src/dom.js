// Dựng HTML an toàn: mọi giá trị chèn vào template đều được escape,
// trừ khi nó là kết quả của một template `html` khác hoặc được bọc bằng raw().

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

export class Safe {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

/** Đánh dấu một chuỗi là HTML tin cậy (chỉ dùng cho nội dung do chính app tạo ra). */
export const raw = (s) => new Safe(String(s ?? ''));

function render(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return esc(v);
}

/** Template literal: html`<p>${userText}</p>` — userText được escape tự động. */
export function html(strings, ...vals) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < vals.length) out += render(vals[i]);
  }
  return new Safe(out);
}

/** Thuộc tính boolean: ${attr('checked', cond)} */
export const attr = (name, on) => (on ? raw(` ${name}`) : '');

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ICONS = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  bag: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  torii: 'M3 5c3 1.2 15 1.2 18 0M4 9h16M7 5.6V20M17 5.6V20M10.5 9v3.5h3V9',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  edit: 'M4 20h4l10-10-4-4L4 16v4zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  locate: 'M12 2v4M12 18v4M2 12h4M18 12h4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  share: 'M12 15V4M8 8l4-4 4 4M5 12v8h14v-8',
  chart: 'M4 20V4M4 20h16M8 20v-6M12 20V9M16 20v-9',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  x: 'M6 6l12 12M18 6L6 18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.4-.9a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  heart: 'M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z',
  medal: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 13l-2 8 5-3 5 3-2-8',
  stamp: 'M8 4h8v6l2 4H6l2-4zM5 18h14v2H5z',
  print: 'M7 8V4h10v4M6 17H4V9h16v8h-2M7 14h10v6H7z',
  chat: 'M4 5h16v11H9l-5 4z',
  yen: 'M7 4l5 8 5-8M12 12v8M8 13h8M8 16.5h8',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.6 9.6a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.7M12 16.6h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  filter: 'M4 6h16l-6 7v6l-4-2v-4z',
  nav: 'M12 3l8 18-8-4-8 4z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  flag: 'M5 21V4M5 4h13l-3 4 3 4H5',
  temple: 'M12 2.500V6M3.500 10.500C7 9.800 10 8.200 12 6c2 2.200 5 3.800 8.500 4.500M6.500 10v4M17.500 10v4M3 17c3.800-.4 7-1.400 9-3 2 1.600 5.200 2.600 9 3M6.500 16.500V21h11v-4.500M10.500 21v-3h3v3',
  castle: 'M5 20V9h14v11zM5 9V5h3v2h2.500V5h3v2H16V5h3v4M10 20v-4a2 2 0 0 1 4 0v4',
  museum: 'M3 9l9-5 9 5zM5.500 9v8M10 9v8M14 9v8M18.500 9v8M3 20h18',
  town: 'M4 20V9h7M11 20V4h9v16M3 20h18M14.500 8h2M14.500 12h2M14.500 16h2M7 13h1M7 16.500h1',
  mountain: 'M3 19l6.500-12 4 7 2-3L21 19z',
  tree: 'M12 21v-8M12 15.500a5.500 5.500 0 0 0 5.500-5.500C17.500 6.500 15 3 12 3s-5.500 3.500-5.500 7a5.500 5.500 0 0 0 5.500 5.500zM12 12l2.500-2.500',
  onsen: 'M6 12.500c-1.300.8-2 1.700-2 2.800C4 18.500 7.600 20.500 12 20.500s8-2 8-5.200c0-1.100-.7-2-2-2.800M8 14c-1.500-2.300 1.500-3.700 0-6M12 14c-1.500-3 1.500-5 0-9M16 14c-1.500-2.300 1.500-3.700 0-6',
  food: 'M5 3v5a2.500 2.500 0 0 0 5 0V3M7.500 3v18M17.500 13H14c0-5 1.200-9 3.500-10zM17.500 13v8',
  bed: 'M3 19v-7h18v7M3 16h18M5 12V6h14v6M8 12V9.500h8V12',
  train: 'M7 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM5 11h14M8.500 14h.01M15.500 14h.01M8 17l-2 4M16 17l2 4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};

/** Biểu tượng nét mảnh 24×24, kế thừa màu chữ. */
export function icon(name, size = 20) {
  const d = ICONS[name] || ICONS.info;
  return raw(`<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`);
}

/** Nối các phần chữ không rỗng bằng dấu phân cách (mặc định là dấu phẩy). */
export const joinText = (parts, sep = ', ') => parts.filter((p) => p != null && p !== '').join(sep);

/** Như joinText nhưng giữ nguyên các mảnh HTML an toàn (Safe) và escape phần còn lại. */
export function joinHtml(parts, sep = ', ') {
  const list = parts.filter((p) => p != null && p !== '' && p !== false);
  return new Safe(list.map(render).join(esc(sep)));
}
