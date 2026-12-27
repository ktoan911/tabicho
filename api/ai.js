// Gọi DeepInfra bằng DEEPINFRA_API_KEY. ?op=chat | speech | models
import { blocked, forward, refuse, secret } from './_lib/guard.js';

const BASE = 'https://api.deepinfra.com/v1';
const PATHS = new Map([['chat', '/chat/completions'], ['speech', '/audio/transcriptions']]);
const op = (request) => new URL(request.url).searchParams.get('op');
const auth = () => ({ Authorization: `Bearer ${secret('DEEPINFRA_API_KEY')}` });

export async function POST(request) {
  const no = blocked(request, 'ai');
  if (no) return no;
  const path = PATHS.get(op(request));
  if (!path) return refuse(400, 'unknown op', 'request');
  const init = { method: 'POST', headers: { ...auth(), 'Content-Type': request.headers.get('content-type') || 'application/json' }, body: await request.arrayBuffer() };
  const res = await forward(`${BASE}/openai${path}`, init, 280000);
  // Tài liệu DeepInfra ghi dịch vụ giọng nói ở đường dẫn không có /openai.
  return res.status === 404 && op(request) === 'speech' ? forward(`${BASE}${path}`, init, 280000) : res;
}

export async function GET(request) {
  const no = blocked(request, 'ai');
  if (no) return no;
  return op(request) === 'models' ? forward(`${BASE}/openai/models`, { headers: auth() }, 30000) : refuse(400, 'unknown op', 'request');
}
