// Tìm Google qua Gemini bằng GEMINI_API_KEY. ?model=tên-model
import { blocked, forward, refuse, secret } from './_lib/guard.js';

export async function POST(request) {
  const no = blocked(request, 'gemini');
  if (no) return no;
  const model = new URL(request.url).searchParams.get('model') || '';
  if (!/^gemini-[a-z0-9.-]+$/.test(model)) return refuse(400, 'unknown model', 'request');
  return forward(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': secret('GEMINI_API_KEY') }, body: await request.text(),
  }, 120000);
}
