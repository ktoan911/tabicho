// Tìm trên web: Tavily, hoặc Google qua Gemini API (công cụ google_search).
// DeepInfra không tìm web được nên cần một trong hai. Key nằm trong biến môi trường trên Vercel (api/tavily.js, api/gemini.js).

import { AiError } from './ai.js';
import { apiFetch, gateError } from './api.js';

/** Thử lần lượt: bản 2.5 có tìm Google miễn phí nhưng Google có thể không mở cho key mới. */
export const SEARCH_MODELS = ['gemini-2.5-flash', 'gemini-3.8-flash'];

/** cfg = {gemini: boolean, tavily: boolean}: máy chủ có key nào. */
export const searchReady = (cfg) => !!(cfg?.gemini || cfg?.tavily);

const ERR = {
  config: 'Chưa bật tìm web. Mở Cài đặt để đăng nhập và xem còn thiếu gì.',
  auth: 'GEMINI_API_KEY trên Vercel không hợp lệ hoặc bị giới hạn.',
  model: 'Key Gemini này không dùng được các model tìm kiếm của app.',
  rate: 'Đã hết lượt tìm Google của key Gemini, hoặc tài khoản cần bật thanh toán để tìm Google. Thử lại sau hoặc kiểm tra trong Google AI Studio.',
  server: 'Google đang lỗi. Thử lại sau ít phút.',
  network: 'Không kết nối được tới Google. Kiểm tra mạng rồi thử lại.',
  empty: 'Google không trả về nội dung. Thử hỏi cụ thể hơn.',
  request: 'Google từ chối yêu cầu tìm kiếm.',
  aborted: 'Đã huỷ yêu cầu.',
};

function throwGate(status) {
  const gate = status === 404 ? null : gateError(status);
  if (gate) throw new AiError(gate.message, gate.code, status);
}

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
async function searchGoogle(question, { signal, fetchImpl = apiFetch, timeoutMs = 90000 } = {}) {
  let last = null;
  for (const model of SEARCH_MODELS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onAbort = () => ctrl.abort();
    if (signal?.aborted) ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    let status = 0;
    let json = null;
    try {
      const res = await fetchImpl(`api/gemini?model=${model}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
    throwGate(status);
    const detail = String(json?.error?.message || '').slice(0, 200);
    const code = codeOf(status, detail);
    last = new AiError(detail ? `${ERR[code]} (${detail})` : ERR[code], code, status);
    // Chỉ thử model kế tiếp khi lỗi là do model hoặc hạn mức của model đó.
    if (code !== 'model' && code !== 'rate') throw last;
  }
  throw last;
}

// ---------- Tavily ----------

const TAVILY_ERR = {
  auth: 'TAVILY_API_KEY trên Vercel không hợp lệ.',
  rate: 'Đã hết lượt tìm của key Tavily. Lượt miễn phí được cấp lại mỗi tháng, xem ở trang quản lý Tavily.',
  server: 'Tavily đang lỗi. Thử lại sau ít phút.',
  network: 'Không kết nối được tới Tavily. Kiểm tra mạng rồi thử lại.',
  empty: 'Không tìm thấy kết quả nào trên web. Thử hỏi cụ thể hơn.',
  request: 'Tavily từ chối yêu cầu tìm kiếm.',
  aborted: ERR.aborted,
};
const tavilyError = (code, detail = '', status = 0) => new AiError(detail ? `${TAVILY_ERR[code]} (${detail})` : TAVILY_ERR[code], code, status);

async function tavilyOne(query, { signal, fetchImpl, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let status = 0;
  let json = null;
  try {
    const res = await fetchImpl('api/tavily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query.slice(0, 380), search_depth: 'advanced', include_answer: true, max_results: 6, country: 'japan' }),
      signal: ctrl.signal,
    });
    status = res.status;
    json = await res.json().catch(() => null);
  } catch {
    throw tavilyError(signal?.aborted ? 'aborted' : 'network');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  if (status >= 200 && status < 300) return json || {};
  throwGate(status);
  const detail = typeof json?.detail?.error === 'string' ? json.detail.error.slice(0, 200) : '';
  throw tavilyError(status === 401 || status === 403 ? 'auth' : [429, 432, 433, 434].includes(status) ? 'rate' : status >= 500 ? 'server' : 'request', detail, status);
}

/** Gộp kết quả của vài câu tìm thành một bản ghi chú vừa đủ dài cho AI đọc. */
export function tavilyNotes(queries, replies, maxChars = 13000) {
  const seen = new Set();
  const blocks = replies.map((r, i) => ({
    query: queries[i],
    answer: String(r?.answer || '').trim().slice(0, 1200),
    results: (Array.isArray(r?.results) ? r.results : []).filter((x) => /^https?:\/\//.test(x?.url || '') && !seen.has(x.url) && seen.add(x.url)),
  }));
  const count = blocks.reduce((n, b) => n + b.results.length, 0);
  const room = Math.floor((maxChars - blocks.reduce((n, b) => n + b.answer.length + b.query.length + 20, 0)) / Math.max(1, count)) - 160;
  const text = blocks.filter((b) => b.answer || b.results.length).map((b) => [
    `## ${b.query}`, b.answer,
    ...b.results.map((x) => `[${String(x.title || '').slice(0, 100)}] ${String(x.content || '').trim().slice(0, Math.max(200, room))}`),
  ].filter(Boolean).join('\n')).join('\n\n');
  const sources = blocks.flatMap((b) => b.results).map((x) => ({ title: String(x.title || x.url).slice(0, 120), url: x.url }));
  return { text, sources: sources.slice(0, 12), queries, suggestions: '' };
}

async function searchTavily(queries, { signal, fetchImpl = apiFetch, timeoutMs = 60000 } = {}) {
  const done = await Promise.allSettled(queries.map((q) => tavilyOne(q, { signal, fetchImpl, timeoutMs })));
  // Một câu hỏng thì vẫn dùng các câu còn lại; hỏng hết mới báo lỗi.
  const ok = done.map((d, i) => [queries[i], d]).filter(([, d]) => d.status === 'fulfilled');
  if (!ok.length) throw done[0].reason;
  const out = tavilyNotes(ok.map(([q]) => q), ok.map(([, d]) => d.value));
  if (!out.text) throw tavilyError('empty');
  return out;
}

// ---------- Dùng chung ----------

/**
 * Tìm trên web. Có cả hai key thì dùng Google trước, Google không được thì sang Tavily.
 * @param {string|{question: string, queries: string[]}} ask `question` là câu dài cho Gemini, `queries` là các câu tìm ngắn cho Tavily
 */
export async function searchWeb(cfg, ask, opts = {}) {
  if (!searchReady(cfg)) throw new AiError(ERR.config, 'config');
  const { question, queries } = typeof ask === 'string' ? { question: ask, queries: [ask] } : ask;
  if (cfg.gemini) {
    try {
      return await searchGoogle(question, opts);
    } catch (err) {
      if (!cfg.tavily || err.code === 'aborted') throw err;
    }
  }
  return searchTavily(queries, opts);
}
