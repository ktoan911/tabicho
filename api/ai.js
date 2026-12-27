// Gọi DeepInfra bằng DEEPINFRA_API_KEY. ?op=chat | speech | models
import { blocked, forward, refuse, secret } from './_lib/guard.js';

const BASE = 'https://api.deepinfra.com/v1';
const PATHS = new Map([['chat', '/chat/completions'], ['speech', '/audio/transcriptions']]);
const op = (request) => new URL(request.url).searchParams.get('op');
const auth = () => ({ Authorization: `Bearer ${secret('DEEPINFRA_API_KEY')}` });

/** DeepInfra từ chối key: nói rõ giá trị trên Vercel trông thế nào để dễ tìm chỗ dán nhầm, không lộ key. */
function explain(res) {
  if (res.status !== 401) return res;
  const key = secret('DEEPINFRA_API_KEY');
  const other = [[/^tvly-/, 'key Tavily'], [/^eyJ/, 'token Turso'], [/^(libsql|https?):/, 'một địa chỉ'], [/^AIza/, 'key Gemini'], [/msh.*jsn/, 'key RapidAPI']].find(([re]) => re.test(key))?.[1];
  const odd = /[^\x21-\x7e]/.test(key) ? ', có khoảng trắng hoặc ký tự lạ' : '';
  return refuse(401, `giá trị đang đặt dài ${key.length} ký tự${odd}${other ? `, trông giống ${other}` : ''}`, 'invalid_api_key');
}

export async function POST(request) {
  const no = blocked(request, 'ai');
  if (no) return no;
  const path = PATHS.get(op(request));
  if (!path) return refuse(400, 'unknown op', 'request');
  const init = { method: 'POST', headers: { ...auth(), 'Content-Type': request.headers.get('content-type') || 'application/json' }, body: await request.arrayBuffer() };
  const res = await forward(`${BASE}/openai${path}`, init, 280000);
  // Tài liệu DeepInfra ghi dịch vụ giọng nói ở đường dẫn không có /openai.
  return explain(res.status === 404 && op(request) === 'speech' ? await forward(`${BASE}${path}`, init, 280000) : res);
}

export async function GET(request) {
  const no = blocked(request, 'ai');
  if (no) return no;
  return op(request) === 'models' ? explain(await forward(`${BASE}/openai/models`, { headers: auth() }, 30000)) : refuse(400, 'unknown op', 'request');
}
