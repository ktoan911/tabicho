// Service worker: giữ toàn bộ app trong bộ nhớ đệm để mở được khi không có mạng.
//
// VERSION và SHELL do `node tools/stamp.mjs` ghi vào. Mỗi khi sửa bất kỳ tệp nào của app,
// hãy chạy lại lệnh đó để trình duyệt nhận ra bản mới (unit test sẽ báo nếu quên).

/* stamp:start */
const VERSION = '3adcdb1004f7';
const SHELL = [
  "./",
  "assets/fonts/BeVietnamPro-Bold.woff2",
  "assets/fonts/BeVietnamPro-Medium.woff2",
  "assets/fonts/BeVietnamPro-Regular.woff2",
  "assets/fonts/BeVietnamPro-SemiBold.woff2",
  "assets/icons/apple-touch-icon.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon.svg",
  "css/app.css",
  "index.html",
  "manifest.webmanifest",
  "src/data/goals.js",
  "src/data/prefectures.js",
  "src/data/routes.js",
  "src/db.js",
  "src/dom.js",
  "src/lib/ai-actions.js",
  "src/lib/ai-prompts.js",
  "src/lib/ai.js",
  "src/lib/backup.js",
  "src/lib/badges.js",
  "src/lib/collection.js",
  "src/lib/csv.js",
  "src/lib/dates.js",
  "src/lib/daymonth.js",
  "src/lib/exif.js",
  "src/lib/food.js",
  "src/lib/gamify.js",
  "src/lib/geo.js",
  "src/lib/geocode.js",
  "src/lib/goals.js",
  "src/lib/guides.js",
  "src/lib/holidays.js",
  "src/lib/image.js",
  "src/lib/links.js",
  "src/lib/money.js",
  "src/lib/nearby.js",
  "src/lib/planner.js",
  "src/lib/rail.js",
  "src/lib/reminders.js",
  "src/lib/routes.js",
  "src/lib/seasons.js",
  "src/lib/share.js",
  "src/lib/stats.js",
  "src/lib/sun.js",
  "src/lib/text.js",
  "src/lib/timeline.js",
  "src/lib/weather.js",
  "src/lib/zip.js",
  "src/main.js",
  "src/models.js",
  "src/store.js",
  "src/ui/achievements.js",
  "src/ui/ai-ui.js",
  "src/ui/assistant.js",
  "src/ui/books.js",
  "src/ui/calendar-view.js",
  "src/ui/core.js",
  "src/ui/data-view.js",
  "src/ui/demo.js",
  "src/ui/explore-map.js",
  "src/ui/food-view.js",
  "src/ui/game-view.js",
  "src/ui/goals-view.js",
  "src/ui/guide.js",
  "src/ui/home.js",
  "src/ui/items.js",
  "src/ui/luck.js",
  "src/ui/map.js",
  "src/ui/memories.js",
  "src/ui/more.js",
  "src/ui/place-form.js",
  "src/ui/places.js",
  "src/ui/planner.js",
  "src/ui/prefmap.js",
  "src/ui/quick.js",
  "src/ui/rail-view.js",
  "src/ui/reminders-view.js",
  "src/ui/routes-view.js",
  "src/ui/seasons-view.js",
  "src/ui/settings.js",
  "src/ui/stats-view.js",
  "src/ui/temple.js",
  "src/ui/today-ai.js",
  "src/ui/tools-view.js",
  "src/ui/trip-plan.js",
  "src/ui/trips.js",
  "src/ui/widgets.js",
  "vendor/leaflet/images/layers-2x.png",
  "vendor/leaflet/images/layers.png",
  "vendor/leaflet/images/marker-icon-2x.png",
  "vendor/leaflet/images/marker-icon.png",
  "vendor/leaflet/images/marker-shadow.png",
  "vendor/leaflet/leaflet.css",
  "vendor/leaflet/leaflet.js"
];
/* stamp:end */

const CACHE = `tabicho-${VERSION}`;
const TILES = 'tabicho-tiles-v1';
const TILE_HOSTS = ['tile.openstreetmap.org', 'cyberjapandata.gsi.go.jp'];
const TILE_LIMIT = 400;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' để bỏ qua bộ đệm HTTP, bảo đảm mọi tệp thuộc cùng một phiên bản.
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('tabicho-') && k !== CACHE && k !== TILES).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function fromShell(request) {
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    return (await cache.match('index.html')) || (await cache.match('./')) || fetch(request);
  }
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (err) {
    if (url.pathname.endsWith('/')) return (await cache.match('index.html')) || Response.error();
    throw err;
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > TILE_LIMIT) await Promise.all(keys.slice(0, keys.length - TILE_LIMIT).map((k) => cache.delete(k)));
}

/** Ô bản đồ: dùng bản đã lưu nếu có (xem lại được vùng từng mở khi mất mạng), đồng thời tải bản mới ở nền. */
async function tile(request, event) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(request);
  const refresh = fetch(request).then((res) => {
    // Chỉ lưu phản hồi CORS đọc được; phản hồi "opaque" chiếm rất nhiều hạn mức lưu trữ.
    if (res.ok && res.type === 'cors') {
      event.waitUntil(cache.put(request, res.clone()).then(() => trim(cache)));
    }
    return res;
  });
  if (hit) {
    event.waitUntil(refresh.catch(() => {}));
    return hit;
  }
  return refresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith(fromShell(request));
  } else if (TILE_HOSTS.includes(url.hostname)) {
    event.respondWith(tile(request, event));
  }
  // Mọi yêu cầu khác (tra cứu địa danh, AI) đi thẳng ra mạng, không lưu đệm.
});
