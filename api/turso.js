// Chuyển câu lệnh tới database Turso của người dùng khi trình duyệt không được gọi thẳng (CORS).
import { relay, refuse } from './_lib/relay.js';

export const POST = (request) => {
  const host = (request.headers.get('x-turso-host') || '').toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.turso\.io$/.test(host)) return refuse(400, 'host not allowed');
  return relay(request, `https://${host}/v2/pipeline`, { maxBytes: 4_400_000, timeoutMs: 50000 });
};
