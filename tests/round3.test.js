// Tavily, NAVITIME có vé tháng, romaji trên bản đồ, và các hàm trung gian.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchConfig, searchReady, searchWeb, tavilyNotes } from '../src/lib/search.js';
import { findRoutes, passOptions, parseItem } from '../src/lib/navitime.js';
import { romajiStyle } from '../src/lib/romaji-map.js';
import { romajiName } from '../src/lib/text.js';
import { readingsPrompt, readingsResult, nearbyQueries, tourQueries } from '../src/lib/ai-prompts.js';
import { fareQueries } from '../src/lib/fares.js';
import { POST as tavilyRelay } from '../api/tavily.js';
import { POST as tursoRelay } from '../api/turso.js';

const reply = (status, json) => ({ status, ok: status < 300, json: async () => json });
const HIT = { answer: 'Có tuyết.', results: [{ title: 'A', url: 'https://a.jp', content: 'x'.repeat(5000) }, { title: 'A2', url: 'https://a.jp', content: 'trùng' }, { title: 'J', url: 'javascript:1', content: '' }] };

test('Tavily: gửi đúng key và câu tìm, một câu hỏng vẫn dùng câu còn lại', async () => {
  const cfg = searchConfig({ tavilyKey: ' tvly-1 ' });
  assert.ok(searchReady(cfg));
  assert.ok(!searchReady(searchConfig({})));
  const calls = [];
  const out = await searchWeb(cfg, { question: 'dài', queries: ['một', 'hai'] }, { fetchImpl: async (u, i) => { calls.push([u, i]); return calls.length === 1 ? reply(500, {}) : reply(200, HIT); } });
  assert.deepEqual(calls.map(([u, i]) => [u, i.headers.Authorization, JSON.parse(i.body).query]), [['https://api.tavily.com/search', 'Bearer tvly-1', 'một'], ['https://api.tavily.com/search', 'Bearer tvly-1', 'hai']]);
  assert.deepEqual(out.sources, [{ title: 'A', url: 'https://a.jp' }]);
  assert.match(out.text, /^## hai\nCó tuyết\./);
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(401, { detail: { error: 'bad key' } }) }), (e) => e.code === 'auth' && /bad key/.test(e.message));
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(432, {}) }), (e) => e.code === 'rate');
  await assert.rejects(searchWeb(cfg, 'x', { fetchImpl: async () => reply(200, { results: [] }) }), (e) => e.code === 'empty');
});

test('Tavily: có cả hai key thì Google trước, Google hỏng thì sang Tavily', async () => {
  const hosts = [];
  const out = await searchWeb(searchConfig({ tavilyKey: 't', searchKey: 'g' }), 'x', { fetchImpl: async (u) => { hosts.push(new URL(u).host); return /google/.test(u) ? reply(403, {}) : reply(200, HIT); } });
  assert.deepEqual(hosts, ['generativelanguage.googleapis.com', 'api.tavily.com']);
  assert.equal(out.sources.length, 1);
});

test('Tavily: trình duyệt chặn gọi thẳng thì đi qua hàm trung gian, và nhớ cho lần sau', async () => {
  const urls = [];
  const fetchImpl = async (u) => { urls.push(u); if (/^https/.test(u)) throw new TypeError('CORS'); return reply(200, HIT); };
  await searchWeb(searchConfig({ tavilyKey: 't' }), 'x', { fetchImpl });
  await searchWeb(searchConfig({ tavilyKey: 't' }), 'y', { fetchImpl });
  assert.deepEqual(urls, ['https://api.tavily.com/search', 'api/tavily', 'api/tavily']);
});

test('ghi chú tìm web không vượt quá độ dài cho phép; câu tìm ngắn gọn', () => {
  const many = Array.from({ length: 3 }, (_, i) => ({ answer: 'a'.repeat(3000), results: Array.from({ length: 6 }, (_x, j) => ({ title: 't', url: `https://${i}-${j}.jp`, content: 'c'.repeat(4000) })) }));
  assert.ok(tavilyNotes(['a', 'b', 'c'], many).text.length <= 13000);
  const all = [...nearbyQueries({ around: '日光', request: 'z'.repeat(900) }), ...fareQueries({ from: '中野', to: '鎌倉', pass: { from: '中野', to: '新宿' } })];
  assert.ok(all.every((q) => q.length < 380));
  assert.equal(fareQueries({ from: '中野', to: '鎌倉', pass: { from: '中野', to: '新宿' } }).length, 2);
  assert.ok(tourQueries({ area: '日光', origin: '東京', startDate: '2027-01-10' }).every((q) => q.length < 380));
});

test('hàm trung gian: chỉ nhận từ chính trang này, đúng nơi đến, và chuyển tiếp nguyên vẹn', async () => {
  const req = (headers = {}, body = '{}') => new Request('https://app.example/api', { method: 'POST', headers: { host: 'app.example', origin: 'https://app.example', authorization: 'Bearer 12345678', ...headers }, body });
  const real = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (u, i) => { sent.push([String(u), i.headers.Authorization, i.body]); return new Response('{"ok":1}', { status: 207 }); };
  try {
    assert.equal((await tavilyRelay(req({ origin: 'https://evil.example' }))).status, 403);
    assert.equal((await tavilyRelay(req({ authorization: '' }))).status, 401);
    assert.equal((await tavilyRelay(req({}, 'x'.repeat(4001)))).status, 413);
    for (const h of ['', 'evil.example', 'turso.io.evil.example', 'a.turso.io/x', 'a.turso.io@evil.example']) assert.equal((await tursoRelay(req({ 'x-turso-host': h }))).status, 400);
    assert.equal(sent.length, 0);
    const res = await tursoRelay(req({ 'x-turso-host': 'a-b.aws-ap-northeast-1.turso.io' }, '{"a":1}'));
    assert.deepEqual([res.status, await res.text()], [207, '{"ok":1}']);
    assert.deepEqual(sent, [['https://a-b.aws-ap-northeast-1.turso.io/v2/pipeline', 'Bearer 12345678', '{"a":1}']]);
  } finally {
    globalThis.fetch = real;
  }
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
  // Không khai vé tháng: chỉ có `sections`, kèm phụ phí tàu nhanh.
  const plain = parseItem({ summary: { move: { time: 9, fare: { unit_0: 1000 } } }, sections: [pt('A', '1'), mv('特急', { fare: { unit_0: 1000 }, fare_detail: [{ id: '130', fare: 760, default_extra_fare: true }, { id: '133', fare: 1500 }] }), pt('B', '2')] });
  assert.deepEqual([plain.total, plain.pay, plain.covered], [1760, 1760, false]);
});

test('NAVITIME: gửi đoạn vé tháng, xếp theo số tiền còn trả, báo lỗi rõ ràng', async () => {
  const urls = [];
  const dear = { ...ITEM, summary: { move: { time: 20, fare: { unit_48: 500, unit_114: 400 } } } };
  const pass = [{ link: '113', start: '1', goal: '2', direction: 'up' }];
  const out = await findRoutes('k', { from: { nodeId: '1' }, to: { lat: 35.65, lng: 139.7 }, date: '2027-01-10', time: '08:00', pass }, { fetchImpl: async (u, i) => { urls.push([new URL(u), i]); return reply(200, { items: [dear, ITEM, ITEM] }); } });
  const [url, init] = urls[0];
  assert.deepEqual(['start', 'goal', 'start_time', 'order'].map((k) => url.searchParams.get(k)), ['1', '35.650000,139.700000', '2027-01-10T08:00:00', 'commuter_pass_price']);
  assert.deepEqual(JSON.parse(url.searchParams.get('commuter_pass')), pass);
  assert.equal(init.headers['X-RapidAPI-Key'], 'k');
  assert.ok(!url.href.includes('key='));
  assert.equal(out.passApplied, true);
  assert.deepEqual(out.routes.map((r) => r.pay), [168, 400]);
  await assert.rejects(findRoutes('k', { from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(403, { message: 'You are not subscribed to this API.' }) }), (e) => e.code === 'auth' && /not subscribed/.test(e.message));
  await assert.rejects(findRoutes('k', { from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(429, {}) }), (e) => e.code === 'rate');
});

test('NAVITIME: các tuyến để chọn làm vé tháng, kèm mọi ga ở giữa', async () => {
  const item = { summary: { move: { time: 25 } }, sections: [pt('北千住', '1'), mv('東京メトロ千代田線', { links: [{ id: '113', direction: 'up', from: { id: '1' }, to: { id: '2' } }], calling_at: [{ name: '北千住', node_id: '1' }, { name: '大手町', node_id: '9', coord: { lat: 35.68, lon: 139.76 } }, { name: '表参道', node_id: '2' }] }), pt('表参道', '2')] };
  const [o, ...rest] = await passOptions('k', { from: { nodeId: '1' }, to: { nodeId: '2' }, date: '2027-01-10' }, { fetchImpl: async () => reply(200, { items: [item, item] }) });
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
