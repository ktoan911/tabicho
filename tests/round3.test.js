// Tavily, NAVITIME có vé tháng, romaji trên bản đồ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchReady, searchWeb, tavilyNotes } from '../src/lib/search.js';
import { findRoutes, passOptions, parseItem } from '../src/lib/navitime.js';
import { romajiStyle } from '../src/lib/romaji-map.js';
import { romajiName } from '../src/lib/text.js';
import { readingsPrompt, readingsResult, nearbyQueries, tourQueries } from '../src/lib/ai-prompts.js';
import { fareQueries } from '../src/lib/fares.js';

const reply = (status, json) => ({ status, ok: status < 300, json: async () => json });
const HIT = { answer: 'Có tuyết.', results: [{ title: 'A', url: 'https://a.jp', content: 'x'.repeat(5000) }, { title: 'A2', url: 'https://a.jp', content: 'trùng' }, { title: 'J', url: 'javascript:1', content: '' }] };

test('Tavily: gửi đúng câu tìm, một câu hỏng vẫn dùng câu còn lại', async () => {
  const cfg = { tavily: true };
  assert.ok(searchReady(cfg));
  assert.ok(!searchReady({}));
  const calls = [];
  const out = await searchWeb(cfg, { question: 'dài', queries: ['một', 'hai'] }, { fetchImpl: async (u, i) => { calls.push([u, i]); return calls.length === 1 ? reply(500, {}) : reply(200, HIT); } });
  assert.deepEqual(calls.map(([u, i]) => [u, JSON.parse(i.body).query]), [['api/tavily', 'một'], ['api/tavily', 'hai']]);
  assert.deepEqual(out.sources, [{ title: 'A', url: 'https://a.jp' }]);
  assert.match(out.text, /^## hai\nCó tuyết\./);
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(401, { detail: { error: 'bad key' } }) }), (e) => e.code === 'auth' && /bad key/.test(e.message));
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(432, {}) }), (e) => e.code === 'rate');
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(200, { results: [] }) }), (e) => e.code === 'empty');
});

test('Tavily: có cả hai key thì Google trước, Google hỏng thì sang Tavily', async () => {
  const hosts = [];
  const out = await searchWeb({ tavily: true, gemini: true }, 'x', { fetchImpl: async (u) => { hosts.push(u.split('?')[0]); return /gemini/.test(u) ? reply(403, {}) : reply(200, HIT); } });
  assert.deepEqual(hosts, ['api/gemini', 'api/tavily']);
  assert.equal(out.sources.length, 1);
});

test('ghi chú tìm web không vượt quá độ dài cho phép; câu tìm ngắn gọn', () => {
  const many = Array.from({ length: 3 }, (_, i) => ({ answer: 'a'.repeat(3000), results: Array.from({ length: 6 }, (_x, j) => ({ title: 't', url: `https://${i}-${j}.jp`, content: 'c'.repeat(4000) })) }));
  assert.ok(tavilyNotes(['a', 'b', 'c'], many).text.length <= 13000);
  const all = [...nearbyQueries({ around: '日光', request: 'z'.repeat(900) }), ...fareQueries({ from: '中野', to: '鎌倉', pass: { from: '中野', to: '新宿' } })];
  assert.ok(all.every((q) => q.length < 380));
  assert.equal(fareQueries({ from: '中野', to: '鎌倉', pass: { from: '中野', to: '新宿' } }).length, 2);
  assert.ok(tourQueries({ area: '日光', origin: '東京', startDate: '2027-01-10' }).every((q) => q.length < 380));
});

// Dựng theo ví dụ trong tài liệu NAVITIME: vé tháng 北千住–表参道, đi tới 渋谷.
const pt = (name, node_id) => ({ type: 'point', name, node_id, coord: { lat: 35.7, lon: 139.8 } });
const mv = (line_name, transport, more = {}) => ({ type: 'move', line_name, time: 10, transport, ...more });
const ITEM = {
  summary: { move: { time: 40, fare: { unit_0: 250, unit_48: 242, unit_112: 170, unit_113: 0, unit_114: 168 } } },
  fares: [pt('北千住', '1'), mv('東京メトロ千代田線', { fare: { unit_113: 0 } }, { use_commuter_pass: true }), pt('表参道', '2'), mv('東京メトロ銀座線', { fare: { unit_112: 170, unit_114: 168 } }, { use_commuter_pass: false }), pt('渋谷', '3')],
  sections: [pt('北千住', '1'), mv('東京メトロ千代田線', { fare: { unit_0: 250, unit_48: 242 } }), pt('表参道', '2'), { type: 'move', line_name: '徒歩', time: 3 }, pt('表参道', '2'), mv('東京メトロ銀座線', { fare: {} }), pt('渋谷', '3')],
};

test('NAVITIME: trừ vé tháng, cộng phụ phí, lấy cách rẻ hơn', () => {
  const r = parseItem(ITEM);
  assert.deepEqual([r.total, r.pay, r.covered, r.minutes], [242, 168, true, 40]);
  assert.deepEqual(r.legs.map((l) => [l.from, l.to, l.fare, l.covered]), [['北千住', '表参道', 0, true], ['表参道', '渋谷', 168, false]]);
  // Vé suốt rẻ hơn tiền phần ngoài vé tháng: trả giá vé suốt.
  assert.equal(parseItem({ ...ITEM, summary: { move: { fare: { unit_48: 150, unit_114: 168 } } } }).pay, 150);
  // Tàu chạy thẳng qua ga cuối của vé (中野–新宿): cờ vé tháng vẫn bật cho 新宿–東京, nhưng đoạn đó phải trả tiền.
  const past = parseItem({ summary: { move: { fare: { unit_48: 1034, unit_113: 0, unit_114: 1034 } } }, fares: [pt('中野', '1'), mv('中央線', { fare: { unit_113: 0 } }, { use_commuter_pass: true }), pt('新宿', '2'), mv('中央線', { fare: { unit_114: 0 }, fare_break: { unit_114: false } }, { use_commuter_pass: true }), pt('東京', '3'), mv('横須賀線', { fare: { unit_112: 1040, unit_114: 1034 } }), pt('鎌倉', '4')], sections: [] });
  assert.deepEqual(past.legs.map((l) => [l.covered, l.joined, l.fare]), [[true, false, 0], [false, true, null], [false, false, 1034]]);
  assert.deepEqual([past.total, past.pay, past.covered], [1034, 1034, false]);
  // Không khai vé tháng: chỉ có `sections`, kèm phụ phí tàu nhanh.
  const plain = parseItem({ summary: { move: { time: 9, fare: { unit_0: 1000 } } }, sections: [pt('A', '1'), mv('特急', { fare: { unit_0: 1000 }, fare_detail: [{ id: '130', fare: 760, default_extra_fare: true }, { id: '133', fare: 1500 }] }), pt('B', '2')] });
  assert.deepEqual([plain.total, plain.pay, plain.covered], [1760, 1760, false]);
});

test('NAVITIME: gửi đoạn vé tháng, xếp theo số tiền còn trả, báo lỗi rõ ràng', async () => {
  const urls = [];
  const dear = { ...ITEM, summary: { move: { time: 20, fare: { unit_48: 500, unit_114: 400 } } } };
  const pass = [{ link: '113', start: '1', goal: '2', direction: 'up' }];
  const out = await findRoutes({ from: { nodeId: '1' }, to: { lat: 35.65, lng: 139.7 }, date: '2027-01-10', time: '08:00', pass }, { fetchImpl: async (u) => { urls.push(new URL(u, 'https://app.example/')); return reply(200, { items: [dear, ITEM, ITEM] }); } });
  const [url] = urls;
  assert.deepEqual(['start', 'goal', 'start_time', 'order'].map((k) => url.searchParams.get(k)), ['1', '35.650000,139.700000', '2027-01-10T08:00:00', 'commuter_pass_price']);
  assert.deepEqual(JSON.parse(url.searchParams.get('commuter_pass')), pass);
  assert.equal(url.pathname, '/api/navitime');
  assert.equal(out.passApplied, true);
  assert.deepEqual(out.routes.map((r) => r.pay), [168, 400]);
  await assert.rejects(findRoutes({ from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(403, { message: 'You are not subscribed to this API.' }) }), (e) => e.code === 'auth' && /not subscribed/.test(e.message));
  await assert.rejects(findRoutes({ from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(429, {}) }), (e) => e.code === 'rate');
});

test('NAVITIME: các tuyến để chọn làm vé tháng, kèm mọi ga ở giữa', async () => {
  const item = { summary: { move: { time: 25 } }, sections: [pt('北千住', '1'), mv('東京メトロ千代田線', { links: [{ id: '113', direction: 'up', from: { id: '1' }, to: { id: '2' } }], calling_at: [{ name: '北千住', node_id: '1' }, { name: '大手町', node_id: '9', coord: { lat: 35.68, lon: 139.76 } }, { name: '表参道', node_id: '2' }] }), pt('表参道', '2')] };
  const [o, ...rest] = await passOptions({ from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(200, { items: [item, item] }) });
  assert.equal(rest.length, 0);
  assert.deepEqual(o.links, [{ link: '113', start: '1', goal: '2', direction: 'up' }]);
  assert.deepEqual(o.stations.map((s) => s.name), ['北千住', '大手町', '表参道']);
  assert.deepEqual([o.stations[1].lat, o.lines[0], o.changes.length], [35.68, '東京メトロ千代田線', 0]);
});

test('romaji: tên địa điểm, nhãn bản đồ, cách đọc do AI ghi', () => {
  assert.equal(romajiName({ name: '清水寺', reading: 'Kiyomizu-dera' }), 'Kiyomizu-dera');
  assert.equal(romajiName({ name: '清水寺', reading: 'きよみずでら' }), 'Kiyomizudera');
  assert.equal(romajiName({ name: 'ユニバーサル' }).toLowerCase(), 'yunibaasaru');
  assert.equal(romajiName({ name: 'Tokyo Tower' }), 'Tokyo Tower');
  assert.equal(romajiName({ name: '清水寺' }), '');
  assert.equal(romajiName(null), '');

  const style = { version: 8, layers: [{ id: 'a', type: 'fill' }, { id: 'b', type: 'symbol', layout: { 'text-field': ['concat', ['get', 'name:latin'], '\n', ['get', 'name:nonlatin']], 'text-size': 12 } }, { id: 'c', type: 'symbol', layout: { 'text-field': ['get', 'ref'] } }] };
  const out = romajiStyle(style);
  assert.doesNotMatch(JSON.stringify(out.layers[1]), /nonlatin|"name"/);
  assert.equal(out.layers[1].layout['text-size'], 12);
  assert.deepEqual([out.layers[0], out.layers[2]], [style.layers[0], style.layers[2]]);

  const p = readingsPrompt([{ name: '清水寺', where: 'Kyoto' }, { name: '謎' }]);
  assert.match(p.messages[1].content, /1\. .*清水寺[\s\S]*2\. /);
  assert.deepEqual([...readingsResult({ readings: [{ n: 1, reading: 'Tōdai-ji' }, { n: 2, reading: '謎' }, { n: 3, reading: 'X' }, { n: 2, reading: null }] }, 2)], [[0, 'Tōdai-ji']]);
});
