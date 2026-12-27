// Tìm đường và giá vé bằng NAVITIME_RAPIDAPI_KEY.
import { blocked, forward, secret } from './_lib/guard.js';

const HOST = 'navitime-route-totalnavi.p.rapidapi.com';

export function GET(request) {
  return blocked(request, 'navitime') || forward(`https://${HOST}/route_transit${new URL(request.url).search}`, {
    headers: { 'X-RapidAPI-Key': secret('NAVITIME_RAPIDAPI_KEY'), 'X-RapidAPI-Host': HOST },
  }, 60000);
}
