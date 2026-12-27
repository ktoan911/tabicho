// Phần chung của các hàm trên Vercel: giữ key trong biến môi trường, chỉ phục vụ người đã nhập đúng mật khẩu.
// Không ghi nhật ký nội dung và không bao giờ trả key về trình duyệt.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = '__Host-tabicho';
const DAYS = 180;
const MIN_PASSWORD = 12;
const NO_STORE = { 'Cache-Control': 'no-store' };

const env = (name) => String(process.env[name] || '').trim();

/** Dịch vụ → các biến môi trường cần có. */
export const SERVICES = {
  ai: ['DEEPINFRA_API_KEY'],
  tavily: ['TAVILY_API_KEY'],
  gemini: ['GEMINI_API_KEY'],
  navitime: ['NAVITIME_RAPIDAPI_KEY'],
  turso: ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN'],
};
export const configured = (service) => SERVICES[service].every((name) => env(name));
/** Bỏ dấu ngoặc và chữ Bearer hay bị dán kèm theo key. */
export const secret = (name) => env(name).replace(/^(['"`])(.*)\1$/, '$2').replace(/^Bearer\s+/i, '').trim();

export const json = (status, body, headers = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
export const refuse = (status, message, code) => json(status, { error: { message, code } });

const sha = (s) => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(sha(a), sha(b));
/** '' | 'missing' | 'short' */
export const passwordProblem = () => (!env('APP_PASSWORD') ? 'missing' : env('APP_PASSWORD').length < MIN_PASSWORD ? 'short' : '');
export const passwordMatches = (value) => !passwordProblem() && same(String(value || '').trim(), env('APP_PASSWORD'));

// Khoá ký lấy từ mật khẩu, nên đổi APP_PASSWORD là mọi máy đang đăng nhập đều phải nhập lại.
const sign = (exp) => createHmac('sha256', sha(`tabicho-session:${env('APP_PASSWORD')}`)).update(String(exp)).digest('hex');
export const sessionCookie = (now = Date.now()) => {
  const exp = now + DAYS * 86400000;
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
};
export const clearedCookie = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export function loggedIn(request) {
  if (passwordProblem()) return false;
  const raw = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
  const [exp, mac] = raw.split('.');
  return /^\d+$/.test(exp || '') && Number(exp) > Date.now() && same(mac || '', sign(exp));
}

/** Yêu cầu thay đổi dữ liệu phải đến từ chính trang này. */
export function sameOrigin(request) {
  try {
    return new URL(request.headers.get('origin') || '').host === request.headers.get('host');
  } catch {
    return false;
  }
}

/** Trả về phản hồi từ chối, hoặc null nếu được dùng dịch vụ. 440: cần đăng nhập; 501: chưa đặt biến môi trường. */
export function blocked(request, service) {
  if (request.method !== 'GET' && !sameOrigin(request)) return refuse(403, 'origin not allowed', 'origin');
  if (!loggedIn(request)) return refuse(440, 'login required', 'login');
  if (!configured(service)) return refuse(501, `missing ${SERVICES[service].filter((n) => !env(n)).join(', ')}`, 'config');
  return null;
}

/** Gọi dịch vụ ngoài và trả nguyên phản hồi về trình duyệt. */
export async function forward(url, init, timeoutMs) {
  try {
    const res = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    return new Response(res.body, { status: res.status, headers: { 'Content-Type': res.headers.get('content-type') || 'application/json', ...NO_STORE } });
  } catch {
    return refuse(502, 'upstream unreachable', 'upstream');
  }
}
