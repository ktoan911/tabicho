// Chuyển câu tìm kiếm tới Tavily khi trình duyệt không được gọi thẳng (CORS).
import { relay } from './_lib/relay.js';

export const POST = (request) => relay(request, 'https://api.tavily.com/search', { maxBytes: 4000, timeoutMs: 50000 });
