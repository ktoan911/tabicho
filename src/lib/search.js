// Tìm trên Google qua Gemini API (công cụ google_search). DeepInfra không tìm web được, nên phần này
// cần một key riêng của Google AI Studio. Trình duyệt gọi thẳng, key chỉ lưu trên máy người dùng.

import { AiError } from './ai.js';

export const SEARCH_BASE = 'https://generativelanguage.googleapis.com/v1beta';
/** Thử lần lượt: bản 2.5 có tìm Google miễn phí nhưng Google có thể không mở cho key mới. */
export const SEARCH_MODELS = ['gemini-2.5-flash', 'gemini-3.8-flash'];

export function searchConfig(saved = {}) {
  const s = (v) => (typeof v === 'string' ? v.trim() : '');
  const own = s(saved?.searchModel);
  return { apiKey: s(saved?.searchKey), models: own ? [own] : SEARCH_MODELS };
}

export const searchReady = (cfg) => !!cfg?.apiKey;

const ERR = {
  config: 'Chưa nhập key Gemini nên app chưa tìm Google được. Mở Cài đặt để nhập.',
  auth: 'Key Gemini không hợp lệ hoặc bị giới hạn. Kiểm tra lại key trong Cài đặt.',
  model: 'Key Gemini này không dùng được model đang chọn. Mở Cài đặt và nhập tên model khác.',
  rate: 'Đã hết lượt tìm Google của key Gemini, hoặc tài khoản cần bật thanh toán để tìm Google. Thử lại sau hoặc kiểm tra trong Google AI Studio.',
  server: 'Google đang lỗi. Thử lại sau ít phút.',
  network: 'Không kết nối được tới Google. Kiểm tra mạng rồi thử lại.',
  empty: 'Google không trả về nội dung. Thử hỏi cụ thể hơn.',
  request: 'Google từ chối yêu cầu tìm kiếm.',
  aborted: 'Đã huỷ yêu cầu.',
};

function codeOf(status, message) {
  if (status === 401 || status === 403 || /api key not valid|API_KEY_INVALID/i.test(message)) return 'auth';
  if (status === 404) return 'model';
  if (status === 429) return 'rate';
  if (status >= 500) return 'server';
  return 'request';
}

/** Phần trả lời của Gemini → chữ, nguồn và khối gợi ý tìm kiếm mà Google yêu cầu hiển thị. */
export function parseGrounded(json) {
  const cand = json?.candidates?.[0];
  const text = (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  const meta = cand?.groundingMetadata || {};
  const seen = new Set();
  const sources = (meta.groundingChunks || []).map((c) => c.web).filter((w) => /^https:\/\//.test(w?.uri || '') && !seen.has(w.uri) && seen.add(w.uri))
    .map((w) => ({ title: String(w.title || 'Nguồn').slice(0, 120), url: w.uri }));
  return { text, sources: sources.slice(0, 12), queries: (meta.webSearchQueries || []).map(String).slice(0, 8), suggestions: String(meta.searchEntryPoint?.renderedContent || '') };
}

/**
 * Hỏi một câu, Google tìm rồi tổng hợp.
 * @returns {Promise<{text: string, sources: Array<{title, url}>, queries: string[], suggestions: string}>}
 */
export async function searchWeb(cfg, question, { signal, fetchImpl = globalThis.fetch, timeoutMs = 90000 } = {}) {
  if (!searchReady(cfg)) throw new AiError(ERR.config, 'config');
  let last = null;
  for (const model of cfg.models) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onAbort = () => ctrl.abort();
    if (signal?.aborted) ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    let status = 0;
    let json = null;
    try {
      const res = await fetchImpl(`${SEARCH_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: question }] }], tools: [{ google_search: {} }] }),
        signal: ctrl.signal,
      });
      status = res.status;
      json = await res.json().catch(() => null);
    } catch {
      throw new AiError(signal?.aborted ? ERR.aborted : ERR.network, signal?.aborted ? 'aborted' : 'network');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (status >= 200 && status < 300) {
      const out = parseGrounded(json);
      if (!out.text) throw new AiError(ERR.empty, 'empty');
      return out;
    }
    const detail = String(json?.error?.message || '').slice(0, 200);
    const code = codeOf(status, detail);
    last = new AiError(detail ? `${ERR[code]} (${detail})` : ERR[code], code, status);
    // Chỉ thử model kế tiếp khi lỗi là do model hoặc hạn mức của model đó.
    if (code !== 'model' && code !== 'rate') throw last;
  }
  throw last;
}
