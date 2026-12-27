// Chuyển câu lệnh tới database trong TURSO_DATABASE_URL bằng TURSO_AUTH_TOKEN.
import { blocked, forward, refuse, secret } from './_lib/guard.js';

export async function POST(request) {
  const no = blocked(request, 'turso');
  if (no) return no;
  const host = secret('TURSO_DATABASE_URL').replace(/^[a-z]+:\/\//i, '').split(/[/?]/)[0];
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) return refuse(501, 'TURSO_DATABASE_URL is not valid', 'config');
  return forward(`https://${host}/v2/pipeline`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret('TURSO_AUTH_TOKEN')}` }, body: await request.text(),
  }, 60000);
}
