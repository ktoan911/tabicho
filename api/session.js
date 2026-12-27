// Đăng nhập bằng một mật khẩu (APP_PASSWORD), và cho biết dịch vụ nào đã có key.
import { SERVICES, configured, json, refuse, loggedIn, sameOrigin, passwordProblem, passwordMatches, sessionCookie, clearedCookie } from './_lib/guard.js';

const status = (login) => ({ login, password: passwordProblem() || 'ok', has: login ? Object.fromEntries(Object.keys(SERVICES).map((s) => [s, configured(s)])) : {} });

export const GET = (request) => json(200, status(loggedIn(request)));

export async function POST(request) {
  if (!sameOrigin(request)) return refuse(403, 'origin not allowed', 'origin');
  const body = await request.json().catch(() => null);
  if (!passwordMatches(body?.password)) {
    await new Promise((r) => { setTimeout(r, 1000); }); // làm chậm việc dò mật khẩu
    return refuse(401, 'wrong password', passwordProblem() || 'wrong');
  }
  return json(200, status(true), { 'Set-Cookie': sessionCookie() });
}

export const DELETE = (request) => (sameOrigin(request) ? json(200, status(false), { 'Set-Cookie': clearedCookie }) : refuse(403, 'origin not allowed', 'origin'));
