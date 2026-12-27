// Gọi các hàm trong api/ của chính trang này.

let notify = () => {};
/** fn chạy khi máy chủ báo phiên đăng nhập đã hết. */
export const onLoginNeeded = (fn) => { notify = fn; };

export async function apiFetch(path, init) {
  const res = await fetch(path, { credentials: 'same-origin', ...init });
  if (res.status === 440) notify();
  return res;
}

/** Lỗi do chính máy chủ của app: chưa đăng nhập, hoặc thiếu biến môi trường. Lỗi khác trả về null. */
export function gateError(status) {
  if (status === 440) return { code: 'login', message: 'Phiên đăng nhập đã hết. Vào Cài đặt nhập lại mật khẩu.' };
  if (status === 501) return { code: 'config', message: 'Vercel chưa có key cho phần này. Xem tên biến trong Cài đặt.' };
  if (status === 404 || status === 405) return { code: 'config', message: 'Trang này không có phần máy chủ. Hãy mở bản chạy trên Vercel.' };
  return null;
}
