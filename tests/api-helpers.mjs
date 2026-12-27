// Gọi các hàm trong api/ như trình duyệt gọi, với biến môi trường và dịch vụ ngoài giả.
import { POST as signIn } from '../api/session.js';

export const PASSWORD = 'mat-khau-dai-123';

export const asPage = (path, { headers = {}, cookie = '', ...init } = {}) => new Request(new URL(path, 'https://app.example/'), {
  method: 'POST', ...init, headers: { host: 'app.example', origin: 'https://app.example', ...(cookie && { cookie }), ...headers },
});

export async function withEnv(env, upstream, fn) {
  const all = { APP_PASSWORD: PASSWORD, ...env };
  const old = Object.fromEntries(Object.keys(all).map((k) => [k, process.env[k]]));
  const realFetch = globalThis.fetch;
  const put = (o) => { for (const [k, v] of Object.entries(o)) if (v == null) delete process.env[k]; else process.env[k] = v; };
  put(all);
  globalThis.fetch = upstream;
  try {
    return await fn();
  } finally {
    put(old);
    globalThis.fetch = realFetch;
  }
}

/** Đăng nhập, trả về giá trị cho header Cookie. */
export async function login(password = PASSWORD) {
  const res = await signIn(asPage('api/session', { body: JSON.stringify({ password }) }));
  return (res.headers.get('set-cookie') || '').split(';')[0];
}
