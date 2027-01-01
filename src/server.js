// Phần máy chủ của app trên Vercel giữ mọi key. Ở đây: trạng thái đăng nhập, dịch vụ nào đã có key,
// và việc dọn các key mà bản cũ từng lưu trên máy.

import * as store from './store.js';
import { onLoginNeeded } from './lib/api.js';

/** Dịch vụ → biến môi trường cần đặt trên Vercel. */
export const ENV = {
  ai: ['DEEPINFRA_API_KEY'],
  tavily: ['TAVILY_API_KEY'],
  gemini: ['GEMINI_API_KEY'],
  navitime: ['NAVITIME_RAPIDAPI_KEY'],
  turso: ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN'],
};

/** {online: máy chủ có trả lời, login, password: 'ok'|'missing'|'short', has: {ai, …}}; nhớ lần gần nhất để dùng khi mất mạng. */
export const server = () => store.getMeta('server', null) || { login: false, has: {} };
export const has = (service) => !!(server().login && server().has?.[service]);

/** Vì sao chưa dùng được một dịch vụ. */
export const whyNot = (service) => (server().login ? `Vercel chưa có biến ${ENV[service].join(' và ')}.` : needSetup() ? 'Vercel chưa có APP_PASSWORD hợp lệ.' : 'Bạn chưa đăng nhập trên máy này. Chỉ cần nhập mật khẩu của app một lần, không phải nhập key.');
/** Máy chủ đã trả lời là chưa đặt mật khẩu, nên còn phải làm việc trên Vercel. */
export const needSetup = () => ['missing', 'short'].includes(server().password);

async function keep(next, opts) {
  // Người dùng tự bấm kiểm tra thì luôn vẽ lại: lần cập nhật ngầm trước đó có thể đã lưu mà chưa vẽ.
  if (opts?.quiet === false || JSON.stringify(next) !== JSON.stringify(server())) await store.setMeta('server', next, opts);
  await dropMovedKeys();
}

async function ask(init) {
  const res = await fetch('api/session', { cache: 'no-store', ...init }).catch(() => { throw new Error('Không kết nối được. Kiểm tra mạng rồi thử lại.'); });
  const data = await res.json().catch(() => null);
  if (!data || (!('login' in data) && !data.error)) throw new Error('Trang này không có phần máy chủ. Hãy mở bản chạy trên Vercel.');
  return data;
}

/** Hỏi lại trạng thái. Mất mạng thì giữ trạng thái cũ. */
export async function refreshServer({ quiet = true } = {}) {
  try {
    await keep({ ...(await ask()), online: true }, { quiet });
  } catch (err) {
    console.warn('Trạng thái máy chủ:', err);
  }
}

export async function login(password) {
  const data = await ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  if (data.error) {
    throw new Error({
      missing: 'Vercel chưa có biến APP_PASSWORD. Thêm biến đó rồi Redeploy.',
      short: 'APP_PASSWORD trên Vercel quá ngắn, cần ít nhất 12 ký tự.',
    }[data.error.code] || 'Mật khẩu không đúng.');
  }
  await keep({ ...data, online: true });
}

export async function logout() {
  await ask({ method: 'DELETE' });
  await store.setMeta('server', { ...server(), login: false, has: {} });
}

onLoginNeeded(() => { if (server().login) store.setMeta('server', { ...server(), login: false, has: {} }, { quiet: true }); });

// ---------- Key cũ còn lưu trên máy ----------

const OLD = [['DEEPINFRA_API_KEY', 'ai', 'apiKey', 'ai'], ['TAVILY_API_KEY', 'ai', 'tavilyKey', 'tavily'], ['GEMINI_API_KEY', 'ai', 'searchKey', 'gemini'],
  ['NAVITIME_RAPIDAPI_KEY', 'ai', 'navitimeKey', 'navitime'], ['TURSO_DATABASE_URL', 'turso', 'url', 'turso'], ['TURSO_AUTH_TOKEN', 'turso', 'token', 'turso']];

/** [{name, value}] các key bản cũ đã lưu, theo tên biến môi trường mới. */
export const oldKeys = () => OLD.map(([name, meta, field, service]) => ({ name, meta, field, service, value: String(store.getMeta(meta, null)?.[field] || '') })).filter((k) => k.value);

export async function dropOldKeys(list = oldKeys()) {
  for (const meta of new Set(list.map((k) => k.meta))) {
    const rest = { ...store.getMeta(meta, {}) };
    for (const k of list) if (k.meta === meta) delete rest[k.field];
    if (meta === 'ai') for (const f of ['baseUrl', 'searchModel']) delete rest[f];
    await store.setMeta(meta, rest);
  }
}

/** Vercel đã có key nào thì xoá key đó khỏi máy. */
const dropMovedKeys = () => dropOldKeys(oldKeys().filter((k) => has(k.service)));
