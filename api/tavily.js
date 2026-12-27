// Tìm web bằng TAVILY_API_KEY.
import { blocked, forward, secret } from './_lib/guard.js';

export async function POST(request) {
  return blocked(request, 'tavily') || forward('https://api.tavily.com/search', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret('TAVILY_API_KEY')}` }, body: await request.text(),
  }, 60000);
}
