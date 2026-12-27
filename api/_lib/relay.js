// Phần chung của các hàm trung gian trên Vercel. Chỉ chuyển tiếp yêu cầu của chính trang này, không lưu, không ghi nhật ký.

const NO_STORE = { 'Cache-Control': 'no-store' };
export const refuse = (status, message) => Response.json({ error: message, detail: { error: message } }, { status, headers: NO_STORE });

/** @returns {Promise<Response>} */
export async function relay(request, target, { maxBytes, timeoutMs }) {
  // Trang khác không được dùng hàm này làm cổng trung gian.
  let origin = '';
  try {
    origin = new URL(request.headers.get('origin') || '').host;
  } catch { /* thiếu hoặc hỏng thì từ chối ở dưới */ }
  if (!origin || origin !== request.headers.get('host')) return refuse(403, 'origin not allowed');
  const auth = request.headers.get('authorization') || '';
  if (!/^Bearer \S{8,4000}$/.test(auth)) return refuse(401, 'missing key');
  const body = await request.text();
  if (body.length > maxBytes) return refuse(413, 'request too large');
  try {
    const res = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: auth }, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json', ...NO_STORE } });
  } catch {
    return refuse(502, 'upstream unreachable');
  }
}
