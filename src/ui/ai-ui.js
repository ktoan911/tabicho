// Cầu nối giữa giao diện và lớp AI: đọc cấu hình, gọi model, báo lỗi dễ hiểu.

import { html, icon } from '../dom.js';
import { aiConfig, aiReady, chat, chatJson } from '../lib/ai.js';
import { toDataUrl } from '../lib/image.js';
import * as store from '../store.js';
import { toast } from './core.js';

export const aiCfg = () => aiConfig(store.getMeta('ai', {}));
export const aiOn = () => aiReady(aiCfg());

/** Nút gọi AI. Luôn hiện để người dùng biết có tính năng; chưa cài key thì bấm sẽ được chỉ đường. */
export function aiButton(act, label, { cls = 'btn btn-sm', attrs = '' } = {}) {
  return html`<button type="button" class="${cls}" data-act="${act}" ${attrs}>${icon('spark', 18)}<span>${label}</span></button>`;
}

/** Trả về true nếu AI đã sẵn sàng; nếu chưa thì báo và mời mở Cài đặt. */
export function needAi() {
  if (aiOn()) return true;
  toast('Chưa cài AI. Nhập API key DeepInfra trong Cài đặt để dùng tính năng này.', {
    action: { label: 'Mở cài đặt', run: () => { location.hash = '#/settings'; } },
  });
  return false;
}

export async function askJson(spec) {
  return (await chatJson(aiCfg(), spec)).data;
}

export async function askText(spec) {
  return (await chat(aiCfg(), spec)).text;
}

/** Ảnh trong kho → data URL thu nhỏ để gửi cho model đọc ảnh. */
export async function photoDataUrl(photoId, maxSide = 1280) {
  const rec = await store.getPhoto(photoId);
  if (!rec?.blob) throw new Error('Không tìm thấy ảnh để gửi cho AI.');
  return toDataUrl(rec.blob, maxSide, 0.8);
}

export const AI_PRIVACY = 'Khi dùng AI, nội dung liên quan (ảnh, tên, ghi chú) được gửi tới nhà cung cấp AI bằng API key của bạn.';
