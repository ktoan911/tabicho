// Khởi động app, định tuyến theo hash, vẽ khung (thanh tiêu đề, thanh tab).

import { html, icon, $ } from './dom.js';
import * as store from './store.js';
import { requestPersist } from './db.js';
import { installEvents, setViewActions, setRerender, hydratePhotos, reportError, sheetOpen, toast } from './ui/core.js';
import { APP } from './models.js';

import * as home from './ui/home.js';
import * as places from './ui/places.js';
import * as trips from './ui/trips.js';
import * as temple from './ui/temple.js';
import * as items from './ui/items.js';
import * as books from './ui/books.js';
import * as luck from './ui/luck.js';
import * as remindersView from './ui/reminders-view.js';
import * as routesView from './ui/routes-view.js';
import * as more from './ui/more.js';
import * as planner from './ui/planner.js';
import * as statsView from './ui/stats-view.js';
import * as prefmap from './ui/prefmap.js';
import * as achievements from './ui/achievements.js';
import * as assistant from './ui/assistant.js';
import * as settings from './ui/settings.js';
import * as dataView from './ui/data-view.js';
import * as calendarView from './ui/calendar-view.js';
import * as goalsView from './ui/goals-view.js';
import * as seasonsView from './ui/seasons-view.js';
import * as foodView from './ui/food-view.js';
import * as gameView from './ui/game-view.js';
import * as todayAi from './ui/today-ai.js';
import * as toolsView from './ui/tools-view.js';
import * as exploreMap from './ui/explore-map.js';
import * as railView from './ui/rail-view.js';
import * as guide from './ui/guide.js';
import { guideKey } from './lib/guides.js';

const TABS = [
  { id: 'home', hash: '#/home', label: 'Trang chủ', icon: 'home' },
  { id: 'places', hash: '#/places', label: 'Địa điểm', icon: 'pin' },
  { id: 'trips', hash: '#/trips', label: 'Chuyến đi', icon: 'bag' },
  { id: 'temple', hash: '#/temple', label: 'Chùa đền', icon: 'torii' },
  { id: 'more', hash: '#/more', label: 'Khác', icon: 'more' },
];

// [mẫu đường dẫn, hàm dựng màn hình]. `:x` là tham số.
const ROUTES = [
  ['home', home.view],
  ['places', places.listView],
  ['places/:id', places.detailView],
  ['trips', trips.listView],
  ['trips/:id', trips.detailView],
  ['temple', temple.view],
  ['temple/goshuin', items.goshuinView],
  ['temple/books', books.listView],
  ['temple/books/:id', books.detailView],
  ['temple/routes', routesView.listView],
  ['temple/routes/:id', routesView.detailView],
  ['temple/fortunes', luck.fortunesView],
  ['temple/charms', luck.charmsView],
  ['temple/reminders', remindersView.view],
  ['more', more.view],
  ['collections', items.othersView],
  ['planner', planner.view],
  ['nearby', planner.nearbyView],
  ['stats', statsView.view],
  ['prefectures', prefmap.view],
  ['badges', achievements.badgesView],
  ['review', achievements.reviewView],
  ['review/:year', achievements.reviewView],
  ['ai', assistant.view],
  ['settings', settings.view],
  ['data', dataView.view],
  ['print/goshuin', dataView.printView],
  ['calendar', calendarView.view],
  ['goals', goalsView.view],
  ['seasons', seasonsView.view],
  ['food', foodView.view],
  ['journey', gameView.view],
  ['today', todayAi.todayView],
  ['ai-tools', todayAi.toolsView],
  ['tools', toolsView.view],
  ['explore', exploreMap.view],
  ['rail', railView.view],
  ['guide', guide.view],
];

let current = null; // { key, cleanup }
let renderSeq = 0;
const scrollPos = new Map();

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const segs = path.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  return { segs, query: Object.fromEntries(new URLSearchParams(qs)), key: `#/${path}` };
}

function match(segs) {
  for (const [pattern, fn] of ROUTES) {
    const parts = pattern.split('/');
    if (parts.length !== segs.length) continue;
    const params = {};
    let ok = true;
    parts.forEach((part, i) => {
      if (part.startsWith(':')) params[part.slice(1)] = segs[i];
      else if (part !== segs[i]) ok = false;
    });
    if (ok) return { fn, params, pattern };
  }
  return null;
}

function renderTabs(active) {
  $('#tabbar').innerHTML = html`${TABS.map((t) => html`<a class="tab" href="${t.hash}"${t.id === active ? html` aria-current="page"` : ''}>${icon(t.icon, 22)}<span>${t.label}</span></a>`)}`.s;
}

function renderTop({ title, back, top }, help) {
  $('#topbar').classList.toggle('large', !back);
  $('#topbar').innerHTML = html`
    ${back ? html`<a class="icon-btn" href="${back}" aria-label="Quay lại">${icon('back')}</a>` : ''}
    <h1>${title || APP.name}</h1>
    <div class="top-actions">${top || ''}${guide.guideButton(help)}</div>`.s;
  document.title = title ? `${title} — ${APP.name}` : `${APP.name} — ${APP.tagline}`;
}

/** Vẽ màn hình ứng với hash hiện tại. `keepScroll`: vẽ lại do dữ liệu đổi, giữ nguyên vị trí cuộn. */
async function render({ keepScroll = false } = {}) {
  const seq = ++renderSeq;
  const { segs, query, key } = parseHash();
  if (!segs.length) {
    location.replace('#/home');
    return;
  }
  const found = match(segs);
  const main = $('#view');
  const prevKey = current?.key;
  if (prevKey && !keepScroll) scrollPos.set(prevKey, window.scrollY);

  let view;
  try {
    view = found
      ? await found.fn(found.params, query)
      : { title: 'Không tìm thấy', tab: 'home', back: '#/home', body: html`<div class="empty"><p class="empty-title">Trang này không tồn tại</p><a class="btn" href="#/home">Về trang chủ</a></div>` };
  } catch (err) {
    console.error(err);
    view = { title: 'Lỗi', tab: 'home', back: '#/home', body: html`<div class="empty"><p class="empty-title">Không mở được màn hình này</p><p>${err?.message || 'Lỗi không xác định.'}</p><a class="btn" href="#/home">Về trang chủ</a></div>` };
  }
  if (seq !== renderSeq) return; // đã có lần vẽ mới hơn

  try {
    current?.cleanup?.();
  } catch (err) {
    console.error(err);
  }
  const y = keepScroll ? window.scrollY : scrollPos.get(key) || 0;
  const help = found ? guideKey(found.pattern) : null;
  renderTop(view, help);
  renderTabs(view.tab);
  main.innerHTML = `${guide.guideIntro(help)}${view.body ?? ''}`;
  // Thanh thẻ dài hơn màn hình: đưa thẻ đang chọn vào giữa
  const tab = $('.tabs [aria-current]', main);
  if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - (tab.parentElement.clientWidth - tab.offsetWidth) / 2;
  setViewActions(view.actions || {});
  hydratePhotos(main);
  let cleanup = null;
  try {
    cleanup = view.mount?.(main) || null;
  } catch (err) {
    reportError(err);
  }
  current = { key, cleanup };
  window.scrollTo(0, y);
  if (!keepScroll && key !== prevKey) main.focus({ preventScroll: true });
}


function applyTheme() {
  const theme = store.getMeta('theme', 'auto');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return; // khi phát triển, tránh cache cũ
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Đã có bản cập nhật của app.', { action: { label: 'Tải lại', run: () => location.reload() }, ms: 12000 });
        }
      });
    });
  } catch (err) {
    console.warn('Không đăng ký được service worker:', err);
  }
}

async function start() {
  installEvents();
  setRerender(() => render({ keepScroll: true }));
  renderTabs('home');
  try {
    await store.init();
  } catch (err) {
    $('#view').innerHTML = html`<div class="empty"><p class="empty-title">Không mở được dữ liệu</p><p>${err?.message || ''}</p><p>Nếu đang dùng chế độ duyệt riêng tư, hãy mở lại ở cửa sổ thường.</p></div>`.s;
    return;
  }
  applyTheme();
  let queued = false;
  store.onChange(() => {
    applyTheme();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      render({ keepScroll: true });
    });
  });
  const onScroll = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', () => render());
  await render();
  registerServiceWorker();
  // Dọn ảnh mồ côi còn sót từ lần đóng app đột ngột; xin trình duyệt giữ dữ liệu lâu dài.
  setTimeout(() => {
    if (!sheetOpen()) store.sweepOrphanPhotos().catch(() => {});
    if (store.all('places').length) requestPersist();
  }, 4000);
}

start().catch(reportError);
