import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GUIDES, GUIDE_GROUPS, guideKey } from '../src/lib/guides.js';

const main = readFileSync('src/main.js', 'utf8');
const routes = [...main.matchAll(/^ {2}\['([^']+)', [\w.]+\],$/gm)].map((m) => m[1]);
const ui = readdirSync('src/ui').filter((f) => f !== 'guide.js').map((f) => readFileSync(`src/ui/${f}`, 'utf8')).join('\n') + main;

test('mọi màn hình đều có hướng dẫn, và hướng dẫn nào cũng ứng với một màn hình', () => {
  assert.ok(routes.length > 30);
  const without = routes.filter((r) => !guideKey(r));
  assert.deepEqual(without, ['print/goshuin', 'guide']);
  for (const key of Object.keys(GUIDES)) assert.ok(routes.includes(key), key);
});

test('trang Hướng dẫn liệt kê đủ mỗi mục đúng một lần', () => {
  assert.deepEqual(GUIDE_GROUPS.flatMap((g) => g.keys).sort(), Object.keys(GUIDES).sort());
});

test('nội dung đầy đủ, liên kết có thật, tên nút trong ngoặc kép có trên giao diện', () => {
  const said = new Set(['thêm các chùa này']); // câu lệnh mẫu, không phải nhãn
  for (const [key, g] of Object.entries(GUIDES)) {
    assert.ok(g.title && g.what && g.steps.length, key);
    for (const k of g.see || []) assert.ok(k === 'guide' || GUIDES[k], `${key}: liên kết ${k}`);
    for (const [, label] of [g.what, ...g.steps, ...(g.tips || [])].join('\n').matchAll(/“([^”]+)”/g)) {
      if (!said.has(label)) assert.ok(ui.includes(label), `${key}: không thấy nút “${label}”`);
    }
  }
});
