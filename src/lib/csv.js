// Xuất CSV (RFC 4180) kèm BOM để Excel mở đúng tiếng Việt và tiếng Nhật.

function cell(v) {
  if (v == null) return '';
  let s = Array.isArray(v) ? v.join(', ') : String(v);
  // Chặn "CSV injection": ô bắt đầu bằng = + - @ sẽ bị Excel coi là công thức.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {object[]} rows
 * @param {Array<{key: string, label: string, get?: (row: object) => any}>} columns
 */
export function toCSV(rows, columns) {
  const lines = [columns.map((c) => cell(c.label)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => cell(c.get ? c.get(row) : row[c.key])).join(','));
  }
  return `\ufeff${lines.join('\r\n')}\r\n`;
}
