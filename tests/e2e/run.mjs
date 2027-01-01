#!/usr/bin/env node
// Kiểm thử đầu-cuối: chạy app thật trong Chrome (qua Playwright) và đi hết các luồng chính.
// Mọi dịch vụ ngoài (nền bản đồ, Nominatim, Open-Meteo, DeepInfra, Gemini, Tavily, NAVITIME, Turso) đều được giả lập nên không cần mạng.
//
// Chạy:  node tests/e2e/run.mjs            (cần `npm i -D playwright`, hoặc đặt PLAYWRIGHT_DIR)
// Biến môi trường: CHROME_PATH (đường dẫn Chrome), SHOTS (thư mục lưu ảnh chụp màn hình),
// KEEP_GOING=1 (bước hỏng thì ghi lại rồi chạy tiếp, để xem hết lỗi trong một lần)

import { createHrana } from '../hrana.mjs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readZip } from '../../src/lib/zip.js';

const root = join(fileURLToPath(import.meta.url), '..', '..', '..');
const SHOTS = process.env.SHOTS || '';

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const require = createRequire(process.env.PLAYWRIGHT_DIR || '/opt/npm-tools/node_modules/');
    return require('playwright');
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// Key nằm ở "máy chủ" này. Trang web không được thấy chúng, cũng không được gọi thẳng các dịch vụ cần key.
const PASSWORD = 'mat-khau-dai-123';
const KEYS = { DEEPINFRA_API_KEY: 'sk-test-123', TURSO_DATABASE_URL: 'libsql://test-db.turso.io', TURSO_AUTH_TOKEN: 'turso-token-1', TAVILY_API_KEY: 'tvly-789', GEMINI_API_KEY: 'g-key-456', NAVITIME_RAPIDAPI_KEY: 'rapid-321' };
const SECRET = /sk-test-123|turso-token-1|tvly-789|g-key-456|rapid-321|mat-khau-dai/;
const setEnv = (names) => { for (const k of Object.keys(KEYS)) if (names.includes(k)) process.env[k] = KEYS[k]; else delete process.env[k]; };
setEnv([]);
delete process.env.APP_PASSWORD;
let swTail = ''; // đổi chuỗi này là trình duyệt thấy một bản app mới
const apiAnswers = [];
const upstream = [];
/** Giả lập một dịch vụ ngoài mà hàm trong api/ gọi tới; r có cùng dạng với route của Playwright. */
const mockUpstream = (prefix, fn) => upstream.push([prefix, fn]);
globalThis.fetch = async (url, init = {}) => {
  const hit = upstream.find(([prefix]) => String(url).startsWith(prefix));
  if (!hit) throw new TypeError(`không có mạng: ${url}`);
  const headers = Object.fromEntries(new Headers(init.headers));
  const request = { url: () => String(url), method: () => init.method || 'GET', headers: () => headers, postDataJSON: () => JSON.parse(typeof init.body === 'string' ? init.body : Buffer.from(init.body).toString()) };
  let out;
  await hit[1]({ request: () => request, fulfill: (o) => { out = new Response(o.body, { status: o.status, headers: { 'content-type': o.contentType } }); }, abort: () => {} });
  if (!out) throw new TypeError('mất mạng');
  return out;
};

function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const api = /^\/api\/([a-z]+)$/.exec(path);
      if (api) {
        // Chạy đúng hàm sẽ chạy trên Vercel.
        const handler = (await import(`../../api/${api[1]}.js`))[req.method];
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const out = await handler(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
        const answer = Buffer.from(await out.arrayBuffer());
        apiAnswers.push(answer.toString('latin1'));
        res.writeHead(out.status, Object.fromEntries(out.headers));
        res.end(answer);
        return;
      }
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root)) throw new Error('forbidden');
      let body = await readFile(file);
      if (path === '/sw.js') body = Buffer.concat([body, Buffer.from(swTail)]);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---- JPEG kèm EXIF (ngày chụp 2025-11-03 14:25, GPS ngay cạnh 清水寺) ----
function exifSegment() {
  const tiff = new DataView(new ArrayBuffer(190));
  const u16 = (o, v) => tiff.setUint16(o, v, true);
  const u32 = (o, v) => tiff.setUint32(o, v, true);
  const ascii = (o, s) => [...s].forEach((ch, i) => tiff.setUint8(o + i, ch.charCodeAt(0)));
  const entry = (o, tag, type, count, value, inline) => { u16(o, tag); u16(o + 2, type); u32(o + 4, count); if (inline) inline(o + 8); else u32(o + 8, value); };
  ascii(0, 'II'); u16(2, 42); u32(4, 8);
  u16(8, 2); entry(10, 0x8769, 4, 1, 50); entry(22, 0x8825, 4, 1, 88); u32(34, 0);
  u16(50, 1); entry(52, 0x9003, 2, 20, 68); u32(64, 0); ascii(68, '2025:11:03 14:25:09');
  u16(88, 4); entry(90, 1, 2, 2, 0, (p) => ascii(p, 'N')); entry(102, 2, 5, 3, 142); entry(114, 3, 2, 2, 0, (p) => ascii(p, 'E')); entry(126, 4, 5, 3, 166); u32(138, 0);
  [[34, 1], [59, 1], [414, 10]].forEach(([n, d], i) => { u32(142 + i * 8, n); u32(146 + i * 8, d); });
  [[135, 1], [47, 1], [6, 1]].forEach(([n, d], i) => { u32(166 + i * 8, n); u32(170 + i * 8, d); });
  const body = Buffer.from(tiff.buffer);
  const head = Buffer.from([0xff, 0xe1, (body.length + 8) >> 8, (body.length + 8) & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  return Buffer.concat([head, body]);
}

async function makeJpeg(page, { exif = false, label = 'TEST' } = {}) {
  const b64 = await page.evaluate((text) => {
    const c = document.createElement('canvas');
    c.width = 900; c.height = 1200;
    const g = c.getContext('2d');
    g.fillStyle = '#f6f1e3'; g.fillRect(0, 0, 900, 1200);
    g.fillStyle = '#c8321e'; g.fillRect(300, 400, 300, 300);
    g.fillStyle = '#111'; g.font = 'bold 90px sans-serif'; g.fillText(text, 120, 220);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  }, label);
  const jpeg = Buffer.from(b64, 'base64');
  const buffer = exif ? Buffer.concat([jpeg.subarray(0, 2), exifSegment(), jpeg.subarray(2)]) : jpeg;
  return { name: `${label}.jpg`, mimeType: 'image/jpeg', buffer };
}

const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const NOMINATIM = {
  kiyomizu: { lat: '34.994856', lon: '135.785046', name: '清水寺', category: 'amenity', type: 'place_of_worship', display_name: '清水寺, 清水坂, 東山区, 京都市, 京都府, 日本', address: { amenity: '清水寺', city_district: '東山区', city: '京都市', province: '京都府', 'ISO3166-2-lvl4': 'JP-26', country_code: 'jp' } },
  yasaka: { lat: '35.003658', lon: '135.778553', name: '八坂神社', category: 'amenity', type: 'place_of_worship', display_name: '八坂神社, 祇園町北側, 東山区, 京都市, 京都府, 日本', address: { city_district: '東山区', city: '京都市', province: '京都府', 'ISO3166-2-lvl4': 'JP-26', country_code: 'jp' } },
  kinkaku: { lat: '35.039370', lon: '135.729243', name: '金閣寺', category: 'tourism', type: 'attraction', display_name: '金閣寺, 北区, 京都市, 京都府, 日本', address: { city_district: '北区', city: '京都市', province: '京都府', 'ISO3166-2-lvl4': 'JP-26', country_code: 'jp' } },
  nezu: { lat: '35.720190', lon: '139.760700', name: '根津神社', category: 'amenity', type: 'place_of_worship', display_name: '根津神社, 根津, 文京区, 東京都, 日本', address: { city: '文京区', province: '東京都', 'ISO3166-2-lvl4': 'JP-13', country_code: 'jp' } },
};

const steps = [];
const step = async (name, fn) => {
  const t = Date.now();
  if (process.env.KEEP_GOING) {
    try { await fn(); } catch (e) { console.log(`✘ ${name}: ${String(e.stack || e).slice(0, 700)}`); process.exitCode = 1; await page.reload(); await page.waitForTimeout(500); }
    steps.push(name);
    return;
  }
  await fn();
  steps.push(name);
  console.log(`✔ ${name} (${Date.now() - t} ms)`);
};

const { chromium } = await loadPlaywright();
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
const chromePath = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, locale: 'vi-VN', timezoneId: 'Asia/Tokyo',
  permissions: ['geolocation', 'clipboard-read', 'clipboard-write', 'microphone'], geolocation: { latitude: 34.99490, longitude: 135.78510 }, acceptDownloads: true,
});
const page = await ctx.newPage();
page.setDefaultTimeout(8000);

const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('dialog', async (d) => { problems.push(`hộp thoại không mong đợi: ${d.message()}`); await d.dismiss(); });

// ---- Giả lập dịch vụ ngoài ----
const aiCalls = [];
let aiMode = 'ok';
const MAP_STYLE = { version: 8, sources: { t: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } }, layers: [
  { id: 'nen', type: 'background', paint: { 'background-color': '#dfe9d8' } },
  { id: 'ten', type: 'symbol', source: 't', layout: { 'text-field': ['get', 'name:nonlatin'] } },
] };
await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(MAP_STYLE) }));
await ctx.route(/cyberjapandata\.gsi\.go\.jp/, (r) => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG_1X1 }));
await ctx.route('https://nominatim.openstreetmap.org/**', (r) => {
  const url = new URL(r.request().url());
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (url.pathname.endsWith('/reverse')) return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(NOMINATIM.kiyomizu) });
  const q = url.searchParams.get('q') || '';
  // Ga tàu: mỗi tên một toạ độ quanh Tokyo.
  const stations = { 中野駅: [35.7056, 139.6657], 東中野駅: [35.7063, 139.6826], 大久保駅: [35.7008, 139.6973], 新宿駅: [35.6896, 139.7006] };
  const hit = stations[q] ? [{ lat: String(stations[q][0]), lon: String(stations[q][1]), name: q, category: 'railway', type: 'station', display_name: q, address: { city: '東京', 'ISO3166-2-lvl4': 'JP-13', country_code: 'jp' } }] : q.includes('東京') ? [NOMINATIM.nezu] : q.includes('八坂') ? [NOMINATIM.yasaka] : q.includes('金閣') ? [NOMINATIM.kinkaku] : q.includes('根津') ? [NOMINATIM.nezu] : q.includes('không có') ? [] : [NOMINATIM.kiyomizu, NOMINATIM.yasaka];
  return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(hit) });
});
const tokyoToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date());
const plusDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weatherCalls = [];
await ctx.route('https://api.open-meteo.com/**', (r) => {
  weatherCalls.push(r.request().url());
  const time = Array.from({ length: 16 }, (_, i) => plusDays(tokyoToday, i));
  const cyc = (list) => time.map((_, i) => list[i % 7]);
  return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ daily: {
    time, weather_code: cyc([1, 63, 3, 0, 71, 2, 95]), temperature_2m_max: cyc([12.4, 9, 10, 13, 2, 8, 11]), temperature_2m_min: cyc([3.1, 5, 4, 2, -3, 1, 6]),
    precipitation_probability_max: cyc([10, 85, 30, 0, 70, 20, 90]), snowfall_sum: cyc([0, 0, 0, 0, 5.5, 0, 0]), sunrise: time.map((t) => `${t}T06:58`), sunset: time.map((t) => `${t}T16:52`),
  } }) });
});
await ctx.route('https://archive-api.open-meteo.com/**', (r) => {
  const q = new URL(r.request().url()).searchParams;
  weatherCalls.push(r.request().url());
  const time = [q.get('start_date'), q.get('end_date')];
  return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ daily: { time, temperature_2m_max: [3, 5], temperature_2m_min: [-5, -3], precipitation_sum: [4, 0], snowfall_sum: [7, 0] } }) });
});
const searchCalls = [];
mockUpstream('https://generativelanguage.googleapis.com/', (r) => {
  const req = r.request();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  searchCalls.push({ url: req.url(), key: req.headers()['x-goog-api-key'], q: req.postDataJSON().contents[0].parts[0].text });
  return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'GOOGLE-NOTE: 輪王寺 mở cửa 8:00, vé 400 yên.' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: 'https://example.com/rinnoji', title: 'rinnoji.example' } }], webSearchQueries: ['日光 冬'], searchEntryPoint: { renderedContent: '<div>Google: 日光 冬</div>' } } }] }) });
});
const tavilyCalls = [];
mockUpstream('https://api.tavily.com/', (r) => {
  tavilyCalls.push({ auth: r.request().headers().authorization, q: r.request().postDataJSON().query });
  return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer: 'Đang mùa lá đỏ.', results: [{ title: 'Kyoto', url: 'https://example.com/kyoto', content: 'TAVILY-NOTE' }] }) });
});
const naviCalls = [];
mockUpstream('https://navitime-route-totalnavi.p.rapidapi.com/', (r) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  const q = new URL(r.request().url()).searchParams;
  naviCalls.push({ key: r.request().headers()['x-rapidapi-key'], q });
  const pt = (name, id, lat, lon) => ({ type: 'point', name, node_id: id, coord: { lat, lon } });
  const nakano = pt('中野', '101', 35.7056, 139.6657);
  const shinjuku = pt('新宿', '102', 35.6896, 139.7006);
  const link = { id: '55', direction: 'up', from: { id: '101' }, to: { id: '102' } };
  const train = (line, transport, more = {}) => ({ type: 'move', move: 'local_train', line_name: line, time: 10, transport, ...more });
  const items = q.has('options')
    ? [{ summary: { move: { time: 9 } }, sections: [nakano, train('ＪＲ中央線', { links: [link], calling_at: [{ name: '大久保', node_id: '103', coord: { lat: 35.7008, lon: 139.6973 } }] }), shinjuku] }]
    : [{ summary: { move: { time: 75, fare: { unit_0: 1020, unit_48: 1012, unit_114: 838 } } }, sections: [nakano, train('ＪＲ中央線', { fare: { unit_48: 170 } }), shinjuku],
      fares: [nakano, train('ＪＲ中央線', { fare: { unit_113: 0 } }, { use_commuter_pass: true }), shinjuku, train('小田急線', { fare: { unit_114: 838 } }), pt('鎌倉', '104', 35.319, 139.55)] }];
  return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ items }) });
});
// Turso: máy chủ thu nhỏ chạy SQL thật, dùng chung cho hai "máy".
const hrana = createHrana({ token: 'turso-token-1' });
let tursoDown = false;
mockUpstream('https://test-db.turso.io/', (r) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (tursoDown) return r.abort();
  const out = hrana.handle(r.request().headers().authorization, r.request().postDataJSON());
  return r.fulfill({ status: out.status, contentType: 'application/json', headers: cors, body: JSON.stringify(out.json) });
});
const noDirect = (c) => c.route(/deepinfra|googleapis|tavily\.com|rapidapi|turso\.io/, (r) => { problems.push(`gọi thẳng: ${r.request().url()}`); return r.abort(); });
await noDirect(ctx);
const speechCalls = [];
const assistantScript = []; // câu trả lời dựng sẵn cho trợ lý, lấy lần lượt
mockUpstream('https://api.deepinfra.com/', async (r) => {
  const req = r.request();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.url().endsWith('/audio/transcriptions')) {
    speechCalls.push({ url: req.url(), auth: req.headers().authorization, type: req.headers()['content-type'] || '' });
    // Đường dẫn kiểu OpenAI SDK trả 404 để thử nhánh dự phòng sang đường dẫn trong tài liệu DeepInfra.
    if (/\/v1\/openai\/audio/.test(req.url())) return r.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: '{"detail":"Not Found"}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ text: ' Hôm nay trời đẹp, chùa vắng. ' }) });
  }
  if (req.url().endsWith('/models')) {
    return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ object: 'list', data: [
      { id: 'deepseek-ai/DeepSeek-V4-Flash-0731', metadata: { tags: ['chat'], pricing: { input_tokens: 0.1, output_tokens: 0.3 } } },
      { id: 'Qwen/Qwen3-VL-235B-A22B-Instruct', metadata: { tags: ['chat', 'vision'], pricing: { input_tokens: 0.2, output_tokens: 0.8 } } },
    ] }) });
  }
  const body = req.postDataJSON();
  aiCalls.push({ auth: req.headers().authorization, body });
  if (aiMode === '401') return r.fulfill({ status: 401, contentType: 'application/json', headers: cors, body: JSON.stringify({ error: { message: 'Invalid token' } }) });
  const sys = typeof body.messages[0].content === 'string' ? body.messages[0].content : '';
  let content = 'OK';
  if (/Hepburn romaji reading/.test(sys)) content = JSON.stringify({ readings: body.messages[1].content.split('\n').map((_, i) => ({ n: i + 1, reading: `Yomi-ji ${i + 1}` })) });
  else if (/read a photo that a traveller/.test(sys)) content = JSON.stringify({ kind: 'goshuin', summary_vi: 'Trang sổ goshuin', goshuin: [
    { place_name: '六波羅蜜寺', place_reading: 'Rokuharamitsu-ji', place_type: 'temple', prefecture_code: 26, date_text: '令和七年十一月三日', center_text: '六波羅堂', confidence: 0.9 },
    { place_name: '清水寺', place_type: 'temple', prefecture_code: 26, date_text: null, center_text: '大悲閣', confidence: 0.4 },
  ] });
  else if (/trợ lý trong một app sổ tay/.test(sys) && assistantScript.length) content = JSON.stringify(assistantScript.shift());
  else if (/trợ lý trong một app sổ tay/.test(sys)) content = 'Theo sổ của bạn, bạn đã đến 清水寺.';
  else if (/goshuin \(御朱印/.test(sys)) content = JSON.stringify({ place_name: '清水寺', place_reading: 'Kiyomizu-dera', place_type: 'temple', date_text: '令和七年十一月三日', center_text: '大悲閣', other_text: ['奉拝'], explain_vi: 'Đại Bi Các, điện thờ Quan Âm.', confidence: 0.82 });
  else if (/fill in a record about a place/.test(sys)) content = JSON.stringify({ known: true, name_ja: '金閣寺', reading: 'Kinkaku-ji', category: 'temple', prefecture_code: 26, city: '京都市北区', description_vi: 'Chùa Vàng bên hồ Kyōko-chi.', sect: '臨済宗相国寺派', deity: '聖観世音菩薩', benefits: null, tags: ['di sản thế giới'], confidence: 0.95 });
  else if (/suggest real places/.test(sys)) content = JSON.stringify({ ideas: [{ name_ja: '東大寺', reading: 'Tōdai-ji', category: 'temple', prefecture_code: 29, city: '奈良市', why_vi: 'Đại Phật và hươu Nara.', stay_min: 90 }, { name_ja: '春日大社', reading: 'Kasuga Taisha', category: 'shrine', prefecture_code: 29, city: '奈良市', why_vi: 'Đèn lồng đá.', stay_min: 60 }] });
  else if (/which place in Japan a travel photo/.test(sys)) content = JSON.stringify({ candidates: [{ name_ja: '清水寺', reading: 'Kiyomizu-dera', category: 'temple', why_vi: 'Sân gỗ đặc trưng.', confidence: 0.7 }] });
  else if (/receipt or ticket/.test(sys)) content = JSON.stringify({ amount_yen: 1280, date_text: '2026年4月2日', type: 'food', shop: '松屋', note_vi: 'cơm bò' });
  else if (/plan realistic trips in Japan/.test(sys)) content = JSON.stringify({ title_vi: 'Hai ngày ở Nikkō', summary_vi: 'Đi chùa và ngâm onsen <img src=x onerror="alert(1)">.', days: [
    { theme_vi: 'Đền chùa', weather_note_vi: 'Có thể có tuyết, mang giày chống trượt.', items: [
      { type: 'move', name_ja: '東武日光線: 浅草 → 東武日光', start: '08:00', end: '10:10', what_vi: 'Ngồi bên trái.', est_cost_yen: 1400 },
      { type: 'visit', name_ja: '輪王寺', reading: 'Rinnō-ji', category: 'temple', prefecture_code: 9, city: '日光市', start: '10:40', end: '12:00', what_vi: 'Tam Phật Đường.', est_cost_yen: 400 },
      { type: 'visit', name_ja: '' },
    ] },
    { theme_vi: 'Suối nóng', items: [{ type: 'visit', name_ja: '清水寺', category: 'temple', prefecture_code: 26, start: '25:99', what_vi: 'Đã có trong sổ.', est_cost_yen: -5 }] },
  ], saving_tips_vi: ['Mua vé ngày của Tōbu.'], est_total_yen: 1800 });
  else if (/notes about Japanese train routes/.test(sys)) content = JSON.stringify({ routes: [
    { title_vi: 'Đi thẳng', legs: [{ line: 'JR 湘南新宿ライン', from: '中野', to: '鎌倉', fare_yen: 1100, minutes: 70, covered: false }], total_fare_yen: 1100, pay_with_pass_yen: 1100, minutes: 70 },
    { title_vi: 'Dùng vé tháng tới Shinjuku', legs: [{ line: 'JR 中央線', from: '中野', to: '新宿', fare_yen: 170, covered: true }, { line: '小田急線', from: '新宿', to: '鎌倉', fare_yen: 850, minutes: 80, covered: false }], total_fare_yen: 1020, pay_with_pass_yen: 0, minutes: 90 },
  ], advice_vi: 'Xuống ở 新宿 rồi đổi sang Odakyū là rẻ nhất.' });
  else if (/know Japanese railways/.test(sys)) content = JSON.stringify({ stations: ['中野駅', '東中野', '大久保', '新宿'] });
  else if (/recognise Japanese dishes/.test(sys)) content = JSON.stringify({ name_ja: '味噌ラーメン', name_vi: 'Ramen miso', kind: 'ramen', note_vi: 'Nước dùng miso đậm.', price_yen: 980, shop: null, confidence: 0.9 });
  else if (/sửa lại một đoạn nhật ký/.test(sys)) content = 'Câu chữ đã sửa.';
  else if (/nhật ký du lịch/.test(sys)) content = 'Buổi sáng ở 清水寺 trời trong, chúng tôi đi rất sớm.';
  else if (/tổng kết một tháng hoặc một năm/.test(sys)) content = '<think>đếm số</think>Một tháng nhiều dấu chân của bạn.';
  return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ model: body.model, choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 12, completion_tokens: 8 } }) });
});

// ---- Trợ giúp ----
const sheet = () => page.locator('.sheet-layer.open .sheet').last();
const go = async (hash) => {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForTimeout(250);
};
const toastText = async () => (await page.locator('#toast.show').count()) ? (await page.locator('#toast').innerText()) : '';
const expectToast = async (re) => {
  await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#toast.show')?.textContent || ''), re.source, { timeout: 8000 })
    .catch(async () => { throw new Error(`Chờ thông báo khớp ${re} nhưng thấy: "${await toastText()}"`); });
  await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await settle();
};
// Chờ app vẽ lại xong (vẽ lại chạy ở khung hình kế tiếp sau khi dữ liệu đổi).
const settle = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40)))));
const noSheet = async () => {
  await page.waitForFunction(() => !document.querySelector('.sheet-layer.open'), null, { timeout: 8000 });
  await settle();
};
const shot = async (name) => {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};
const count = (store) => page.evaluate(async (s) => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('tabicho'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const n = await new Promise((res) => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => res(q.result); });
  db.close();
  return n;
}, store);
const text = (sel) => page.locator(sel).first().innerText();
const pickLocationBySearch = async (query, resultIndex = 0) => {
  const s = sheet();
  await s.locator('[name=q]').fill(query);
  await s.locator('form.place-pick button[type=submit]').click();
  await s.locator('[data-act=result]').nth(resultIndex).click();
  await s.locator('[data-act=use]').click();
};
// Các ô ít dùng nằm trong phần gập: mở ra như người dùng bấm.
const unfold = async (scope = '.sheet-layer.open') => {
  for (const el of await page.locator(`${scope} details.group:not([open]) > summary`).elementHandles()) if (await el.isVisible()) await el.click();
  for (const el of await page.locator(`${scope} details.group:not([open]) > summary:visible`).elementHandles()) await el.click(); // phần gập nằm trong phần gập
};
const choosePlace = async (query) => {
  const s = sheet();
  await s.locator('#pp-q').fill(query);
  await s.locator('[data-act=choose]').first().click();
};

try {
  await page.goto(`${base}/index.html`);

  await step('Mở lần đầu: màn hình chào mừng', async () => {
    await page.waitForSelector('[data-act="add-place"]');
    assert.match(await text('.sign-name'), /Tabichō/);
    await shot('01-welcome');
  });

  await step('Thêm địa điểm đầu tiên kèm vị trí tra cứu', async () => {
    await page.click('[data-act="add-place"]');
    const s = sheet();
    await s.locator('[name=name]').fill('清水寺');
    await shot('02a-place-form-short');
    await unfold();
    await s.locator('[name=reading]').fill('Kiyomizu-dera');
    await s.locator('[name=alias]').fill('Chùa Thanh Thuỷ');
    await s.locator('[data-act=locate]').click();
    await pickLocationBySearch('清水寺');
    await page.waitForFunction(() => /34\.99486, 135\.78505/.test(document.querySelector('[data-pos]')?.textContent || ''));
    assert.equal(await s.locator('[name=pref]').inputValue(), '26', 'tỉnh được điền từ kết quả tra cứu');
    assert.equal(await s.locator('[name=city]').inputValue(), '京都市 東山区');
    await s.locator('[name=g_open]').fill('08:00');
    await s.locator('[name=g_close]').fill('17:00');
    await s.locator('[name=g_fee]').fill('500');
    await shot('02-place-form');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/places\/.+/.test(location.hash));
    assert.equal(await text('.sign-name'), '清水寺');
    assert.match(await text('main'), /Lượt ghé \(1\)/);
    assert.match(await text('main'), /Nhận 08:00–17:00, ¥500/);
    assert.equal(await count('places'), 1);
    assert.equal(await count('visits'), 1);
  });

  await step('Ghi lượt ghé kèm ảnh: ngày lấy từ EXIF', async () => {
    await page.click('[data-act=visit]');
    const s = sheet();
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { exif: true, label: 'KIYOMIZU' }));
    await expectToast(/Đã lấy ngày chụp 03\/11\/2025 từ ảnh/);
    assert.equal(await s.locator('[name=date]').inputValue(), '2025-11-03');
    assert.equal(await s.locator('[name=time]').inputValue(), '14:25');
    await unfold();
    await s.locator('[name=companions]').fill('Lan, Minh');
    await s.locator('[name=cost]').fill('500');
    await s.locator('[name=notes]').fill('Lá đỏ rất đẹp.\nĐông người.');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await expectToast(/Đã ghi lượt ghé/);
    assert.match(await text('main'), /Lượt ghé \(2\)/);
    await page.waitForFunction(() => { const img = document.querySelector('.photo-strip img'); return img && img.naturalWidth > 0 && img.src.startsWith('blob:'); });
    assert.equal(await count('photos'), 1);
  });

  await step('Huỷ form đang nhập dở: hỏi lại, và ảnh vừa thêm bị dọn', async () => {
    await page.click('[data-act=visit]');
    const s = sheet();
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { label: 'TEMP' }));
    await page.waitForFunction(() => document.querySelectorAll('.sheet .photo-picker .thumb').length === 1);
    assert.equal(await count('photos'), 2);
    await s.locator('.sheet-head [data-act=close-sheet]').click();
    await sheet().locator('[data-act=no]').click(); // "Nhập tiếp"
    assert.equal(await page.locator('.sheet-layer.open').count(), 1);
    await s.locator('.sheet-head [data-act=close-sheet]').click();
    await sheet().locator('[data-act=yes]').click(); // "Bỏ"
    await noSheet();
    await page.waitForTimeout(300);
    assert.equal(await count('photos'), 1, 'ảnh của form bị huỷ phải được xoá');
    assert.equal(await count('visits'), 2);
  });

  await step('Tên chứa HTML được hiển thị như chữ thường (không chạy mã)', async () => {
    await go('#/places');
    await page.click('.fab');
    const s = sheet();
    const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';
    await s.locator('[name=name]').fill(evil);
    await unfold();
    await s.locator('input[name=status][value=wish]').check();
    await s.locator('[name=notes]').fill('<b>đậm</b>');
    await s.locator('[name=tags]').fill('"><svg onload=window.__xss=3>');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForSelector('.sign-name');
    assert.equal(await text('.sign-name'), evil);
    assert.equal(await page.locator('main img[src="x"], main script, main svg[onload]').count(), 0);
    await go('#/places');
    assert.ok((await text('#pl-result')).includes('<img src=x'));
    await go('#/home');
    await go('#/prefectures');
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    // xoá địa điểm thử
    await go('#/places');
    await page.locator('#pl-result a.row', { hasText: '<img' }).click();
    await page.click('#topbar [data-act=edit]');
    await sheet().locator('[data-act=delete]').click();
    await sheet().locator('[data-act=yes]').click();
    await page.waitForFunction(() => location.hash === '#/places');
    assert.equal(await count('places'), 1);
  });

  await step('Tìm kiếm bằng romaji, kana, kanji, tiếng Việt không dấu', async () => {
    await go('#/places');
    for (const q of ['kiyomizu', 'きよみず', '清水', 'chua thanh thuy', 'KIYOMIZU dera']) {
      await page.fill('[data-input=q]', q);
      assert.equal(await page.locator('#pl-result a.row').count(), 1, `"${q}" phải ra 清水寺`);
    }
    await page.fill('[data-input=q]', 'kinkaku');
    assert.match(await text('#pl-result'), /Không có địa điểm nào khớp/);
    await page.click('[data-act=reset]');
    assert.equal(await page.locator('#pl-result a.row').count(), 1);
  });

  await step('Thêm địa điểm thứ hai (đền, đóng nhận goshuin sớm)', async () => {
    await page.click('.fab');
    const s = sheet();
    await s.locator('[name=name]').fill('八坂神社');
    await s.locator('[name=category]').selectOption('shrine');
    await s.locator('[data-act=locate]').click();
    await pickLocationBySearch('八坂神社');
    await unfold();
    await s.locator('[name=g_close]').fill('09:20');
    await s.locator('[name=visitDate]').fill('2026-04-04');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForSelector('.sign-name');
    assert.equal(await text('.sign-name'), '八坂神社');
  });

  await step('Bản đồ: ghim, bộ lọc, 47 tỉnh', async () => {
    await go('#/map');
    await page.waitForFunction(() => document.querySelectorAll('#mv-map .pin').length === 2);
    await page.click('[data-act=show][data-v=wish]');
    await page.waitForFunction(() => document.querySelectorAll('#mv-map .pin').length === 0);
    await page.click('[data-act=show][data-v=all]');
    await page.waitForFunction(() => document.querySelectorAll('#mv-map .pin').length === 2);
    assert.match(await text('main'), /đặt chân tới\s+1\s+trong 47 tỉnh/);
    await page.click('.tilemap [data-code="26"]');
    assert.match(await sheet().innerText(), /Kyoto[\s\S]*Kiyomizu-dera/);
    await sheet().locator('.sheet-head [data-act=close-sheet]').click();
    await noSheet();
    await shot('03-map');
  });

  await step('Goshuin: thêm, xem trong album', async () => {
    await go('#/goshuin');
    const visits = await count('visits');
    await page.click('.fab');
    const s = sheet();
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { label: 'GOSHUIN' }));
    await page.waitForFunction(() => document.querySelectorAll('.sheet .photo-picker .thumb').length === 1);
    await s.locator('[data-place-choose]').click();
    await choosePlace('kiyomizu');
    await settle();
    await unfold();
    await sheet().locator('[name=title]').fill('大悲閣');
    await sheet().locator('[name=fee]').fill('500');
    await sheet().locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await count('items'), 1);
    assert.equal(await count('visits'), visits, 'hôm nay đã có lượt ghé nơi này nên không ghi thêm');
    await go('#/goshuin');
    assert.equal(await page.locator('.photo-grid button').count(), 1);
    await page.locator('.photo-grid button').first().click();
    assert.match(await sheet().innerText(), /大悲閣/);
    await sheet().locator('.sheet-head [data-act=close-sheet]').click();
    await noSheet();
  });

  await step('Xếp lộ trình: cảnh báo trễ giờ goshuin và sắp lại thứ tự', async () => {
    await go('#/planner');
    await unfold('main');
    await page.selectOption('[name=mode]', 'walk');
    await settle();
    await page.fill('[name=startTime]', '08:45');
    await page.locator('[name=startTime]').dispatchEvent('change');
    for (const q of ['kiyomizu', '八坂']) {
      await page.click('[data-act=add]');
      await choosePlace(q);
      await noSheet();
      await page.waitForTimeout(150);
    }
    await page.waitForFunction(() => document.querySelectorAll('ol.strip > li').length === 2);
    // 清水寺 trước (ở 30 phút) rồi mới tới 八坂神社 (nhận đến 09:20) → trễ
    assert.match(await text('main'), /1 điểm sẽ đến sau giờ nhận goshuin/);
    assert.match(await text('ol.strip'), /trễ .* so với giờ nhận goshuin/);
    await shot('06-planner-late');
    await page.click('[data-act=optimize]');
    await expectToast(/Đã sắp lại|tốt nhất/);
    assert.doesNotMatch(await text('main'), /sẽ đến sau giờ nhận goshuin/);
    assert.match(await page.locator('ol.strip > li').first().innerText(), /八坂神社/);
    const href = await page.locator('a[href*="google.com/maps/dir"]').getAttribute('href');
    assert.match(href, /travelmode=walking/);
    assert.match(href, /origin=35\.003658%2C135\.778553/);
    // đổi thời gian ở lại → lịch tính lại
    await page.fill('ol.strip > li:first-child input[data-change=stay]', '120');
    await page.locator('ol.strip > li:first-child input[data-change=stay]').dispatchEvent('change');
    await page.waitForFunction(() => /rời 10:45/.test(document.querySelector('ol.strip > li')?.textContent || ''));
    await page.click('[data-act=save]');
    await sheet().locator('button[type=submit]').click();
    await noSheet();
    await expectToast(/Đã lưu lộ trình/);
    assert.equal(await count('plans'), 1);
    // ưu tiên tiền tàu: đổi sang tàu thì hiện tiền ước tính và ghim đánh số trên bản đồ
    await page.selectOption('[name=mode]', 'transit');
    await page.selectOption('[name=goal]', 'money');
    await settle();
    await page.waitForSelector('[data-plan-map] .pin');
    assert.equal(await page.locator('[data-plan-map] .pin').count(), 2);
    await shot('07-planner');
  });

  await step('Đi tiếp gần đó: danh sách của bạn, rồi AI gợi ý', async () => {
    await page.evaluate(async () => { const st = await import('./src/store.js'); await st.save('places', { name: '六波羅蜜寺', category: 'temple', pref: 26, lat: 34.9969, lng: 135.7733, wish: true, goshuin: {}, tags: [] }); });
    await go('#/home');
    assert.match(await text('main'), /Đi tiếp gần đó[\s\S]*六波羅蜜寺/);
    await go('#/nearby');
    await page.click('[data-act=place]');
    await choosePlace('kiyomizu');
    await noSheet();
    await page.waitForSelector('[data-act=plan]');
    assert.match(await text('main'), /Quanh 清水寺[\s\S]*六波羅蜜寺/);
    await page.locator('[data-act=plan]').first().click();
    await expectToast(/Đã thêm/);
    await page.click('[data-act=here]');
    await page.waitForFunction(() => /vị trí hiện tại/i.test(document.querySelector('main').textContent));
  });

  await step('"Tôi đang ở đây": ghi lượt ghé bằng GPS, hoàn tác được', async () => {
    await go('#/home');
    const before = await count('visits');
    await page.click('[data-act=here]');
    const s = sheet();
    assert.match(await s.innerText(), /清水寺/);
    await s.locator('[data-act=visit]').first().click();
    await noSheet();
    await page.waitForFunction(() => /Đã ghi: đến 清水寺 hôm nay/.test(document.querySelector('#toast.show')?.textContent || ''));
    assert.equal(await count('visits'), before + 1);
    await page.click('#toast .toast-btn'); // Hoàn tác
    await page.waitForTimeout(400);
    assert.equal(await count('visits'), before);
  });

  await step('"Thêm từ ảnh": gợi ý địa điểm theo toạ độ trong ảnh', async () => {
    const before = await count('visits');
    const chooser = page.waitForEvent('filechooser');
    await page.click('[data-act=photo]');
    await (await chooser).setFiles(await makeJpeg(page, { exif: true, label: 'FROMPHOTO' }));
    let s = sheet();
    await s.locator('[data-act=place]').first().waitFor();
    assert.match(await s.innerText(), /Chụp ngày 03\/11\/2025/);
    assert.match(await s.innerText(), /Ảnh có toạ độ GPS/);
    await s.locator('[data-act=place]').first().click();
    s = sheet();
    assert.equal(await s.locator('[name=date]').inputValue(), '2025-11-03');
    await s.locator('[name=notes]').fill('Thêm từ ảnh');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/places\/.+/.test(location.hash));
    assert.equal(await count('visits'), before + 1);
  });

  await step('Chuyến đi: gom lượt ghé, khoản chi, chia sẻ', async () => {
    await go('#/trips');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=name]').fill('Kyoto mùa xuân');
    await s.locator('[name=startDate]').fill('2026-04-03');
    await s.locator('[name=endDate]').fill('2026-04-05');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/trips\/.+/.test(location.hash));
    assert.match(await text('.notice'), /Có 1 lượt ghé trong những ngày này chưa thuộc chuyến nào/);
    await page.click('[data-act=adopt]');
    await page.waitForFunction(() => document.querySelectorAll('.strip-item').length === 1);
    assert.match(await text('.tabs [aria-current=true]'), /Đã ghé/, 'chuyến đã qua mở ở tab Đã ghé');
    await page.click('.tabs a[href$="tab=cost"]');
    await page.waitForSelector('[data-act=add-expense]');
    await page.click('[data-act=add-expense]');
    s = sheet();
    await s.locator('[name=amount]').fill('14000');
    await s.locator('[name=note]').fill('Shinkansen');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('main'), /¥14\.000/);
    await page.click('[data-act=share]');
    await sheet().locator('[data-id=text]').click();
    await noSheet();
    await expectToast(/Đã chép bản tóm tắt/).catch(() => {});
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    if (clip) assert.match(clip, /Kyoto mùa xuân[\s\S]*八坂神社[\s\S]*Tổng chi: ¥14\.000/);
    const dl = page.waitForEvent('download');
    await page.click('[data-act=share]');
    await sheet().locator('[data-id=html]').click();
    const html = await readFile(await (await dl).path(), 'utf8');
    assert.match(html, /<h1>Kyoto mùa xuân<\/h1>/);
    assert.match(html, /八坂神社/);
    assert.match(html, /default-src 'none'/);
    await noSheet();
    await shot('08-trip');
  });

  await step('Đăng nhập: chưa đặt mật khẩu, sai mật khẩu, vào được, key cũ trên máy tự xoá', async () => {
    await go('#/ai');
    assert.match(await text('main'), /Trợ lý AI chưa được bật[\s\S]*Vercel chưa có APP_PASSWORD/);
    // Máy còn giữ key của bản cũ.
    await page.evaluate(async () => { const s = await import('./src/store.js'); await s.setMeta('ai', { apiKey: 'sk-cu-1', tavilyKey: 'tvly-cu-2', baseUrl: '' }); });
    await go('#/settings');
    await page.waitForFunction(() => /Vercel chưa có biến APP_PASSWORD/.test(document.querySelector('main').textContent));
    assert.match(await text('main'), /còn giữ 2 key của bản cũ: DEEPINFRA_API_KEY, TAVILY_API_KEY/);
    await shot('09a-login');
    await page.click('[data-act=old-copy]');
    await expectToast(/Đã chép/);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'DEEPINFRA_API_KEY=sk-cu-1\nTAVILY_API_KEY=tvly-cu-2');
    process.env.APP_PASSWORD = PASSWORD;
    setEnv(['DEEPINFRA_API_KEY']);
    // Trạng thái máy chủ về muộn khi đang gõ mật khẩu: không được xoá chữ đang gõ.
    await page.fill('[name=password]', 'dang go do');
    await page.evaluate(() => document.activeElement.blur()); // như khi trình duyệt tự điền mật khẩu
    await page.evaluate(async () => { await (await import('./src/server.js')).refreshServer(); await new Promise((r) => { setTimeout(r, 200); }); });
    assert.equal(await page.inputValue('[name=password]'), 'dang go do');
    await page.click('[data-act=recheck]');
    await expectToast(/đã có mật khẩu/);
    // Đã đặt mật khẩu mà chưa đăng nhập: chỉ hỏi mật khẩu, không liệt kê key như thể còn phải nhập.
    await page.waitForFunction(() => /bạn không phải nhập key ở đây/.test(document.querySelector('main').textContent));
    assert.doesNotMatch(await text('main'), /Key trên Vercel|Cách thêm key|NAVITIME_RAPIDAPI_KEY/);
    await shot('09c-login-only');
    await page.fill('[name=password]', 'sai mat khau');
    await page.click('form[data-submit=login] button[type=submit]');
    await page.getByText('Mật khẩu không đúng.').waitFor();
    await page.fill('[name=password]', PASSWORD);
    await page.click('form[data-submit=login] button[type=submit]');
    await expectToast(/Đã đăng nhập/);
    await page.waitForFunction(() => /còn giữ 1 key của bản cũ: TAVILY_API_KEY/.test(document.querySelector('main').textContent));
    await page.click('[data-act=old-drop]');
    await sheet().locator('[data-act=yes]').click();
    await page.waitForFunction(() => !/key của bản cũ/.test(document.querySelector('main').textContent));
    await shot('09b-services');
  });

  await step('AI: thử kết nối, danh sách model', async () => {
    await go('#/settings');
    await unfold('main');
    await page.click('[data-act=test][data-id=ai]');
    await expectToast(/DeepInfra chạy tốt/);
    assert.equal(aiCalls.at(-1).auth, 'Bearer sk-test-123');
    assert.equal(aiCalls.at(-1).body.model, 'deepseek-ai/DeepSeek-V4.1-Flash-1214');
    await page.click('[data-act=ai-models]');
    await page.waitForSelector('#pick-vision');
    assert.equal(await page.locator('#pick-vision option').count(), 2); // "Giữ nguyên" + 1 model vision
    await page.selectOption('#pick-vision', 'Qwen/Qwen3-VL-235B-A22B-Instruct');
    await expectToast(/Đã điền model/);
    await page.click('form[data-submit=ai-save] button[type=submit]');
    await expectToast(/Đã lưu model AI/);
  });

  await step('AI: tự điền địa điểm, đọc goshuin, trợ lý, lỗi 401', async () => {
    await go('#/places');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=name]').fill('金閣寺');
    await s.locator('[data-act=ai-fill]').click();
    await expectToast(/AI đã điền các ô còn trống/);
    assert.equal(await s.locator('[name=reading]').inputValue(), 'Kinkaku-ji');
    assert.equal(await s.locator('[name=pref]').inputValue(), '26');
    assert.equal(await s.locator('[name=sect]').inputValue(), '臨済宗相国寺派');
    assert.equal(await s.locator('[name=tags]').inputValue(), 'di sản thế giới');
    await s.locator('input[name=status][value=wish]').check();
    await s.locator('button[type=submit]').click();
    await noSheet();

    await go('#/goshuin');
    await page.click('.fab');
    s = sheet();
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { label: 'AI-GOSHUIN' }));
    await page.waitForFunction(() => document.querySelectorAll('.sheet .photo-picker .thumb').length === 1);
    await s.locator('[data-act=ai-read]').click();
    await s.locator('.ai-box').waitFor();
    assert.match(await s.locator('.ai-box').innerText(), /Nơi: 清水寺 \(Kiyomizu-dera\)[\s\S]*令和七年十一月三日 → 03\/11\/2025[\s\S]*Chữ chính: 大悲閣/);
    assert.equal(await s.locator('[name=date]').inputValue(), '2025-11-03');
    assert.equal(await s.locator('[name=title]').inputValue(), '大悲閣');
    assert.equal(await s.locator('[data-place-label]').innerText(), '清水寺');
    const vision = aiCalls.at(-1).body;
    assert.equal(vision.model, 'Qwen/Qwen3-VL-235B-A22B-Instruct');
    assert.match(vision.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await page.locator('.photo-grid button').count(), 2);

    await go('#/ai');
    await page.fill('textarea[name=q]', 'Tôi đã đi những đâu?');
    await page.press('textarea[name=q]', 'Enter');
    await page.waitForSelector('.msg.assistant:not(.pending)');
    assert.match(await text('.msg.assistant'), /Theo sổ của bạn, bạn đã đến 清水寺/);
    const sys = aiCalls.at(-1).body.messages[0].content;
    assert.match(sys, /DỮ LIỆU:/);
    assert.match(sys, /八坂神社/);
    assert.doesNotMatch(sys, /sk-test-123/, 'không bao giờ gửi API key trong nội dung');
    await shot('11-assistant');

    aiMode = '401';
    await go('#/ai');
    await page.fill('textarea[name=q]', 'thử lỗi');
    await page.press('textarea[name=q]', 'Enter');
    await page.waitForSelector('.msg.error');
    assert.match(await text('.msg.error'), /DEEPINFRA_API_KEY trên Vercel không hợp lệ/);
    aiMode = 'ok';
    await page.click('#topbar [data-act=clear]');

    await go('#/nearby');
    await page.click('[data-act=ai]');
    s = sheet();
    await s.locator('[name=request]').fill('Một ngày ở Nara');
    await s.locator('button[type=submit]').click();
    await s.locator('[data-act=wish]').first().waitFor();
    await s.locator('[data-act=wish]').first().click();
    await expectToast(/Đã thêm vào danh sách muốn đi/);
    await s.locator('.sheet-head [data-act=close-sheet]').click();
    await sheet().locator('[data-act=yes]').click().catch(() => {});
    await noSheet();
    assert.ok(await page.evaluate(async () => (await import('./src/store.js')).findPlaceByName('東大寺')?.wish));
  });

  await step('Trợ lý làm theo lệnh: nhiều ảnh goshuin, sửa lỗi, tra cứu, xoá có hỏi, hoàn tác', async () => {
    const counts = () => page.evaluate(async () => {
      const st = await import('./src/store.js');
      const db = await import('./src/db.js');
      return { places: st.all('places').length, visits: st.all('visits').length, items: st.all('items').length, trips: st.all('trips').length, photos: (await db.getAllKeys('photos')).length };
    });
    // Dữ liệu đổi thì màn hình vẽ lại ở khung hình kế tiếp; chờ xong rồi mới gõ, kẻo ô nhập bị thay giữa lúc Playwright đang điền.
    const settle = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 0)))));
    const say = async (q) => { await settle(); const n = await page.locator('.msg.user').count(); await page.fill('textarea[name=q]', q); await page.press('textarea[name=q]', 'Enter'); await page.waitForFunction((k) => document.querySelectorAll('.msg.user').length > k, n); await page.waitForSelector('.msg.pending', { state: 'detached' }); };
    const before = await counts();
    await go('#/ai');
    await page.setInputFiles('.chat-input input[type=file]', [await makeJpeg(page, { exif: true, label: 'A' }), await makeJpeg(page, { label: 'B' })]);
    await page.waitForFunction(() => document.querySelectorAll('.ai-queue .ai-thumb').length === 2);
    const kept = { place: { name: '知恩院', reading: 'Chion-in', category: 'temple', pref: 26 }, date: '2025-11-03', title: '六波羅堂', photos: [1] };
    assistantScript.push(
      { say: '', actions: [{ op: 'add', type: 'item', data: { ...kept, date: '2099-01-01' } }] },
      { say: 'Xong hai dấu.', actions: [{ op: 'add', type: 'item', data: kept }, { op: 'add', type: 'item', data: { place: '清水寺', title: 'dấu mới', photos: [1] } }] },
    );
    await say('thêm các chùa này');
    await page.waitForSelector('.ai-card .ai-card-head');
    assert.match(await text('.ai-card'), /địa điểm: 知恩院[\s\S]*tạm ghi ngày chụp 0?3\/11\/2025[\s\S]*清水寺 nhưng không chắc/);
    const photoCall = aiCalls.find((c) => /read a photo that a traveller/.test(c.body.messages[0].content));
    assert.equal(photoCall.body.model, 'Qwen/Qwen3-VL-235B-A22B-Instruct');
    assert.match(aiCalls.at(-2).body.messages.at(-1).content, /ẢNH ĐÃ ĐỌC: .*六波羅蜜寺/);
    assert.match(aiCalls.at(-1).body.messages.at(-1).content, /CHƯA LƯU GÌ[\s\S]*tương lai/);
    const after = await counts();
    assert.deepEqual([after.places - before.places, after.items - before.items, after.photos - before.photos], [1, 2, 2]);
    await shot('11b-assistant-done');
    await page.click('.ai-card [data-act=undo]');
    await expectToast(/Đã hoàn tác/);
    assert.deepEqual(await counts(), before);

    assistantScript.push(
      { say: '', find: [{ type: 'place', q: '八坂' }] },
      { say: 'Đã tạo.', actions: [{ op: 'add', type: 'trip', as: 'n1', data: { name: 'Chuyến AI', startDate: '2027-02-06' } }, { op: 'add', type: 'schedule', data: { trip: 'n1', start: '09:00', place: '八坂神社' } }] },
    );
    await say('tạo chuyến đi');
    assert.match(aiCalls.at(-1).body.messages.at(-1).content, /KẾT QUẢ TRA CỨU: .*八坂神社/);
    assert.equal((await counts()).trips, before.trips + 1);

    const ref = /"id":"(t\d+)","ten":"Chuyến AI"/;
    assistantScript.push({ say: '' });
    await say('x');
    const id = ref.exec(aiCalls.at(-1).body.messages[0].content)[1];
    assistantScript.push({ say: 'Đã xoá.', actions: [{ op: 'delete', type: 'trip', id }] });
    await settle();
    await page.fill('textarea[name=q]', 'xoá chuyến AI');
    await page.press('textarea[name=q]', 'Enter');
    await sheet().locator('[data-act=no]').click();
    await page.waitForSelector('.msg.pending', { state: 'detached' });
    assert.equal((await counts()).trips, before.trips + 1, 'không đồng ý thì không xoá');
    assistantScript.push({ say: 'Đã xoá.', actions: [{ op: 'delete', type: 'trip', id }] });
    await settle();
    await page.fill('textarea[name=q]', 'xoá chuyến AI');
    await page.press('textarea[name=q]', 'Enter');
    assert.match(await sheet().innerText(), /chuyến đi: Chuyến AI/);
    await sheet().locator('[data-act=yes]').click();
    await page.waitForSelector('.msg.pending', { state: 'detached' });
    assert.deepEqual(await counts(), before);

    // Nói đã làm mà chưa làm gì: app bắt AI gửi lại một lần; vẫn vậy thì báo cho người dùng.
    assistantScript.push({ say: 'Mình đã thêm rồi nhé.', actions: [] }, { say: 'Mình đã thêm rồi nhé.', actions: [] });
    await say('thêm đi');
    assert.match(await text('.ai-card:last-child'), /Chưa có gì được lưu/);
    assert.match(aiCalls.at(-1).body.messages.at(-1).content, /"actions" rỗng nên chưa có gì được lưu/);
    assistantScript.push({ say: 'Mở tổng kết.', open: 'summary' });
    await page.fill('textarea[name=q]', 'mở tổng kết');
    await page.press('textarea[name=q]', 'Enter');
    await page.waitForFunction(() => location.hash === '#/summary');
    await go('#/ai');
    await page.click('#topbar [data-act=clear]');
  });

  // ================= Đợt hai =================
  const dayPlus = (n) => page.evaluate(async (k) => { const d = await import('./src/lib/dates.js'); return d.addDays(d.today(), k); }, n);
  const mainText = () => text('main');
  const R2 = { in10: await dayPlus(10), in11: await dayPlus(11), in3: await dayPlus(3), today: await dayPlus(0) };
  let naraHash = '';

  await step('Chuyến đi sắp tới: lịch trình theo giờ, cảnh báo đóng cửa và tàu cuối, dời lịch', async () => {
    await page.evaluate(async () => { const st = await import('./src/store.js'); const p = st.findPlaceByName('清水寺'); await st.save('places', { ...p, openFrom: '06:00', openTo: '18:00' }); });
    await go('#/trips');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=name]').fill('Nara cuối tuần');
    await s.locator('[name=startDate]').fill(R2.in10);
    await s.locator('[name=endDate]').fill(R2.in11);
    await s.locator('[name=budget]').fill('20000');
    await unfold();
    await s.locator('[name=lastTrain]').fill('21:00');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/trips\/.+/.test(location.hash));
    naraHash = await page.evaluate(() => location.hash.split('?')[0]);
    assert.match(await text('.tabs [aria-current=true]'), /Lịch trình/, 'chuyến sắp tới mở ở tab Lịch trình');
    assert.match(await text('.sign-sub'), /còn 10 ngày nữa/);

    await page.click('[data-act=add-entry]');
    s = sheet();
    await s.locator('[name=title]').waitFor();
    assert.equal(await s.locator('[name=date] option').count(), 2, 'chỉ chọn được ngày trong chuyến');
    await s.locator('[name=type]').selectOption('move');
    await s.locator('[name=title]').fill('Tàu đi Nara');
    await s.locator('[name=start]').fill('08:00');
    await s.locator('[name=end]').fill('07:00');
    await s.locator('button[type=submit]').click();
    assert.match(await s.locator('.form-error').innerText(), /Giờ kết thúc phải sau giờ bắt đầu/);
    await s.locator('[name=end]').fill('09:00');
    await s.locator('[name=cost]').fill('1200');
    await s.locator('button[type=submit]').click();
    await noSheet();

    await page.click('[data-act=add-entry]');
    s = sheet();
    await s.locator('[data-place-choose]').click();
    await choosePlace('kiyomizu');
    await settle();
    s = sheet();
    assert.equal(await s.locator('[name=title]').inputValue(), '清水寺', 'tên địa điểm tự điền vào nội dung');
    await s.locator('[name=start]').fill('17:30');
    await s.locator('[name=end]').fill('21:30');
    await s.locator('[name=alt]').fill('Bảo tàng nếu mưa');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => document.querySelectorAll('.strip-item').length === 2);
    let main = await mainText();
    assert.match(main, /清水寺 đóng cửa lúc 18:00/);
    assert.match(main, /Kết thúc sau chuyến tàu cuối \(21:00\)/);
    assert.match(main, /Dự phòng: Bảo tàng nếu mưa/);
    assert.match(main, /0\/2 mục đã xong \/ dự kiến chi ¥1\.200 \/ chuyến tàu cuối 21:00/);
    assert.equal(await page.locator('[data-act=done]').count(), 0, 'chưa tới ngày thì chưa đánh dấu xong được');

    await page.locator('[data-act=edit-entry]').first().click();
    await sheet().locator('[data-act=shift]').click();
    await sheet().locator('[name=minutes]').fill('30');
    await sheet().locator('button[type=submit]').click();
    await expectToast(/Đã dời muộn 30 phút/);
    await noSheet();
    const times = await page.evaluate(async (hash) => { const st = await import('./src/store.js'); return st.get('trips', hash.split('/').pop()).timeline.map((e) => `${e.start}-${e.end}`); }, naraHash);
    assert.deepEqual(times, ['08:30-09:30', '18:00-22:00']);
    await shot('13-trip-plan');
  });

  await step('Chi phí: ngân sách 80% và vượt', async () => {
    await page.click('.tabs a[href$="tab=cost"]');
    await page.waitForSelector('[data-act=add-expense]');
    const addExpense = async (amount, note) => {
      await page.click('[data-act=add-expense]');
      const f = sheet();
      await f.locator('[name=amount]').fill(String(amount));
      await f.locator('[name=note]').fill(note);
      await f.locator('button[type=submit]').click();
      await noSheet();
    };
    await addExpense(9000, 'Khách sạn');
    assert.doesNotMatch(await mainText(), /Đã chi \d+% ngân sách/);
    await addExpense(8000, 'Ăn tối');
    const onPlan = async (re) => { await page.click('.tabs a[href$="tab=plan"]'); await page.waitForFunction((x) => new RegExp(x).test(document.querySelector('main .notice')?.textContent || ''), re.source); await page.click('.tabs a[href$="tab=cost"]'); await page.waitForSelector('[data-act=add-expense]'); };
    assert.match(await mainText(), /85%[\s\S]*Chỉ còn ¥3\.000/);
    await onPlan(/Đã chi 85% ngân sách, còn ¥3\.000/);
    await addExpense(3500, 'Taxi');
    await onPlan(/Đã vượt ngân sách ¥500/);
    await go('#/trips');
    assert.match(await mainText(), /Nara cuối tuần[\s\S]*Vượt ngân sách[\s\S]*còn 10 ngày/);
    await shot('15-trip-cost');
  });

  await step('Trong ngày đi: báo đang trễ, dời lịch, đánh dấu xong tự ghi lượt ghé, điểm bỏ lỡ', async () => {
    const tid = await page.evaluate(async () => {
      const st = await import('./src/store.js');
      const d = await import('./src/lib/dates.js');
      const yasaka = st.findPlaceByName('八坂神社');
      const kiyo = st.findPlaceByName('清水寺');
      const t = await st.save('trips', { name: 'Dạo Gion hôm nay', startDate: d.today(), endDate: d.addDays(d.today(), 1), timeline: [
        { id: 'e-a', date: d.today(), type: 'visit', title: yasaka.name, placeId: yasaka.id, start: '00:01', end: '00:31', status: 'plan' },
        { id: 'e-b', date: d.today(), type: 'eat', title: 'Ăn tối', start: '00:40', end: '01:10', status: 'plan' },
        { id: 'e-c', date: d.today(), type: 'visit', title: 'Điểm bỏ lỡ', placeId: kiyo.id, start: '02:00', status: 'skip' },
        { id: 'e-d', date: d.today(), type: 'note', title: 'Gặp một đám rước', note: 'Kiệu đi ngang phố.', start: '03:00', status: 'done' },
        { id: 'e-e', date: d.addDays(d.today(), 1), type: 'visit', title: 'Vườn Maruyama', start: '10:00', end: '11:00', status: 'plan', alt: 'Bảo tàng nếu mưa' },
      ] });
      return t.id;
    });
    await go(`#/trips/${tid}?tab=plan`);
    assert.match(await text('.tabs [aria-current=true]'), /Lịch trình/);
    assert.match(await page.locator('[data-act=late]').innerText(), /Tôi đang trễ \d+ phút/);
    await page.click('[data-act=late]');
    await sheet().locator('[name=minutes]').fill('5');
    await sheet().locator('button[type=submit]').click();
    await expectToast(/Đã dời lịch 5 phút/);
    const starts = await page.evaluate(async (id) => (await import('./src/store.js')).get('trips', id).timeline.map((e) => e.start), tid);
    assert.deepEqual(starts, ['00:06', '00:45', '02:00', '03:00', '10:00'], 'mục bỏ lỡ, mục đã xong và mục của ngày khác không bị dời');
    // thời tiết từng ngày của chuyến, lấy tại địa điểm đầu tiên có toạ độ
    await page.click('[data-act=trip-weather]');
    await page.waitForFunction(() => /Ít mây/.test(document.querySelector('main')?.textContent || ''), null, { timeout: 15000 });
    const plan = await mainText();
    assert.match(plan, /Ít mây, 3–12°C/);
    assert.match(plan, /Mưa, 5–9°C, khả năng mưa 85%/);
    const visits = await count('visits');
    await page.locator('[data-act=done]').first().click();
    await expectToast(/Đã xong và ghi lượt ghé 八坂神社/);
    assert.equal(await count('visits'), visits + 1);
    await page.waitForFunction(() => document.querySelectorAll('.strip-item.is-done').length === 2);
    assert.match(await mainText(), /Thực tế 00:06–\d\d:\d\d/);
    await page.click('.tabs a[href$="tab=stops"]');
    await page.waitForFunction(() => document.querySelectorAll('.strip-item').length === 1);
    await page.click('.tabs a[href$="tab=memo"]');
    await page.waitForFunction(() => /Chưa kịp ghé/.test(document.querySelector('main')?.textContent || ''));
    const main = await mainText();
    assert.match(main, /Chưa kịp ghé: Điểm bỏ lỡ/);
    assert.match(main, /Chuyện đáng nhớ[\s\S]*Gặp một đám rước[\s\S]*Kiệu đi ngang phố/);
    await page.click('[data-act=wish-skipped]');
    await sheet().locator('[data-act=yes]').click();
    await expectToast(/Đã thêm 1 nơi vào danh sách muốn đi/);
    assert.equal(await page.evaluate(async () => (await import('./src/store.js')).findPlaceByName('清水寺').wish), true);
  });

  await step('Nhật ký: AI viết từ ghi chép, sửa câu chữ, món ăn từ ảnh, món muốn thử', async () => {
    await go('#/diary');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[data-act=write]').click();
    await expectToast(/AI đã viết xong/);
    assert.match(aiCalls.at(-1).body.messages[1].content, /八坂神社/, 'AI nhận lượt ghé có thật của hôm nay');
    assert.match(await s.locator('[name=text]').inputValue(), /Buổi sáng ở 清水寺/);
    await s.locator('[data-act=polish]').click();
    await expectToast(/AI đã sửa câu chữ/);
    assert.equal(await s.locator('[name=text]').inputValue(), 'Câu chữ đã sửa.');
    await s.locator('[name=title]').fill('Ngày ở Gion');
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { label: 'DIARY' }));
    await page.waitForFunction(() => document.querySelectorAll('.sheet .photo-picker .thumb, .sheet [data-photos] .thumb').length === 1);
    await s.locator('button[type=submit]').click();
    await expectToast(/Đã lưu nhật ký/);
    await noSheet();
    assert.match(await mainText(), /Ngày ở Gion[\s\S]*Câu chữ đã sửa/);
    assert.equal(await count('diaries'), 1);
    await shot('16-diary');

    await page.click('.tabs a[href$="t=food"]');
    await page.waitForFunction(() => /Món ăn/.test(document.querySelector('.fab')?.textContent || ''));
    await page.click('.fab');
    s = sheet();
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { label: 'RAMEN' }));
    await page.waitForFunction(() => document.querySelectorAll('.sheet .photo-picker .thumb').length === 1);
    await s.locator('[data-act=ai-food]').click();
    await page.waitForFunction(() => document.querySelector('.sheet [name=name]')?.value === '味噌ラーメン');
    assert.deepEqual([await s.locator('[name=kind]').inputValue(), await s.locator('[name=price]').inputValue()], ['ramen', '980']);
    await s.locator('input[name=taste][value="5"]').check({ force: true });
    await s.locator('button[type=submit]').click();
    await expectToast(/Đã ghi món ăn/);
    await noSheet();
    assert.match(await mainText(), /味噌ラーメン[\s\S]*¥980/);
    await shot('18-food');
    await page.click('.fab');
    s = sheet();
    await s.locator('[name=name]').fill('たこ焼き');
    await s.locator('[name=wish]').check({ force: true });
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await mainText(), /Muốn thử[\s\S]*たこ焼き[\s\S]*Đã ăn[\s\S]*味噌ラーメン/);
    await shot('18b-food-wish');
    await go('#/diary');
    await page.click('main a[href="#/summary"]');
    await page.waitForSelector('.stat-grid');
    assert.match(await text('#tabbar [aria-current]'), /Nhật ký/);
    assert.equal(await count('foods'), 2);
  });

  await step('Tàu và vé tháng: khai báo, ước tính khi chưa có key, rồi tìm trên web', async () => {
    await go('#/rail');
    assert.match(await mainText(), /Chưa tìm web được/);
    await page.click('[data-act=pass]');
    const s = sheet();
    await s.locator('[name=from]').fill('中野駅');
    await s.locator('[name=to]').fill('新宿');
    await s.locator('[data-act=fill]').click();
    await expectToast(/AI liệt kê 4 ga/);
    await s.locator('button[type=submit]').click();
    await noSheet();
    await expectToast(/Đã lưu vé tháng/);
    assert.match(await mainText(), /Vé tháng 中野 – 新宿[\s\S]*中野、東中野、大久保、新宿[\s\S]*4 ga chưa có vị trí/);
    await page.click('[data-act=locate]');
    await expectToast(/Đã đặt vị trí 4 ga/);
    assert.equal(await count('stations'), 4);
    await settle();
    await page.fill('[name=from]', '中野');
    await page.fill('[name=to]', '清水寺');
    await page.click('form[data-submit=fare] button[type=submit]');
    await page.waitForFunction(() => /Ước tính phải trả/.test(document.querySelector('main')?.textContent || ''));
    assert.equal(searchCalls.length, 0);

    await go('#/settings');
    const addEnv = async (...names) => {
      setEnv(names);
      await page.reload();
      await page.waitForSelector('#st-keys');
      await unfold('main');
      await page.waitForSelector(`[data-act=test][data-id=${names.includes('NAVITIME_RAPIDAPI_KEY') ? 'navitime' : 'tavily'}]`);
    };
    await addEnv('DEEPINFRA_API_KEY', 'TAVILY_API_KEY');
    await page.click('[data-act=test][data-id=tavily]');
    await expectToast(/Tavily chạy tốt, tìm được 1 nguồn/);
    assert.equal(tavilyCalls.at(-1).auth, 'Bearer tvly-789');
    await addEnv('DEEPINFRA_API_KEY', 'TAVILY_API_KEY', 'GEMINI_API_KEY');
    await page.waitForSelector('#st-keys');
    await unfold('main');
    await page.waitForSelector('[data-act=test][data-id=gemini]');
    await go('#/rail');
    await page.fill('[name=from]', '中野');
    await page.fill('[name=to]', '鎌倉');
    await page.click('form[data-submit=fare] button[type=submit]');
    await page.waitForSelector('.fare');
    assert.equal(searchCalls.at(-1).key, 'g-key-456');
    assert.match(searchCalls.at(-1).q, /中野[\s\S]*commuter pass/);
    const cards = await page.locator('.fare').allInnerTexts();
    assert.match(cards[0], /Dùng vé tháng tới Shinjuku[\s\S]*¥850[\s\S]*vé tháng bớt ¥170/);
    assert.match(cards[1], /¥1\.100/);
    assert.match(await page.locator('a[href*="transit.yahoo.co.jp"]').getAttribute('href'), /from=%E4%B8%AD%E9%87%8E/);
    assert.match(await page.locator('.g-suggest').getAttribute('srcdoc'), /Google: 日光/);
    await page.locator('[data-act=to-trip]').first().click();
    await sheet().getByText('Nara cuối tuần').click();
    await expectToast(/Đã ghi vào Nara cuối tuần/);
    await shot('23-rail');
  });

  await step('Vé tháng với NAVITIME: chọn đúng tuyến, giá đã trừ vé tháng', async () => {
    await go('#/settings');
    setEnv(['DEEPINFRA_API_KEY', 'TAVILY_API_KEY', 'GEMINI_API_KEY', 'NAVITIME_RAPIDAPI_KEY']);
    await page.reload();
    await page.waitForSelector('#st-keys');
    await unfold('main');
    await page.click('[data-act=test][data-id=navitime]');
    await expectToast(/còn trả ¥838 thay vì ¥1012/);
    await go('#/rail');
    await page.click('[data-act=pass-route]');
    await sheet().getByText('ＪＲ中央線').click();
    await expectToast(/Đã ghi tuyến vé tháng/);
    await page.fill('[name=from]', '中野');
    await page.fill('[name=to]', '清水寺');
    const web = searchCalls.length;
    await page.click('form[data-submit=fare] button[type=submit]');
    await page.waitForFunction(() => /do NAVITIME tính, đã trừ vé tháng/.test(document.querySelector('main')?.textContent || ''));
    assert.equal(searchCalls.length, web, 'có giá NAVITIME thì không tìm web nữa');
    assert.match((await page.locator('.fare').first().innerText()), /¥838[\s\S]*vé tháng bớt ¥174[\s\S]*vé tháng[\s\S]*¥838/);
    assert.deepEqual(JSON.parse(naviCalls.at(-1).q.get('commuter_pass')), [{ link: '55', start: '101', goal: '102', direction: 'up' }]);
    assert.equal(naviCalls.at(-1).key, 'rapid-321');
    await shot('23b-navitime');
    setEnv(['DEEPINFRA_API_KEY', 'TAVILY_API_KEY', 'GEMINI_API_KEY']);
    await page.reload();
    await page.waitForTimeout(300);
  });

  await step('Bản đồ không còn chữ Hán: ghim, tên nơi, ô tỉnh; AI ghi romaji còn thiếu', async () => {
    await go('#/map');
    await page.waitForSelector('.leaflet-marker-icon');
    const noHan = () => page.evaluate(() => [...document.querySelectorAll('.leaflet-marker-icon, .leaflet-control, .tilemap text')].map((e) => `${e.title || ''} ${e.textContent}`).filter((t) => /[\u3040-\u30ff\u3400-\u9fff]/.test(t)));
    assert.deepEqual(await noHan(), []);
    await page.waitForSelector('.maplibregl-canvas', { state: 'attached' });
    if (await page.locator('[data-act=readings]').count()) {
      await page.click('[data-act=readings]');
      await expectToast(/AI đã ghi romaji cho \d+ nơi/);
      assert.equal(await page.locator('[data-act=readings]').count(), 0);
    }
    assert.deepEqual(await noHan(), []);
    await shot('24b-map-romaji');
  });

  await step('Goshuin là một tab riêng, có danh sách chùa và đền; Hỏi AI là một tab', async () => {
    assert.deepEqual(await page.locator('#tabbar .tab').allInnerTexts(), ['Đã đến', 'Goshuin', 'Hỏi AI', 'Kế hoạch', 'Nhật ký']);
    await go('#/home');
    await page.click('main a[href="#/map"]');
    await page.waitForSelector('#mv-map');
    assert.match(await text('#tabbar [aria-current]'), /Đã đến/);
    await page.click('#topbar [aria-label="Quay lại"]');
    await page.waitForSelector('.quick');
    await shot('30-home');
    await page.locator('#tabbar .tab', { hasText: 'Goshuin' }).click();
    await page.waitForSelector('.photo-grid');
    assert.match(await text('#tabbar [aria-current]'), /Goshuin/);
    await page.click('[data-act=show][data-v=temples]');
    await settle();
    assert.match(await mainText(), /Đã đến \d+ chùa và \d+ đền/);
    assert.equal(await page.locator('.filters').count(), 0, 'bộ lọc gập lại khi chưa dùng');
    await page.click('[data-act=filters]');
    await page.selectOption('[data-key=need]', 'none');
    await settle();
    assert.ok((await page.locator('#it-result .row').allInnerTexts()).every((t) => /chưa có goshuin/.test(t)));
    await shot('24c-temples');
    await page.selectOption('[data-key=need]', '');
    await settle();
    await page.click('[data-act=show][data-v=album]');
    await page.locator('#tabbar .tab-big').click();
    await page.waitForSelector('.chat-input');
    assert.match(await text('#tabbar [aria-current]'), /Hỏi AI/);
    await shot('24d-ai-tab');
  });

  await step('Thời tiết: có tuyết hay không, ngày xa xem các năm trước', async () => {
    await go('#/weather');
    await page.waitForFunction(() => /Có tuyết/.test(document.querySelector('main')?.textContent || ''));
    await page.click('[data-act=add]');
    const s = sheet();
    await s.locator('[name=pref]').selectOption('1');
    await s.locator('[name=from]').fill(await dayPlus(60));
    await s.locator('[name=to]').fill(await dayPlus(61));
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /Còn quá xa để dự báo: 3 năm trước cùng dịp/.test(document.querySelector('main')?.textContent || ''));
    assert.match(await mainText(), /Hokkaido[\s\S]*% số ngày có tuyết/);
    await shot('24-weather');
  });

  await step('Gợi ý tour: tìm Google, thời tiết, AI xếp ngày, lưu thành chuyến đi', async () => {
    const trips = await count('trips');
    await go('#/tour');
    await page.fill('[name=area]', 'Tochigi');
    await page.fill('[name=wish]', 'chùa và onsen');
    await page.fill('[name=startDate]', R2.in3);
    await page.click('form[data-submit=go] button[type=submit]');
    await page.waitForSelector('[data-act=save]');
    await page.waitForFunction(() => { const y = document.querySelector('[data-tour]').getBoundingClientRect().top; return y > 0 && y < 200; });
    const ask = aiCalls.at(-1).body.messages[1].content;
    assert.match(ask, /GOOGLE-NOTE/);
    assert.match(ask, /Weather:\nTochigi/);
    assert.match(ask, /Commuter pass: 中野 to 新宿/);
    const main = await mainText();
    assert.match(main, /Hai ngày ở Nikkō[\s\S]*khoảng ¥1\.800[\s\S]*輪王寺[\s\S]*Mua vé ngày của Tōbu/);
    assert.match(main, /<img src=x onerror/, 'chữ do AI trả về hiện như chữ thường');
    await shot('25-tour');
    await page.click('[data-act=save]');
    await page.waitForFunction(() => /^#\/trips\/.+tab=plan/.test(location.hash));
    assert.equal(await count('trips'), trips + 1);
    assert.match(await mainText(), /輪王寺/);
    assert.equal(await page.evaluate(async () => (await import('./src/store.js')).all('places').filter((p) => p.name === '清水寺').length), 1, 'nơi đã có trong sổ thì không tạo lại');
    await shot('26-tour-trip');
  });

  await step('Tổng kết: tháng, năm, nơi đi nhiều lần, gộp nơi trùng và hoàn tác', async () => {
    await page.evaluate(async () => {
      const st = await import('./src/store.js');
      const { today } = await import('./src/lib/dates.js');
      const p = await st.save('places', { name: '清水寺', category: 'temple', pref: 26, goshuin: {}, tags: [], notes: 'mục nhập trùng' });
      await st.save('visits', { placeId: p.id, date: today(), photoIds: [], notes: 'từ mục trùng' });
      await st.save('visits', { placeId: p.id, date: '2026-01-02', photoIds: [] });
      await st.save('visits', { placeId: p.id, date: '2026-02-03', photoIds: [] });
    });
    const n = { places: await count('places'), visits: await count('visits'), photos: await count('photos') };
    await go('#/summary');
    let main = await mainText();
    assert.match(main, /Có vẻ bị nhập trùng[\s\S]*清水寺 và 清水寺/);
    await page.click('[data-act=write]');
    await page.waitForFunction(() => /Một tháng nhiều dấu chân của bạn/.test(document.querySelector('main')?.textContent || ''));
    await page.click('[data-act=mode][data-v=year]');
    await settle();
    await page.selectOption('select[data-change=year]', '2026'); // năm cố định, để kết quả không đổi theo ngày chạy
    await settle();
    main = await mainText();
    assert.match(main, /Nơi đi nhiều lần/);
    await shot('27-summary-year');
    await page.click('[data-act=merge]');
    await sheet().locator('[data-id]').first().click();
    await noSheet();
    await page.waitForFunction(() => /Đã gộp vào 清水寺/.test(document.querySelector('#toast.show')?.textContent || ''));
    assert.equal(await count('places'), n.places - 1);
    assert.equal(await count('photos'), n.photos, 'gộp không làm mất ảnh');
    assert.doesNotMatch(await mainText(), /Có vẻ bị nhập trùng/);
    await page.click('#toast .toast-btn');
    await expectToast(/Đã hoàn tác/);
    assert.deepEqual([await count('places'), await count('visits')], [n.places, n.visits]);
    await page.click('[data-act=keep-both]');
    await page.waitForFunction(() => !/Có vẻ bị nhập trùng/.test(document.querySelector('main')?.textContent || ''));
    await page.click('[data-act=mode][data-v=month]');
    await shot('28-summary-month');
  });

  await step('Trợ lý dùng công cụ: tìm Google, thời tiết, vé tàu, gộp trùng, viết nhật ký, xếp thứ tự', async () => {
    await go('#/ai');
    const say = async (q) => { await settle(); const n = await page.locator('.msg.user').count(); await page.fill('textarea[name=q]', q); await page.press('textarea[name=q]', 'Enter'); await page.waitForFunction((k) => document.querySelectorAll('.msg.user').length > k, n); };
    const done = () => page.waitForSelector('.msg.pending', { state: 'detached', timeout: 25000 });
    assistantScript.push(
      { say: '', tools: [{ name: 'search', q: 'tuyết ở Nikkō' }, { name: 'weather', pref: 9 }, { name: 'summary', period: '2026' }] },
      { say: '', tools: [{ name: 'fare', from: '中野', to: '鎌倉' }, { name: 'nearby', km: 10 }, { name: 'bịa' }] },
      { say: 'Có tuyết.' },
    );
    await say('Nikkō có tuyết không?');
    await done();
    const sent = aiCalls.filter((c) => /trợ lý trong một app/.test(c.body.messages[0].content)).slice(-2).map((c) => c.body.messages.at(-1).content);
    assert.match(sent[0], /GOOGLE-NOTE[\s\S]*Tochigi[\s\S]*nhap_trung|GOOGLE-NOTE[\s\S]*Tochigi/);
    assert.match(sent[1], /850/);
    assert.match(await page.locator('.msg.assistant').last().innerText(), /Có tuyết/);
    assistantScript.push({ say: 'Xong.', actions: [
      { op: 'add', type: 'diary', data: { date: '2026-01-02', text: 'Trợ lý ghi hộ.' } },
      { op: 'update', type: 'dayplan', data: { stops: ['八坂神社', '六波羅蜜寺'], goal: 'money', optimize: true } },
    ] });
    await say('ghi nhật ký và xếp thứ tự đi');
    await done();
    assert.equal(await count('diaries'), 2);
    assert.match(await page.locator('.ai-card').last().innerText(), /nhật ký/i);
    const plan = await page.evaluate(async () => (await import('./src/store.js')).getMeta('planner').stops.length);
    assert.equal(plan, 2);
    const ids = await page.evaluate(async () => (await import('./src/store.js')).all('places').filter((p) => p.name === '清水寺').map((p) => p.id));
    assert.equal(ids.length, 2);
    assistantScript.push({ say: '', find: [{ type: 'place', q: '清水寺' }] });
    assistantScript.push({ say: 'chờ' });
    await say('hai mục 清水寺');
    await done();
    const refs = [...new Set([...aiCalls.at(-1).body.messages.at(-1).content.matchAll(/"id":"(p\d+)"/g)].map((m) => m[1]))];
    assistantScript.push({ say: 'Đã gộp.', actions: [{ op: 'update', type: 'merge', data: { keep: refs[0], drop: refs[1] } }] });
    await say('gộp lại');
    await sheet().locator('[data-act=yes]').click();
    await done();
    assert.equal(await page.evaluate(async () => (await import('./src/store.js')).all('places').filter((p) => p.name === '清水寺').length), 1);
    await shot('29-assistant-tools');
    await page.click('#topbar [data-act=clear]');
  });

  let backupPath = '';
  const before = {};
  await step('Sao lưu: tệp zip đầy đủ, không chứa API key', async () => {
    for (const s of ['places', 'visits', 'items', 'books', 'fortunes', 'charms', 'reminders', 'trips', 'expenses', 'plans', 'routes', 'progress', 'foods', 'events', 'rides', 'stations', 'goals', 'diaries', 'photos']) before[s] = await count(s);
    await go('#/data');
    const dl = page.waitForEvent('download');
    await page.click('[data-act=backup]');
    const file = await dl;
    assert.match(file.suggestedFilename(), /^tabicho-sao-luu-\d{8}\.zip$/);
    backupPath = await file.path();
    await expectToast(/Đã tạo bản sao lưu/);
    const zip = await readZip(await readFile(backupPath));
    const raw = await zip.get('data.json').text();
    assert.doesNotMatch(raw, SECRET);
    const data = JSON.parse(raw);
    assert.equal(data.app, 'tabicho');
    assert.equal(data.stores.places.length, before.places);
    assert.equal(data.stores.visits.length, before.visits);
    assert.equal(data.photos.length, before.photos);
    assert.ok(!('ai' in data.meta));
    assert.equal(data.schema, 3);
    assert.equal(data.stores.diaries.length, 2);
    assert.equal(data.stores.foods.length, 2);
    for (const p of data.photos) {
      assert.ok(zip.has(`photos/${p.id}.jpg`) && zip.has(`photos/${p.id}.thumb.jpg`));
      const bytes = await zip.get(`photos/${p.id}.jpg`).bytes();
      assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    }
    assert.match(await text('main'), /Lần sao lưu gần nhất: hôm nay/);
  });

  await step('Xuất CSV', async () => {
    const dl = page.waitForEvent('download');
    await unfold('main');
    await page.click('[data-act=csv]');
    const zip = await readZip(await readFile(await (await dl).path()));
    assert.deepEqual([...zip.keys()], ['dia-diem.csv', 'luot-ghe.csv', 'suu-tap.csv', 'chuyen-di.csv', 'chi-tieu.csv', 'nhat-ky.csv', 'hanh-huong.csv', 'mon-an.csv', 'chuyen-tau.csv', 'lich-trinh.csv', 'omikuji-omamori.csv']);
    assert.match(await zip.get('mon-an.csv').text(), /味噌ラーメン/);
    assert.match(await zip.get('nhat-ky.csv').text(), /Ngày ở Gion/);
    assert.match(await zip.get('lich-trinh.csv').text(), /Nara cuối tuần,\d{4}-\d{2}-\d{2},08:30,09:30,Di chuyển,Tàu đi Nara/);
    const csv = await zip.get('dia-diem.csv').text();
    assert.deepEqual([...(await zip.get('dia-diem.csv').bytes()).subarray(0, 3)], [0xef, 0xbb, 0xbf], 'CSV phải có BOM để Excel đọc đúng');
    assert.ok(csv.startsWith('Tên,Cách đọc,'));
    assert.match(csv, /清水寺,Kiyomizu-dera,Chùa Thanh Thuỷ,Chùa,Kyoto,京都市 東山区,34\.994856,135\.785046/);
    await expectToast(/Đã xuất 11 tệp CSV/);
  });

  await step('Xoá toàn bộ rồi khôi phục từ bản sao lưu', async () => {
    await go('#/data');
    await unfold('main');
    await page.click('[data-act=wipe]');
    await sheet().locator('[data-act=yes]').click();
    await sheet().locator('[data-act=yes]').click();
    await page.waitForSelector('[data-act="demo"]');
    assert.equal(await count('places'), 0);
    assert.equal(await count('photos'), 0);
    await go('#/data');
    await page.locator('input[data-change=restore]').setInputFiles(backupPath);
    await sheet().locator('[data-act=yes]').click();
    await expectToast(/Đã khôi phục/);
    for (const [s, n] of Object.entries(before)) assert.equal(await count(s), n, `kho ${s} sau khi khôi phục`);
    await go('#/goshuin');
    await page.waitForFunction(() => [...document.querySelectorAll('.photo-grid img')].filter((i) => i.naturalWidth > 0).length >= 1);
    await go('#/settings');
    assert.match(await text('main'), /Đã đăng nhập/, 'khôi phục không làm mất đăng nhập');
    // khôi phục lần hai ở chế độ gộp: không sinh bản ghi trùng
    await go('#/data');
    await page.locator('input[data-change=restore]').setInputFiles(backupPath);
    await sheet().locator('[data-id=merge]').click();
    await expectToast(/Đã khôi phục/);
    for (const [s, n] of Object.entries(before)) assert.equal(await count(s), n, `kho ${s} sau khi gộp`);
    // tệp không phải bản sao lưu
    await page.locator('input[data-change=restore]').setInputFiles({ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('không phải zip') });
    await expectToast(/không phải tệp ZIP hợp lệ/i);
  });

  await step('Dữ liệu mẫu: nạp rồi xoá, không đụng tới dữ liệu thật', async () => {
    await go('#/data');
    const places = await count('places');
    await unfold('main');
    await page.click('[data-act=demo-load]');
    await expectToast(/Đã nạp dữ liệu mẫu/);
    assert.equal(await count('places'), places + 12);
    await go('#/home');
    await page.waitForSelector('.quick');
    await shot('12-home-demo');
    // thanh tab ghim sát mép dưới, đứng yên khi cuộn tới cuối trang
    for (const y of [0, 300, 1e6]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      const bar = await page.locator('.tabbar').boundingBox();
      assert.ok(bar.x === 0 && bar.width === 390 && Math.abs(bar.y + bar.height - 844) < 1, `thanh tab lệch khi cuộn ${y}: ${JSON.stringify(bar)}`);
    }
    assert.ok(await page.evaluate(() => document.querySelector('#view').lastElementChild.getBoundingClientRect().bottom <= document.querySelector('.tabbar').getBoundingClientRect().top), 'cuối trang không bị thanh tab che');
    await go('#/data');
    await unfold('main');
    await page.click('[data-act=demo-remove]');
    await expectToast(/Đã xoá dữ liệu mẫu/);
    for (const [s, n] of Object.entries(before)) assert.equal(await count(s), n, `kho ${s} sau khi xoá dữ liệu mẫu`);
  });

  await step('Turso: đẩy lên, máy thứ hai lấy về, sửa hai chiều, mất mạng, xoá một máy', async () => {
    const counts = async (p) => p.evaluate(async () => {
      const db = await new Promise((res) => { const q = indexedDB.open('tabicho'); q.onsuccess = () => res(q.result); });
      const n = (s) => new Promise((res) => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => res(q.result); });
      const out = {};
      for (const s of ['places', 'visits', 'items', 'trips', 'expenses', 'foods', 'diaries', 'stations', 'photos', 'outbox']) out[s] = await n(s);
      db.close();
      return out;
    });
    const synced = (p) => p.waitForFunction(() => /Mọi thứ đã lưu trên Turso/.test(document.querySelector('[data-sync]')?.textContent || ''));
    const join2 = async (p) => {
      await p.goto(`${base}/index.html#/data`);
      await p.locator('main a[href="#/settings"]', { hasText: 'Mở Cài đặt' }).click();
      await p.fill('[name=password]', PASSWORD);
      await p.click('form[data-submit=login] button[type=submit]');
      await p.waitForFunction(() => /Đã đăng nhập/.test(document.querySelector('main').textContent));
      await p.evaluate(() => { location.hash = '#/data'; });
      await synced(p);
    };
    await go('#/data');
    assert.match(await text('main'), /Vercel chưa có biến TURSO_DATABASE_URL và TURSO_AUTH_TOKEN/);
    setEnv(Object.keys(KEYS));
    process.env.TURSO_AUTH_TOKEN = 'sai-token';
    await page.reload();
    await page.waitForFunction(() => /Turso từ chối TURSO_AUTH_TOKEN/.test(document.querySelector('[data-sync]')?.textContent || ''));
    setEnv(Object.keys(KEYS));
    await page.click('[data-act=sync]');
    await synced(page);
    await shot('26b-turso');
    const mine = await counts(page);
    assert.equal(mine.outbox, 0);
    assert.ok(mine.photos >= 1);
    const dump = JSON.stringify([hrana.db.prepare('SELECT * FROM tabicho_records').all(), hrana.db.prepare('SELECT id, info FROM tabicho_photos').all()]);
    assert.doesNotMatch(dump, new RegExp(`${SECRET.source}|apiKey|login`), 'key và token không được lên Turso');
    assert.equal(hrana.db.prepare('SELECT count(*) AS n FROM tabicho_photos WHERE image IS NOT NULL').get().n, mine.photos);

    const ctx2 = await browser.newContext({ viewport: { width: 1200, height: 800 }, locale: 'vi-VN', timezoneId: 'Asia/Tokyo' });
    await noDirect(ctx2);
    await ctx2.route(/tiles\.openfreemap|gsi\.go\.jp|open-meteo|nominatim/, (r) => r.abort());
    const two = await ctx2.newPage();
    two.setDefaultTimeout(8000);
    two.on('pageerror', (e) => problems.push(`máy hai: ${e.message}`));
    await join2(two);
    assert.deepEqual(await counts(two), mine, 'máy hai có đủ dữ liệu và ảnh');
    await two.evaluate(() => { location.hash = '#/goshuin'; });
    await two.waitForFunction(() => { const i = document.querySelector('.photo-grid img'); return i && i.naturalWidth > 0; });

    // Máy hai sửa, máy một nhận.
    await two.evaluate(async () => { const st = await import('./src/store.js'); const p = st.all('places')[0]; await st.save('places', { ...p, notes: 'sửa từ máy hai' }); await (await import('./src/sync.js')).syncNow(); });
    await page.click('[data-act=sync]');
    await expectToast(/Đã đồng bộ xong/);
    assert.equal(await page.evaluate(async () => (await import('./src/store.js')).all('places').some((p) => p.notes === 'sửa từ máy hai')), true);

    // Mất mạng: ghi vẫn được, có mạng lại thì tự lên.
    tursoDown = true;
    const id = await page.evaluate(async () => { const st = await import('./src/store.js'); const p = await st.save('places', { name: 'Offline', category: 'other' }); return p.id; });
    await page.waitForFunction(() => /Còn 1 thay đổi chờ gửi/.test(document.querySelector('[data-sync]')?.textContent || ''));
    tursoDown = false;
    await page.click('[data-act=sync]');
    await synced(page);
    const nameOnTwo = () => two.evaluate(async (pid) => { await (await import('./src/sync.js')).syncNow(); return (await import('./src/store.js')).get('places', pid)?.name || null; }, id);
    assert.equal(await nameOnTwo(), 'Offline');
    // Xoá ở máy một thì máy hai cũng mất.
    await page.evaluate(async (pid) => { await (await import('./src/store.js')).remove('places', pid); await (await import('./src/sync.js')).syncNow(); }, id);
    assert.equal(await nameOnTwo(), null);

    // Xoá riêng máy hai: Turso và máy một giữ nguyên, nối lại là có đủ.
    await two.evaluate(() => { location.hash = '#/data'; });
    await two.locator('#dt-more:not([open]) > summary').click();
    await two.click('[data-act=wipe]');
    await two.getByText('Chỉ xoá trên máy này').click();
    await two.locator('.sheet-layer.open [data-act=yes]').last().click();
    await two.getByRole('button', { name: 'Xoá sạch' }).click();
    await two.waitForFunction(() => /#\/home/.test(location.hash));
    assert.equal((await counts(two)).places, 0);
    await join2(two);
    const now = await counts(page);
    assert.deepEqual(await counts(two), now);
    assert.equal(now.places, mine.places);

    // Xoá cả trên Turso: máy hai xoá, máy một nhận được.
    await two.evaluate(async () => { await (await import('./src/sync.js')).wipeRemote(); });
    assert.equal(hrana.db.prepare('SELECT count(*) AS n FROM tabicho_records WHERE deleted = 0').get().n, 0);
    await ctx2.close();
    // Đăng xuất trước khi nhận lệnh xoá thì máy một giữ nguyên dữ liệu, và các chức năng cần key tắt hết.
    await go('#/settings');
    await page.click('[data-act=logout]');
    await sheet().locator('[data-act=yes]').click();
    await page.waitForSelector('form[data-submit=login]');
    await go('#/data');
    assert.match(await text('main'), /Bạn chưa đăng nhập/);
    // Phiên hết hạn giữa chừng: app tự chuyển sang chưa đăng nhập.
    assert.equal(await page.evaluate(async () => (await fetch('api/turso', { method: 'POST', body: '{}' })).status), 440);
    // Key không nằm ở bất kỳ đâu trong trình duyệt hay trong phản hồi của máy chủ.
    const stored = await page.evaluate(async () => {
      const db = await new Promise((res) => { const q = indexedDB.open('tabicho'); q.onsuccess = () => res(q.result); });
      const rows = await new Promise((res) => { const q = db.transaction('meta').objectStore('meta').getAll(); q.onsuccess = () => res(q.result); });
      db.close();
      return JSON.stringify([rows, { ...localStorage }, document.cookie]);
    });
    assert.doesNotMatch(stored, SECRET);
    assert.ok(apiAnswers.length > 20 && !apiAnswers.some((a) => SECRET.test(a)), 'phản hồi của máy chủ không chứa key');
    assert.equal((await counts(page)).places, mine.places);
  });

  await step('Hướng dẫn: giới thiệu lần đầu, nút dấu hỏi, trang chung, tắt và bật lại', async () => {
    await page.evaluate(async () => { const s = await import('./src/store.js'); await s.setMeta('guideSeen', {}); });
    await go('#/places');
    assert.equal(await page.locator('.guide-intro').count(), 0, 'màn hình con chỉ có nút dấu hỏi');
    await go('#/home');
    assert.match(await text('.guide-intro'), /Ghi lại nơi vừa đến/);
    await page.click('.guide-intro [data-act=guide-hide]');
    await page.waitForSelector('.guide-intro', { state: 'detached' });
    await go('#/goshuin');
    await page.click('#topbar [data-act=guide]');
    const s = sheet();
    await s.locator('.guide-steps li').first().waitFor();
    assert.ok(await s.locator('.guide-steps li').count() >= 3);
    await s.locator('[data-to=ai]').click();
    await noSheet();
    assert.equal(await page.evaluate(() => location.hash), '#/ai');
    await go('#/goshuin');
    assert.equal(await page.locator('.guide-intro').count(), 0, 'đã đọc hướng dẫn thì không giới thiệu nữa');
    await go('#/settings');
    await page.click('main a[href="#/guide"]');
    await page.waitForSelector('[data-act=intro-toggle]');
    assert.equal(await page.locator('details.group').count(), 17);
    await page.click('[data-act=intro-toggle]');
    await page.waitForFunction(() => /Bật lại/.test(document.querySelector('[data-act=intro-toggle]').textContent));
    await go('#/trips');
    assert.equal(await page.locator('.guide-intro').count(), 0);
    await page.evaluate(async () => { const st = await import('./src/store.js'); await st.setMeta('guideOff', false); });
  });

  await step('Giao diện tối và bố cục màn hình rộng', async () => {
    await go('#/settings');
    await page.click('[data-act=theme][data-v=dark]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await go('#/home');
    await shot('13-dark-home');
    await go('#/summary');
    await shot('14-dark-summary');
    await page.setViewportSize({ width: 1200, height: 800 });
    await go('#/places');
    await page.waitForTimeout(200);
    const tabbar = await page.locator('.tabbar').boundingBox();
    assert.ok(tabbar.width < 260 && tabbar.height > 600, 'màn hình rộng: điều hướng nằm ở cột bên trái');
    await shot('15-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await go('#/settings');
    await page.click('[data-act=theme][data-v=auto]');
  });

  await step('Chạy khi không có mạng (service worker)', async () => {
    await page.goto(`${base}/index.html?sw=1#/home`);
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 20000 });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
    // Có bản mới khi app đang mở: đang gõ dở thì chờ, xong thì tự tải lại.
    await go('#/settings');
    await page.evaluate(() => { window.__old = true; });
    await page.fill('[name=password]', 'dang go');
    swTail = '\n// ban moi';
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expectToast(/Đã có bản cập nhật/);
    assert.equal(await page.evaluate(() => window.__old), true);
    await page.fill('[name=password]', '');
    await page.evaluate(() => { document.querySelectorAll('form').forEach((f) => { f.dataset.dirty = ''; }); document.activeElement.blur(); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForFunction(() => !window.__old && !!document.querySelector('#topbar h1'));
    await go('#/home');
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('.quick', { timeout: 15000 });
    await go('#/places');
    assert.ok((await page.locator('#pl-result a.row').count()) >= 3);
    await go('#/goshuin');
    await page.waitForFunction(() => [...document.querySelectorAll('.photo-grid img')].some((i) => i.naturalWidth > 0));
    await ctx.setOffline(false);
  });

  // Không tính: lỗi mạng do cố ý tắt mạng, lỗi của tệp ZIP hỏng và token sai mà bài kiểm thử cố ý đưa vào.
  const real = problems.filter((p) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Đây không phải tệp ZIP hợp lệ|Turso từ chối token/.test(p));
  assert.deepEqual(real, [], 'không được có lỗi JavaScript hay hộp thoại ngoài ý muốn');
  console.log(`\nXong: ${steps.length} bước đều đạt. Số lần gọi AI (giả lập): ${aiCalls.length}.`);
} catch (err) {
  console.error(`\n✖ Thất bại sau bước "${steps.at(-1) || '(chưa bước nào)'}":\n`, err);
  if (problems.length) console.error('Lỗi ghi nhận trong trang:', problems);
  await page.screenshot({ path: join(SHOTS || '/tmp', 'e2e-failure.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
