// Các hàm giữ key trên Vercel: không đăng nhập thì không dùng được, và key không bao giờ lộ ra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as session from '../api/session.js';
import * as ai from '../api/ai.js';
import * as tavily from '../api/tavily.js';
import * as gemini from '../api/gemini.js';
import * as navitime from '../api/navitime.js';
import * as turso from '../api/turso.js';
import { sessionCookie } from '../api/_lib/guard.js';
import { asPage, withEnv, login, PASSWORD } from './api-helpers.mjs';

const KEYS = { DEEPINFRA_API_KEY: 'SECRET-di', TAVILY_API_KEY: 'SECRET-tv', GEMINI_API_KEY: 'SECRET-gm', NAVITIME_RAPIDAPI_KEY: 'SECRET-nv', TURSO_DATABASE_URL: 'libsql://a-b.turso.io', TURSO_AUTH_TOKEN: 'SECRET-tu' };
const NONE = Object.fromEntries(Object.keys(KEYS).map((k) => [k, null]));
const CALLS = [
  [ai.POST, 'api/ai?op=chat', 'POST', 'https://api.deepinfra.com/v1/openai/chat/completions', ['Authorization', 'Bearer SECRET-di']],
  [ai.GET, 'api/ai?op=models', 'GET', 'https://api.deepinfra.com/v1/openai/models', ['Authorization', 'Bearer SECRET-di']],
  [tavily.POST, 'api/tavily', 'POST', 'https://api.tavily.com/search', ['Authorization', 'Bearer SECRET-tv']],
  [gemini.POST, 'api/gemini?model=gemini-3-flash', 'POST', 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash:generateContent', ['x-goog-api-key', 'SECRET-gm']],
  [navitime.GET, 'api/navitime?start=1&goal=2', 'GET', 'https://navitime-route-totalnavi.p.rapidapi.com/route_transit?start=1&goal=2', ['X-RapidAPI-Key', 'SECRET-nv']],
  [turso.POST, 'api/turso', 'POST', 'https://a-b.turso.io/v2/pipeline', ['Authorization', 'Bearer SECRET-tu']],
];
const body = (method) => (method === 'POST' ? { body: '{"a":1}' } : {});
const never = async () => { throw new Error('không được gọi ra ngoài'); };

test('chưa đăng nhập, cookie giả, sai nguồn, thiếu biến: từ chối mà không gọi ra ngoài', () => withEnv(KEYS, never, async () => {
  const cookie = await login();
  const [name, value] = cookie.split('=');
  const [exp, mac] = value.split('.');
  const bad = ['', `${name}=`, `${name}=${exp}.${'0'.repeat(64)}`, `${name}=${Number(exp) + 1}.${mac}`, `${name}=x.${mac}`, sessionCookie(Date.now() - 181 * 86400000).split(';')[0]];
  for (const [fn, path, method] of CALLS) {
    for (const c of bad) assert.equal((await fn(asPage(path, { method, ...body(method), cookie: c }))).status, 440, `${path} ${c}`);
    if (method === 'POST') for (const origin of ['https://evil.example', '', 'null']) assert.equal((await fn(asPage(path, { method, ...body(method), cookie, headers: { origin } }))).status, 403);
    await withEnv(NONE, never, async () => assert.equal((await fn(asPage(path, { method, ...body(method), cookie }))).status, 501));
  }
  // Đổi mật khẩu thì phiên cũ hết hiệu lực; không có hoặc mật khẩu quá ngắn thì không ai vào được.
  for (const APP_PASSWORD of ['mot-mat-khau-khac-456', 'ngan', null]) await withEnv({ APP_PASSWORD }, never, async () => assert.equal((await ai.GET(asPage('api/ai?op=models', { method: 'GET', cookie }))).status, 440));
}));

test('đã đăng nhập: chuyển tiếp đúng nơi, đúng key, và phản hồi không chứa key', async () => {
  const sent = [];
  await withEnv(KEYS, async (url, init) => { sent.push([String(url), init]); return new Response('{"ok":1}', { status: 207, headers: { 'content-type': 'application/json', 'set-cookie': 'x=1' } }); }, async () => {
    const cookie = await login();
    for (const [fn, path, method, target, [header, value]] of CALLS) {
      const res = await fn(asPage(path, { method, ...body(method), cookie }));
      assert.deepEqual([res.status, await res.text(), res.headers.get('set-cookie')], [207, '{"ok":1}', null]);
      const [url, init] = sent.at(-1);
      assert.equal(url, target);
      assert.equal(init.headers[header], value);
      assert.doesNotMatch(JSON.stringify(init.headers), /tabicho/, 'không gửi cookie ra ngoài');
    }
    assert.equal((await gemini.POST(asPage('api/gemini?model=../../x', { body: '{}', cookie }))).status, 400);
    assert.equal((await ai.POST(asPage('api/ai?op=constructor', { body: '{}', cookie }))).status, 400);
  });
});

test('key dán kèm dấu ngoặc hoặc chữ Bearer vẫn dùng được', async () => {
  const seen = [];
  for (const TAVILY_API_KEY of ['"SECRET-tv"', ' Bearer SECRET-tv\n', "'Bearer SECRET-tv'"]) {
    await withEnv({ TAVILY_API_KEY }, async (_, init) => { seen.push(init.headers.Authorization); return new Response('{}'); }, async () => tavily.POST(asPage('api/tavily', { body: '{}', cookie: await login() })));
  }
  assert.deepEqual(seen, Array(3).fill('Bearer SECRET-tv'));
});

test('DeepInfra từ chối key: gợi ý chỗ dán nhầm mà không lộ key', async () => {
  for (const [key, hint] of [['tvly-SECRET', /dài 11 ký tự, trông giống key Tavily/], ['SECRET SECRET', /dài 13 ký tự, có khoảng trắng/]]) {
    await withEnv({ DEEPINFRA_API_KEY: key }, async () => new Response('{}', { status: 401 }), async () => {
      const res = await ai.POST(asPage('api/ai?op=chat', { body: '{}', cookie: await login() }));
      const text = await res.text();
      assert.equal(res.status, 401);
      assert.match(text, hint);
      assert.doesNotMatch(text, /SECRET/);
    });
  }
});

test('giọng nói: đường dẫn có /openai trả 404 thì thử đường dẫn còn lại', async () => {
  const urls = [];
  await withEnv(KEYS, async (url, init) => { urls.push([url, init.headers['Content-Type']]); return new Response('{}', { status: urls.length === 1 ? 404 : 200 }); }, async () => {
    const res = await ai.POST(asPage('api/ai?op=speech', { body: 'x', cookie: await login(), headers: { 'content-type': 'multipart/form-data; boundary=b' } }));
    assert.equal(res.status, 200);
  });
  assert.deepEqual(urls, ['openai/', ''].map((p) => [`https://api.deepinfra.com/v1/${p}audio/transcriptions`, 'multipart/form-data; boundary=b']));
});

test('đăng nhập: cookie an toàn, sai mật khẩu bị chậm lại, trạng thái chỉ cho biết có hay chưa', () => withEnv({ ...KEYS, GEMINI_API_KEY: null }, never, async () => {
  const post = (password, headers) => session.POST(asPage('api/session', { body: JSON.stringify({ password }), headers }));
  const ok = await post(` ${PASSWORD} `);
  assert.match(ok.headers.get('set-cookie'), /^__Host-tabicho=\d+\.[0-9a-f]{64}; Path=\/; Max-Age=15552000; HttpOnly; Secure; SameSite=Strict$/);
  const has = { ai: true, tavily: true, gemini: false, navitime: true, turso: true };
  assert.deepEqual(await ok.json(), { login: true, password: 'ok', has });
  const t = Date.now();
  const wrong = await post('sai');
  assert.ok(Date.now() - t >= 900);
  assert.deepEqual([wrong.status, wrong.headers.get('set-cookie'), (await wrong.json()).error.code], [401, null, 'wrong']);
  assert.equal((await post(PASSWORD, { origin: 'https://evil.example' })).status, 403);

  const get = async (cookie) => (await session.GET(asPage('api/session', { method: 'GET', cookie }))).text();
  assert.deepEqual(JSON.parse(await get('')), { login: false, password: 'ok', has: {} });
  const seen = await get(await login());
  assert.deepEqual(JSON.parse(seen).has, has);
  assert.doesNotMatch(seen, /SECRET|turso\.io|mat-khau/);
  assert.match((await session.DELETE(asPage('api/session', { method: 'DELETE' }))).headers.get('set-cookie'), /Max-Age=0/);
  for (const [APP_PASSWORD, code] of [[null, 'missing'], ['ngan', 'short']]) {
    await withEnv({ APP_PASSWORD }, never, async () => {
      assert.equal(JSON.parse(await get('')).password, code);
      const res = await post(APP_PASSWORD || '');
      assert.deepEqual([res.status, (await res.json()).error.code], [401, code]);
    });
  }
}));
