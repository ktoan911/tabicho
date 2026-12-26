// Ngày/tháng không kèm năm, dùng cho mùa đẹp và lễ hội hằng năm. Lưu dạng 'MM-DD', hiển thị dạng 'DD/MM'.

/** 'ngày/tháng' người dùng gõ (20/11, 5-12, 3.4) → 'MM-DD'; sai định dạng → ''. */
export function parseDayMonth(text) {
  const m = /^\s*(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*$/.exec(String(text || ''));
  if (!m) return '';
  const d = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]) return '';
  return `${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 'MM-DD' → 'D/M' để hiển thị và điền lại vào form. */
export function showDayMonth(md) {
  return /^\d{2}-\d{2}$/.test(md || '') ? `${Number(md.slice(3))}/${Number(md.slice(0, 2))}` : '';
}
