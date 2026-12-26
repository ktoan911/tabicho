#!/usr/bin/env node
// Kiểm thử đầu-cuối: chạy app thật trong Chrome (qua Playwright) và đi hết các luồng chính.
// Mọi dịch vụ ngoài (nền bản đồ, Nominatim, DeepInfra) đều được giả lập nên không cần mạng.
//
// Chạy:  node tests/e2e/run.mjs            (cần `npm i -D playwright`, hoặc đặt PLAYWRIGHT_DIR)
// Biến môi trường: CHROME_PATH (đường dẫn Chrome), SHOTS (thư mục lưu ảnh chụp màn hình)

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

function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root)) throw new Error('forbidden');
      const body = await readFile(file);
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
  await fn();
  steps.push(name);
  console.log(`✔ ${name} (${Date.now() - t} ms)`);
};

const { chromium } = await loadPlaywright();
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
const chromePath = process.env.CHROME_PATH || (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, locale: 'vi-VN', timezoneId: 'Asia/Tokyo',
  permissions: ['geolocation', 'clipboard-read', 'clipboard-write'], geolocation: { latitude: 34.99490, longitude: 135.78510 }, acceptDownloads: true,
});
const page = await ctx.newPage();

const problems = [];
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) problems.push(`console: ${m.text()}`); });
page.on('dialog', async (d) => { problems.push(`hộp thoại không mong đợi: ${d.message()}`); await d.dismiss(); });

// ---- Giả lập dịch vụ ngoài ----
const aiCalls = [];
let aiMode = 'ok';
await ctx.route(/tile\.openstreetmap\.org|cyberjapandata\.gsi\.go\.jp/, (r) => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG_1X1 }));
await ctx.route('https://nominatim.openstreetmap.org/**', (r) => {
  const url = new URL(r.request().url());
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (url.pathname.endsWith('/reverse')) return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(NOMINATIM.kiyomizu) });
  const q = url.searchParams.get('q') || '';
  const hit = q.includes('八坂') ? [NOMINATIM.yasaka] : q.includes('金閣') ? [NOMINATIM.kinkaku] : q.includes('根津') ? [NOMINATIM.nezu] : q.includes('không có') ? [] : [NOMINATIM.kiyomizu, NOMINATIM.yasaka];
  return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(hit) });
});
await ctx.route('https://api.deepinfra.com/**', async (r) => {
  const req = r.request();
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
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
  if (/goshuin \(御朱印/.test(sys)) content = JSON.stringify({ place_name: '清水寺', place_reading: 'Kiyomizu-dera', place_type: 'temple', date_text: '令和七年十一月三日', center_text: '大悲閣', other_text: ['奉拝'], explain_vi: 'Đại Bi Các, điện thờ Quan Âm.', confidence: 0.82 });
  else if (/omikuji/.test(sys)) content = '```json\n' + JSON.stringify({ result: 'suekichi', result_text: '末吉', summary_vi: 'Vận đang lên chậm, cần kiên nhẫn.', sections: [{ label_ja: '願望', label_vi: 'Ước nguyện', text_vi: 'Sẽ thành nếu không vội.' }], advice_vi: 'Bền bỉ.' }) + '\n```';
  else if (/fill in a record about a place/.test(sys)) content = JSON.stringify({ known: true, name_ja: '金閣寺', reading: 'Kinkaku-ji', category: 'temple', prefecture_code: 26, city: '京都市北区', description_vi: 'Chùa Vàng bên hồ Kyōko-chi.', sect: '臨済宗相国寺派', deity: '聖観世音菩薩', benefits: null, tags: ['di sản thế giới'], confidence: 0.95 });
  else if (/suggest real places/.test(sys)) content = JSON.stringify({ ideas: [{ name_ja: '東大寺', reading: 'Tōdai-ji', category: 'temple', prefecture_code: 29, city: '奈良市', why_vi: 'Đại Phật và hươu Nara.', stay_min: 90 }, { name_ja: '春日大社', reading: 'Kasuga Taisha', category: 'shrine', prefecture_code: 29, city: '奈良市', why_vi: 'Đèn lồng đá.', stay_min: 60 }] });
  else if (/which place in Japan a travel photo/.test(sys)) content = JSON.stringify({ candidates: [{ name_ja: '清水寺', reading: 'Kiyomizu-dera', category: 'temple', why_vi: 'Sân gỗ đặc trưng.', confidence: 0.7 }] });
  else if (/receipt or ticket/.test(sys)) content = JSON.stringify({ amount_yen: 1280, date_text: '2026年4月2日', type: 'food', shop: '松屋', note_vi: 'cơm bò' });
  else if (/nhật ký du lịch/.test(sys)) content = 'Buổi sáng ở 清水寺 trời trong, chúng tôi đi rất sớm.';
  else if (/tổng kết một năm/.test(sys)) content = '<think>đếm số</think>Một năm nhiều dấu chân của bạn.';
  else if (/trợ lý trong một app sổ tay/.test(sys)) content = 'Theo sổ của bạn, bạn đã đến 清水寺.';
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
    await s.locator('[name=g_close]').fill('09:20');
    await s.locator('[name=visitDate]').fill('2026-04-04');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForSelector('.sign-name');
    assert.equal(await text('.sign-name'), '八坂神社');
    assert.match(await text('.sign-adj'), /清水寺/); // "ga liền kề" theo thứ tự lần đầu đến
  });

  await step('Bản đồ ghim và bộ lọc', async () => {
    await go('#/places');
    await page.click('[data-act=mode][data-v=map]');
    await page.waitForSelector('#pl-map .leaflet-container, #pl-map.leaflet-container');
    await page.waitForFunction(() => document.querySelectorAll('#pl-map .pin').length === 2);
    await page.selectOption('[data-change=category]', 'shrine');
    await page.waitForFunction(() => document.querySelectorAll('#pl-map .pin').length === 1);
    await page.selectOption('[data-change=category]', '');
    await page.selectOption('[data-change=route]', 'saigoku33');
    await page.waitForFunction(() => document.querySelectorAll('#pl-map .pin').length === 2 + 33);
    await shot('03-map');
    await page.selectOption('[data-change=route]', '');
    await page.click('[data-act=mode][data-v=list]');
  });

  await step('Sổ goshuincho: thêm sổ, thêm goshuin đúng trang, phát hiện trùng trang', async () => {
    await go('#/temple/books');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=name]').fill('Sổ gấm đỏ');
    await s.locator('[name=totalPages]').fill('4');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/temple\/books\/.+/.test(location.hash));
    assert.equal(await page.locator('.book-pages .pg').count(), 4);

    await page.click('.book-pages .pg[data-page="2"]');
    s = sheet();
    assert.equal(await s.locator('[name=page]').inputValue(), '2');
    await s.locator('input[type=file]').setInputFiles(await makeJpeg(page, { exif: true, label: 'GOSHUIN' }));
    await expectToast(/Đã lấy ngày chụp/);
    await s.locator('[data-place-choose]').click();
    await choosePlace('kiyomizu');
    assert.equal(await s.locator('[name=fee]').inputValue(), '500', 'phí lấy từ thông tin goshuin của địa điểm');
    await s.locator('[name=written]').selectOption('direct');
    await s.locator('[name=limitedType]').selectOption('season');
    await s.locator('[name=title]').fill('大悲閣');
    await shot('04-item-form');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await page.locator('.book-pages .pg.used').count(), 1);
    assert.match(await text('main'), /1\/4 trang/);
    // lượt ghé ngày 03/11/2025 đã có nên không tạo thêm
    assert.equal(await count('visits'), 3);

    // trùng trang → hỏi lại → huỷ
    await page.click('.fab');
    s = sheet();
    await s.locator('[name=page]').fill('2');
    await s.locator('[name=date]').fill('2026-04-04');
    await s.locator('[data-place-choose]').click();
    await choosePlace('八坂');
    await s.locator('button[type=submit]').click();
    assert.match(await sheet().locator('.confirm-text').innerText(), /Trang 2 của sổ này đã có goshuin của 清水寺/);
    await sheet().locator('[data-act=no]').click();
    // đổi sang trang 3, chiếm hai trang → vừa khít sổ 4 trang
    await s.locator('[name=page]').fill('3');
    await s.locator('[name=spread]').check();
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('main'), /3\/4 trang/);
    assert.equal(await page.locator('.book-pages .pg.used').count(), 3);
    assert.equal(await count('visits'), 3, 'ngày 04/04/2026 đã có lượt ghé 八坂神社');

    // vượt quá số trang của sổ
    await page.click('.book-pages .pg[data-page="1"]');
    s = sheet();
    await s.locator('[name=page]').fill('4');
    await s.locator('[name=spread]').check();
    await s.locator('button[type=submit]').click();
    assert.match(await s.locator('.form-error').innerText(), /chỉ có 4 trang/);
    await s.locator('.sheet-head [data-act=close-sheet]').click();
    await sheet().locator('[data-act=yes]').click();
    await noSheet();
    await shot('05-book');
  });

  await step('Lưới goshuin, bộ lọc, xem chi tiết', async () => {
    await go('#/temple/goshuin');
    assert.equal(await page.locator('.photo-grid button').count(), 2);
    assert.match(await text('.count-line'), /2 goshuin, tổng phí ¥500/);
    await page.click('[data-act=limited]');
    assert.equal(await page.locator('.photo-grid button').count(), 1);
    await page.click('[data-act=limited]');
    await page.selectOption('[data-key=faith]', 'shrine');
    assert.equal(await page.locator('.photo-grid button').count(), 1);
    await page.selectOption('[data-key=faith]', '');
    await page.locator('.photo-grid button').first().click();
    assert.match(await sheet().innerText(), /Sổ gấm đỏ, trang 3–4/);
    await sheet().locator('.sheet-head [data-act=close-sheet]').click();
    await noSheet();
  });

  await step('Hành hương: ghi nhận một điểm, xem bản đồ, bỏ ghi nhận', async () => {
    await go('#/temple/routes/chichibu34');
    assert.equal(await page.locator('.strip-item').count(), 34);
    await page.click('.strip-item[data-no="1"]');
    let s = sheet();
    await s.locator('[name=date]').fill('2026-05-03');
    await s.locator('[name=bookId]').selectOption('');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await expectToast(/Đã ghi nhận #1 四萬部寺 \(1\/34\)/);
    assert.match(await text('main'), /1\/34 \(3%\)/);
    assert.equal(await count('places'), 3);
    assert.equal(await count('visits'), 4);
    assert.equal(await count('items'), 3);
    await page.click('[data-act=mode][data-v=map]');
    await page.waitForFunction(() => document.querySelectorAll('#rt-map .pin').length === 34);
    assert.equal(await page.locator('#rt-map .pin .badge.done').count(), 1);
    await page.click('[data-act=filter][data-v=todo]');
    await page.waitForFunction(() => document.querySelectorAll('#rt-map .pin').length === 33);
    await page.click('[data-act=mode][data-v=list]');
    await page.click('[data-act=filter][data-v=done]');
    assert.equal(await page.locator('.strip-item').count(), 1);
    await page.click('.strip-item[data-no="1"]');
    s = sheet();
    assert.match(await s.innerText(), /Đã ghi nhận ngày 03\/05\/2026, có goshuin/);
    await s.locator('[data-act=undo]').click();
    await noSheet();
    await page.click('[data-act=filter][data-v=all]');
    assert.match(await text('main'), /0\/34 \(0%\)/);
    assert.equal(await count('places'), 3, 'bỏ ghi nhận không xoá địa điểm');
    // ghi nhận lại: dùng lại địa điểm đã có, không tạo trùng
    await page.click('.strip-item[data-no="1"]');
    s = sheet();
    assert.match(await s.innerText(), /Sẽ ghi lượt ghé cho “四萬部寺” đã có trong sổ/);
    await s.locator('[name=date]').fill('2026-05-03');
    await s.locator('[name=goshuin]').uncheck();
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await count('places'), 3);
    assert.equal(await count('visits'), 4);
    assert.equal(await count('items'), 3);
  });

  await step('Điểm chưa có toạ độ: tự định vị rồi hiện trên bản đồ', async () => {
    await go('#/temple/routes/tokyo10');
    assert.match(await text('.strip-item[data-no="1"]'), /chưa có vị trí/);
    await page.click('.strip-item[data-no="1"]');
    await sheet().locator('[data-act=locate]').click();
    await pickLocationBySearch('根津神社');
    await expectToast(/Đã lưu vị trí của điểm này/);
    await sheet().locator('.sheet-head [data-act=close-sheet]').click();
    await noSheet();
    assert.doesNotMatch(await text('.strip-item[data-no="1"]'), /chưa có vị trí/);
    await page.click('[data-act=mode][data-v=map]');
    await page.waitForFunction(() => document.querySelectorAll('#rt-map .pin').length === 1);
    assert.match(await text('.notice'), /9 điểm của tuyến này chưa có vị trí/);
    await page.click('[data-act=mode][data-v=list]');
  });

  await step('Tuyến tự tạo: tạo, sửa mà không lệch tiến độ', async () => {
    await go('#/temple/routes');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=name]').fill('Ba đền quanh nhà');
    await s.locator('[name=stations]').fill('Đền A | Den A\nĐền B\nĐền C |  | gần ga');
    await s.locator('button[type=submit]').click();
    await noSheet();
    await page.waitForFunction(() => /^#\/temple\/routes\/.+/.test(location.hash));
    assert.equal(await page.locator('.strip-item').count(), 3);
    await page.locator('.strip-item', { hasText: 'Đền B' }).click();
    await sheet().locator('[name=goshuin]').uncheck();
    await sheet().locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('main'), /1\/3/);
    // chèn một điểm lên đầu: Đền B vẫn phải là điểm đã đi
    await page.click('#topbar [data-act=edit]');
    s = sheet();
    assert.equal(await s.locator('[name=stations]').inputValue(), 'Đền A | Den A\nĐền B\nĐền C |  | gần ga');
    await s.locator('[name=stations]').fill('Đền Mới\nĐền A | Den A\nĐền B\nĐền C |  | gần ga');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await page.locator('.strip-item').count(), 4);
    assert.match(await text('main'), /1\/4/);
    assert.equal(await page.locator('.strip-item:not(.pending)').count(), 1);
    assert.match(await text('.strip-item:not(.pending)'), /Đền B/);
  });

  await step('Xếp lộ trình: cảnh báo trễ giờ goshuin và sắp lại thứ tự', async () => {
    await go('#/planner');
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
    await shot('07-planner');
  });

  await step('Gợi ý gần đây quanh một địa điểm', async () => {
    await go('#/nearby');
    await page.click('[data-act=place]');
    await choosePlace('kiyomizu');
    await noSheet();
    await page.waitForSelector('[data-act=plan]');
    const txt = await text('main');
    assert.match(txt, /Quanh 清水寺, bán kính 5 km/);
    assert.match(txt, /六波羅蜜寺/); // Saigoku #17 cách 清水寺 khoảng 1 km
    assert.match(txt, /Saigoku 33/);
    await page.locator('[data-act=plan]').first().click();
    await expectToast(/Đã thêm 1 điểm vào lộ trình/);
    await page.click('[data-act=here]');
    await page.waitForFunction(() => /Quanh vị trí hiện tại/.test(document.querySelector('main').textContent));
  });

  await step('"Tôi đang ở đây": ghi lượt ghé bằng GPS, hoàn tác được', async () => {
    await go('#/home');
    const before = await count('visits');
    await page.click('[data-act=here]');
    const s = sheet();
    assert.match(await s.innerText(), /清水寺/);
    assert.match(await s.innerText(), /Trạm hành hương ở gần đây/);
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

  await step('Omikuji, omamori, lịch nhắc và xuất .ics', async () => {
    await go('#/temple/fortunes');
    await page.click('.fab');
    let s = sheet();
    await s.locator('[name=result]').selectOption('daikichi');
    await s.locator('[data-place-choose]').click();
    await choosePlace('八坂');
    await s.locator('[name=notes]').fill('Quẻ tốt đầu năm');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('.list'), /大吉/);

    await go('#/temple/charms');
    await page.click('.fab');
    s = sheet();
    await s.locator('[name=name]').fill('交通安全御守');
    await s.locator('[name=date]').fill('2025-12-20');
    await s.locator('[name=date]').dispatchEvent('change');
    assert.equal(await s.locator('[name=returnBy]').inputValue(), '2026-12-20', 'hạn trả mặc định là một năm sau');
    await s.locator('[name=price]').fill('1000');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('.list'), /Nên trả trước 20\/12\/2026/);

    await go('#/temple/reminders');
    assert.match(await text('.list'), /Mang trả omamori: 交通安全御守/);
    await page.click('.fab');
    s = sheet();
    await s.locator('[name=title]').fill('Goshuin lá đỏ; bản giới hạn');
    await s.locator('[name=startDate]').fill('2025-11-15');
    await s.locator('[name=endDate]').fill('2025-11-30');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.match(await text('.list'), /Goshuin lá đỏ; bản giới hạn/);
    const dl = page.waitForEvent('download');
    await page.click('[data-act=ics]');
    const ics = await readFile(await (await dl).path(), 'utf8');
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /SUMMARY:Goshuin lá đỏ\\; bản giới hạn/);
    assert.match(ics, /RRULE:FREQ=YEARLY/);
    assert.match(ics, /SUMMARY:Mang trả omamori: 交通安全御守/);
    await go('#/home');
    assert.match(await text('main'), /Sắp tới/);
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

  await step('Thống kê, bản đồ 47 tỉnh, huy hiệu, tổng kết năm', async () => {
    await go('#/stats');
    assert.match(await text('.stat-grid'), /4\s*địa điểm đã đến/);
    await page.locator('.col').last().click();
    assert.match(await text('.chart-tip'), /Năm 2026: \d+/);
    await page.selectOption('[data-change=year]', '2025');
    assert.match(await text('.stat-grid'), /1\s*địa điểm đã đến/);
    await page.selectOption('[data-change=year]', '');
    await shot('09-stats');

    await go('#/prefectures');
    assert.match(await text('main'), /đặt chân tới 2 trong 47 tỉnh/);
    assert.equal(await page.locator('.tilemap .tile').count(), 47);
    assert.equal(await page.locator('.tilemap .tile.lv0').count(), 45);
    await page.click('.tilemap .tile[data-code="26"]');
    assert.match(await sheet().innerText(), /Đã đến 2 địa điểm/);
    await sheet().locator('.sheet-head [data-act=close-sheet]').click();
    await noSheet();
    await page.click('.tilemap .tile[data-code="1"]');
    await sheet().locator('[data-act=mark]').click();
    await noSheet();
    assert.match(await text('main'), /đặt chân tới 3 trong 47 tỉnh/);
    await shot('10-prefectures');

    await go('#/badges');
    assert.match(await text('main'), /Đã đạt \d+ trong \d+ huy hiệu/);
    assert.ok((await page.locator('.medal:not(.locked)').count()) >= 3);
    await go('#/review/2026');
    assert.match(await text('main'), /Năm 2026, bạn có \d+ ngày rong ruổi/);
    await go('#/review/2025');
    assert.match(await text('.sign-name'), /2025/);
  });

  await step('AI: cài đặt, kiểm tra kết nối, danh sách model', async () => {
    await go('#/ai');
    assert.match(await text('main'), /Trợ lý AI chưa được bật/);
    await go('#/settings');
    await page.fill('[name=apiKey]', 'sk-test-123');
    await page.click('[data-act=ai-test]');
    await expectToast(/Kết nối tốt/);
    assert.equal(aiCalls.at(-1).auth, 'Bearer sk-test-123');
    assert.equal(aiCalls.at(-1).body.model, 'deepseek-ai/DeepSeek-V4-Flash-0731');
    await page.click('[data-act=ai-models]');
    await page.waitForSelector('#pick-vision');
    assert.equal(await page.locator('#pick-vision option').count(), 2); // "Giữ nguyên" + 1 model vision
    await page.selectOption('#pick-vision', 'Qwen/Qwen3-VL-235B-A22B-Instruct');
    await expectToast(/Đã điền model/);
    await page.click('form[data-submit=ai-save] button[type=submit]');
    await expectToast(/Đã lưu cài đặt AI/);
    assert.match(await text('main'), /đã bật/);
  });

  await step('AI: tự điền địa điểm, đọc goshuin, giải omikuji, trợ lý, tổng kết, lỗi 401', async () => {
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

    await go('#/temple/goshuin');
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
    await s.locator('[name=bookId]').selectOption('');
    await s.locator('button[type=submit]').click();
    await noSheet();
    assert.equal(await page.locator('.photo-grid button').count(), 4);

    await go('#/temple/fortunes');
    await page.click('.fab');
    s = sheet();
    await s.locator('[name=text]').fill('末吉 願望 叶う');
    await s.locator('[data-act=ai-explain]').click();
    await expectToast(/AI đã giải nghĩa/);
    assert.equal(await s.locator('[name=result]').inputValue(), 'suekichi');
    assert.match(await s.locator('[name=notes]').inputValue(), /Vận đang lên chậm[\s\S]*願望 \(Ước nguyện\): Sẽ thành nếu không vội\./);
    await s.locator('button[type=submit]').click();
    await noSheet();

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

    await go('#/review/2026');
    await page.click('[data-act=ai]');
    await page.waitForSelector('.ai-box');
    assert.equal(await text('.ai-box'), 'Một năm nhiều dấu chân của bạn.');

    aiMode = '401';
    await go('#/ai');
    await page.fill('textarea[name=q]', 'thử lỗi');
    await page.press('textarea[name=q]', 'Enter');
    await page.waitForSelector('.msg.error');
    assert.match(await text('.msg.error'), /API key không hợp lệ/);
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

  let backupPath = '';
  const before = {};
  await step('Sao lưu: tệp zip đầy đủ, không chứa API key', async () => {
    for (const s of ['places', 'visits', 'items', 'books', 'fortunes', 'charms', 'reminders', 'trips', 'expenses', 'plans', 'routes', 'progress', 'photos']) before[s] = await count(s);
    await go('#/data');
    const dl = page.waitForEvent('download');
    await page.click('[data-act=backup]');
    const file = await dl;
    assert.match(file.suggestedFilename(), /^tabicho-sao-luu-\d{8}\.zip$/);
    backupPath = await file.path();
    await expectToast(/Đã tạo bản sao lưu/);
    const zip = await readZip(await readFile(backupPath));
    const raw = await zip.get('data.json').text();
    assert.doesNotMatch(raw, /sk-test-123/);
    const data = JSON.parse(raw);
    assert.equal(data.app, 'tabicho');
    assert.equal(data.stores.places.length, before.places);
    assert.equal(data.stores.visits.length, before.visits);
    assert.equal(data.photos.length, before.photos);
    assert.ok(!('ai' in data.meta));
    assert.deepEqual(data.meta.prefMarks, [1]);
    for (const p of data.photos) {
      assert.ok(zip.has(`photos/${p.id}.jpg`) && zip.has(`photos/${p.id}.thumb.jpg`));
      const bytes = await zip.get(`photos/${p.id}.jpg`).bytes();
      assert.deepEqual([...bytes.subarray(0, 3)], [0xff, 0xd8, 0xff]);
    }
    assert.match(await text('main'), /Lần sao lưu gần nhất: hôm nay/);
  });

  await step('Xuất CSV', async () => {
    const dl = page.waitForEvent('download');
    await page.click('[data-act=csv]');
    const zip = await readZip(await readFile(await (await dl).path()));
    assert.deepEqual([...zip.keys()], ['dia-diem.csv', 'luot-ghe.csv', 'suu-tap.csv', 'chuyen-di.csv', 'chi-tieu.csv', 'hanh-huong.csv', 'omikuji-omamori.csv']);
    const csv = await zip.get('dia-diem.csv').text();
    assert.deepEqual([...(await zip.get('dia-diem.csv').bytes()).subarray(0, 3)], [0xef, 0xbb, 0xbf], 'CSV phải có BOM để Excel đọc đúng');
    assert.ok(csv.startsWith('Tên,Cách đọc,'));
    assert.match(csv, /清水寺,Kiyomizu-dera,Chùa Thanh Thuỷ,Chùa,Kyoto,京都市 東山区,34\.994856,135\.785046/);
    assert.match(await zip.get('hanh-huong.csv').text(), /Chichibu 34,1,四萬部寺,2026-05-03/);
    await expectToast(/Đã xuất 7 tệp CSV/);
  });

  await step('Sách ảnh để in', async () => {
    await go('#/print/goshuin');
    assert.equal(await page.locator('.pb-item').count(), 4);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.locator('.tabbar').isVisible(), false);
    assert.equal(await page.locator('.pb-cover h1').isVisible(), true);
    await page.emulateMedia({ media: 'screen' });
  });

  await step('Xoá toàn bộ rồi khôi phục từ bản sao lưu', async () => {
    await go('#/data');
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
    await go('#/temple/goshuin');
    await page.waitForFunction(() => [...document.querySelectorAll('.photo-grid img')].filter((i) => i.naturalWidth > 0).length >= 2);
    await go('#/settings');
    assert.equal(await page.inputValue('[name=apiKey]'), '', 'API key không nằm trong bản sao lưu nên không quay lại');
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
    await page.click('[data-act=demo-load]');
    await expectToast(/Đã nạp dữ liệu mẫu/);
    assert.equal(await count('places'), places + 11);
    await go('#/home');
    await page.waitForSelector('.tilemap');
    await shot('12-home-demo');
    await go('#/data');
    await page.click('[data-act=demo-remove]');
    await expectToast(/Đã xoá dữ liệu mẫu/);
    for (const [s, n] of Object.entries(before)) assert.equal(await count(s), n, `kho ${s} sau khi xoá dữ liệu mẫu`);
  });

  await step('Giao diện tối và bố cục màn hình rộng', async () => {
    await go('#/settings');
    await page.click('[data-act=theme][data-v=dark]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await go('#/temple');
    await shot('13-dark-temple');
    await go('#/stats');
    await shot('14-dark-stats');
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
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('.tilemap', { timeout: 15000 });
    assert.match(await text('main'), /đặt chân tới 3 trong 47 tỉnh/);
    await go('#/places');
    assert.ok((await page.locator('#pl-result a.row').count()) >= 3);
    await go('#/temple/goshuin');
    await page.waitForFunction(() => [...document.querySelectorAll('.photo-grid img')].some((i) => i.naturalWidth > 0));
    await ctx.setOffline(false);
  });

  // Không tính: lỗi mạng do cố ý tắt mạng, và lỗi của tệp ZIP hỏng mà bài kiểm thử cố ý đưa vào.
  const real = problems.filter((p) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Đây không phải tệp ZIP hợp lệ/.test(p));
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
