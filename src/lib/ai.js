// Kết nối AI qua API tương thích OpenAI (mặc định: DeepInfra).
// Trình duyệt gọi thẳng tới API bằng key của chính người dùng; key chỉ lưu trên máy.

import { AI_DEFAULTS } from '../models.js';

export class AiError extends Error {
  /** @param {'config'|'network'|'auth'|'billing'|'model'|'rate'|'server'|'empty'|'parse'|'aborted'|'request'} code */
  constructor(message, code, status = 0) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

/** Gộp cấu hình đã lưu với mặc định; chuỗi rỗng được coi như chưa đặt. */
export function aiConfig(saved = {}) {
  const pick = (v, d) => (typeof v === 'string' && v.trim() ? v.trim() : d);
  return {
    apiKey: pick(saved.apiKey, ''),
    baseUrl: pick(saved.baseUrl, AI_DEFAULTS.baseUrl).replace(/\/+$/, ''),
    textModel: pick(saved.textModel, AI_DEFAULTS.textModel),
    visionModel: pick(saved.visionModel, AI_DEFAULTS.visionModel),
    speechModel: pick(saved.speechModel, AI_DEFAULTS.speechModel),
  };
}

export const aiReady = (cfg) => !!(cfg && cfg.apiKey && /^https:\/\//.test(cfg.baseUrl));

const MESSAGES = {
  config: 'Chưa nhập API key. Mở Cài đặt → AI để nhập key DeepInfra của bạn.',
  network: 'Không kết nối được tới máy chủ AI. Kiểm tra mạng; nếu mạng vẫn ổn thì có thể trình duyệt bị chặn gọi trực tiếp (CORS) — khi đó hãy đặt "Địa chỉ API" trỏ tới proxy của bạn.',
  auth: 'API key không hợp lệ hoặc không có quyền dùng model này.',
  billing: 'Tài khoản AI hết số dư hoặc chưa cài thanh toán.',
  model: 'Không tìm thấy model. Mở Cài đặt → AI và chọn lại model.',
  rate: 'Máy chủ AI đang bận hoặc bạn gửi quá nhanh. Thử lại sau ít phút.',
  server: 'Máy chủ AI gặp lỗi. Thử lại sau.',
  empty: 'AI không trả về nội dung. Thử lại hoặc đổi model.',
  parse: 'AI trả về dữ liệu không đúng định dạng. Thử lại hoặc đổi model.',
  aborted: 'Đã huỷ yêu cầu.',
  request: 'Yêu cầu bị máy chủ AI từ chối.',
};

function codeForStatus(status) {
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'billing';
  if (status === 404) return 'model';
  if (status === 429) return 'rate';
  if (status >= 500) return 'server';
  return 'request';
}

/** Model tự bật suy luận và nhận tham số reasoning_effort. */
export const thinksByDefault = (model) => /(^|\/)qwen4/i.test(model || '');

/** Bỏ khối suy luận <think>…</think> mà một số model chèn vào đầu câu trả lời. */
export function stripThinking(text) {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
}

function contentOf(message) {
  if (!message) return '';
  const c = message.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  return '';
}

/**
 * Gọi chat completions.
 * @param {ReturnType<typeof aiConfig>} cfg
 * @param {{messages: object[], vision?: boolean, json?: boolean, maxTokens?: number, temperature?: number,
 *          reasoning?: 'none'|'low'|'high'|'xhigh', signal?: AbortSignal, timeoutMs?: number, fetchImpl?: typeof fetch}} req
 * @returns {Promise<{text: string, model: string, usage: object|null}>}
 */
export async function chat(cfg, req) {
  if (!aiReady(cfg)) throw new AiError(MESSAGES.config, 'config');
  const { messages, vision = false, json = false, maxTokens = 1200, temperature = 0.3, timeoutMs = 120000, reasoning = 'none' } = req;
  const doFetch = req.fetchImpl || globalThis.fetch;
  const model = vision ? cfg.visionModel : cfg.textModel;

  const send = async (withExtras) => {
    const body = { model, messages, max_tokens: maxTokens, temperature };
    if (withExtras && json) body.response_format = { type: 'json_object' };
    // Qwen4 mặc định suy luận trước khi trả lời, tốn thời gian và có thể ăn hết max_tokens.
    if (withExtras && thinksByDefault(model)) body.reasoning_effort = reasoning;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('timeout')), timeoutMs);
    const onAbort = () => ctrl.abort(req.signal.reason);
    if (req.signal) {
      if (req.signal.aborted) ctrl.abort(req.signal.reason);
      else req.signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      return await doFetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (err) {
      if (req.signal?.aborted) throw new AiError(MESSAGES.aborted, 'aborted');
      if (ctrl.signal.aborted) throw new AiError('AI trả lời quá lâu nên yêu cầu đã bị dừng. Thử lại hoặc chọn model nhanh hơn.', 'network');
      throw new AiError(MESSAGES.network, 'network');
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onAbort);
    }
  };

  let res = await send(true);
  // Một số model hoặc máy chủ không nhận các tuỳ chọn thêm: thử lại một lần với yêu cầu tối giản.
  if (res.status === 400 && (json || thinksByDefault(model))) res = await send(false);

  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data?.error?.message || data?.detail?.error || (typeof data?.detail === 'string' ? data.detail : '') || '';
    } catch { /* thân phản hồi không phải JSON */ }
    const code = codeForStatus(res.status);
    throw new AiError(detail ? `${MESSAGES[code]} (${String(detail).slice(0, 200)})` : MESSAGES[code], code, res.status);
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new AiError(MESSAGES.parse, 'parse');
  }
  const text = stripThinking(contentOf(data?.choices?.[0]?.message));
  if (!text) throw new AiError(MESSAGES.empty, 'empty');
  return { text, model: data.model || model, usage: data.usage || null };
}

/**
 * Đọc JSON từ câu trả lời của model: chấp nhận JSON thuần, JSON trong khối ```json,
 * hoặc JSON lẫn trong văn bản (lấy khối {...} / [...] cân ngoặc đầu tiên).
 */
export function parseJsonLoose(text) {
  const s = stripThinking(text);
  const tryParse = (str) => {
    try {
      return { ok: true, value: JSON.parse(str) };
    } catch {
      return { ok: false };
    }
  };
  let r = tryParse(s);
  if (r.ok) return r.value;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (fence) {
    r = tryParse(fence[1].trim());
    if (r.ok) return r.value;
  }
  const start = s.search(/[{[]/);
  if (start >= 0) {
    const open = s[start];
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          r = tryParse(s.slice(start, i + 1));
          if (r.ok) return r.value;
          break;
        }
      }
    }
  }
  throw new AiError(MESSAGES.parse, 'parse');
}

/** Gọi chat ở chế độ JSON và trả về đối tượng đã phân tích. */
export async function chatJson(cfg, req) {
  const res = await chat(cfg, { ...req, json: true });
  return { data: parseJsonLoose(res.text), model: res.model, usage: res.usage };
}

/** Tin nhắn người dùng kèm ảnh (data URL) theo định dạng vision của OpenAI. */
export function imageMessage(text, dataUrls) {
  return {
    role: 'user',
    content: [
      { type: 'text', text },
      ...[].concat(dataUrls).filter(Boolean).map((url) => ({ type: 'image_url', image_url: { url } })),
    ],
  };
}

/**
 * Lấy danh sách model của nhà cung cấp. Thử `${base}/models`, rồi tới dạng DeepInfra `/v1/models`.
 * @returns {Promise<Array<{id: string, vision: boolean, chat: boolean, context: number|null, priceIn: number|null, priceOut: number|null}>>}
 */
export async function listModels(cfg, fetchImpl = globalThis.fetch) {
  const base = cfg.baseUrl.replace(/\/+$/, '');
  const urls = [...new Set([`${base}/models`, `${base.replace(/\/openai$/, '')}/models`])];
  let lastErr = null;
  for (const url of urls) {
    try {
      const res = await fetchImpl(url, { headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {} });
      if (!res.ok) {
        lastErr = new AiError(MESSAGES[codeForStatus(res.status)], codeForStatus(res.status), res.status);
        continue;
      }
      const data = await res.json();
      const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      const models = list.filter((m) => m && typeof m.id === 'string').map((m) => {
        const meta = m.metadata || {};
        const tags = Array.isArray(meta.tags) ? meta.tags : [];
        const hasTags = tags.length > 0;
        return {
          id: m.id,
          vision: tags.includes('vision') || /vision|[-/]vl[-/]|\bvl\b|multimodal/i.test(m.id),
          chat: hasTags ? tags.includes('chat') : true,
          context: meta.context_length ?? null,
          priceIn: meta.pricing?.input_tokens ?? null,
          priceOut: meta.pricing?.output_tokens ?? null,
        };
      }).filter((m) => m.chat).sort((a, b) => a.id.localeCompare(b.id));
      if (models.length) return models;
    } catch (err) {
      lastErr = err instanceof AiError ? err : new AiError(MESSAGES.network, 'network');
    }
  }
  throw lastErr || new AiError('Máy chủ không trả về danh sách model.', 'request');
}

/**
 * Chuyển một đoạn ghi âm thành chữ (Whisper qua API tương thích OpenAI).
 * Thử `{baseUrl}/audio/transcriptions` trước; nếu máy chủ trả 404 và baseUrl kết thúc bằng /openai
 * thì thử lại ở đường dẫn không có /openai (cách DeepInfra ghi trong tài liệu API).
 * @param {ReturnType<typeof aiConfig>} cfg
 * @param {Blob} blob đoạn ghi âm
 * @param {{language?: string, filename?: string, fetchImpl?: typeof fetch, timeoutMs?: number}} opts
 * @returns {Promise<string>}
 */
export async function transcribe(cfg, blob, opts = {}) {
  if (!aiReady(cfg)) throw new AiError(MESSAGES.config, 'config');
  if (!blob || !blob.size) throw new AiError('Đoạn ghi âm trống. Hãy ghi lại.', 'request');
  const doFetch = opts.fetchImpl || globalThis.fetch;
  const send = async (url) => {
    const form = new FormData();
    form.append('file', blob, opts.filename || `ghi-am.${/mp4|m4a|aac/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : /wav/.test(blob.type) ? 'wav' : 'webm'}`);
    form.append('model', cfg.speechModel);
    if (opts.language) form.append('language', opts.language);
    form.append('response_format', 'json');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs || 120000);
    try {
      return await doFetch(url, { method: 'POST', headers: { Authorization: `Bearer ${cfg.apiKey}` }, body: form, signal: ctrl.signal });
    } catch {
      throw new AiError(MESSAGES.network, 'network');
    } finally {
      clearTimeout(timer);
    }
  };
  let res = await send(`${cfg.baseUrl}/audio/transcriptions`);
  if (res.status === 404 && /\/openai$/.test(cfg.baseUrl)) res = await send(`${cfg.baseUrl.replace(/\/openai$/, '')}/audio/transcriptions`);
  if (!res.ok) {
    const code = codeForStatus(res.status);
    throw new AiError(code === 'model' ? 'Máy chủ AI không có dịch vụ chuyển giọng nói thành chữ ở địa chỉ này.' : MESSAGES[code], code, res.status);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new AiError(MESSAGES.parse, 'parse');
  }
  const text = String(data?.text || '').trim();
  if (!text) throw new AiError('Không nghe ra lời nào trong đoạn ghi âm. Hãy nói gần micro hơn rồi thử lại.', 'empty');
  return text;
}
