// Danh sách tệp offline trong sw.js phải khớp với mã nguồn hiện tại.
// Nếu bài này thất bại: chạy `npm run stamp` rồi commit lại. Quên bước đó thì người đã cài app
// sẽ không nhận được tệp mới khi không có mạng.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeStamp, stampedSource, shellFiles } from '../tools/stamp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('sw.js: danh sách tệp offline khớp với mã nguồn (chạy npm run stamp nếu lệch)', () => {
  const current = readFileSync(join(root, 'sw.js'), 'utf8');
  assert.equal(stampedSource(current, computeStamp()), current, 'sw.js đã cũ so với mã nguồn: chạy `npm run stamp`');
});

test('sw.js: mọi module mà app nạp đều nằm trong danh sách offline', () => {
  const files = new Set(shellFiles());
  const missing = [];
  for (const file of files) {
    if (!file.endsWith('.js')) continue;
    const source = readFileSync(join(root, file), 'utf8');
    for (const m of source.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = join(dirname(file), m[1]).replace(/\\/g, '/');
      if (!files.has(target)) missing.push(`${file} → ${m[1]}`);
    }
  }
  assert.deepEqual(missing, []);
  for (const must of ['index.html', 'css/app.css', 'src/main.js', 'vendor/leaflet/leaflet.js', 'manifest.webmanifest']) assert.ok(files.has(must), must);
});
