// Khởi động app, định tuyến theo hash, vẽ khung (thanh tiêu đề, thanh tab).

import { html, icon, $ } from './dom.js';
import * as store from './store.js';
import { requestPersist } from './db.js';
import { startSync } from './sync.js';
import { refreshServer } from './server.js';
import { installEvents, setViewActions, setRerender, hydratePhotos, reportError, sheetOpen, toast } from './ui/core.js';
import { APP } from './models.js';

import * as home from './ui/home.js';
import * as places from './ui/places.js';
import * as items from './ui/items.js';
import * as trips from './ui/trips.js';
import * as tour from './ui/tour-view.js';
import * as planner from './ui/planner.js';
import * as rail from './ui/rail-view.js';
import * as weather from './ui/weather-view.js';
import * as mapView from './ui/map-view.js';
import * as diary from './ui/diary-view.js';
import * as summary from './ui/summary-view.js';
import * as assistant from './ui/assistant.js';
import * as settings from './ui/settings.js';
import * as dataView from './ui/data-view.js';
import * as guide from './ui/guide.js';
import { guideKey } from './lib/guides.js';

// Bản đồ mở từ Đã đến, Tổng kết mở từ Nhật ký: thanh tab chỉ giữ năm mục dùng hằng ngày.
const TABS = [
  { id: 'home', hash: '#/home', label: 'Đã đến', icon: 'pin' },
  { id: 'goshuin', hash: '#/goshuin', label: 'Goshuin', icon: 'stamp' },
  { id: 'ai', hash: '#/ai', label: 'Hỏi AI', icon: 'spark', big: true },
  { id: 'trips', hash: '#/trips', label: 'Kế hoạch', icon: 'bag' },
  { id: 'diary', hash: '#/diary', label: 'Nhật ký', icon: 'book' },
];

// [mẫu đường dẫn, hàm dựng màn hình]. `:x` là tham số.
const ROUTES = [
  ['home', home.view],
  ['places', places.listView],
  ['places/:id', places.detailView],
  ['goshuin', items.goshuinView],
  ['nearby', planner.nearbyView],
  ['trips', trips.listView],
  ['trips/:id', trips.detailView],
  ['tour', tour.view],
  ['planner', planner.view],
  ['rail', rail.view],
  ['weather', weather.view],
  ['map', mapView.view],
  ['diary', diary.view],
  ['summary', summary.view],
  ['ai', assistant.view],
  ['settings', settings.view],
  ['data', dataView.view],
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
  $('#tabbar').innerHTML = html`${TABS.map((t) => html`<a class="tab${t.big ? ' tab-big' : ''}" href="${t.hash}"${t.id === active ? html` aria-current="page"` : ''}><span class="tab-ic">${icon(t.icon, t.big ? 28 : 22)}</span><span>${t.label}</span></a>`)}`.s;
}

function renderTop({ title, back, top }, help) {
  $('#topbar').classList.toggle('large', !back);
  $('#topbar').innerHTML = html`
    ${back ? html`<a class="icon-btn" href="${back}" aria-label="Quay lại">${icon('back')}</a>` : ''}
    <h1>${title || APP.name}</h1>
    <div class="top-actions">${top || ''}${guide.guideButton(help)}${back ? '' : html`<a class="icon-btn" href="#/settings" aria-label="Cài đặt">${icon('gear')}</a>`}</div>`.s;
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
      : { title: 'Không tìm thấy', tab: 'home', back: '#/home', body: html`<div class="empty"><p class="empty-title">Mục này không còn trong app</p><p>Các mục hiện có nằm ở thanh dưới màn hình.</p><a class="btn" href="#/home">Về trang chủ</a></div>` };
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
  // Vẽ lại cùng một màn hình thì phần nào đang mở vẫn mở.
  const folds = key === prevKey ? new Map([...main.querySelectorAll('details[id]')].map((d) => [d.id, d.open])) : new Map();
  renderTop(view, help);
  renderTabs(view.tab);
  main.innerHTML = `${view.back ? '' : guide.guideIntro(help)}${view.body ?? ''}`;
  for (const d of main.querySelectorAll('details[id]')) if (folds.has(d.id)) d.open = folds.get(d.id);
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

/** Đang gõ dở một ô trên màn hình. */
const typing = () => document.activeElement?.closest('#view input, #view textarea, #view select') || $('#view input[type=password]')?.value;

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (local && !new URLSearchParams(location.search).has('sw')) return; // khi phát triển, tránh cache cũ
  try {
    // Bản mới vừa nhận quyền: tải lại để dùng ngay, trừ khi đang làm dở thì để người dùng tự bấm.
    let fresh = false;
    const working = () => typing() || $('.sheet-layer.open, #view form[data-dirty="1"], .msg, .ai-thumb, .is-busy');
    const swap = () => { if (fresh && !working()) location.reload(); };
    let had = !!navigator.serviceWorker.controller; // lần nhận quyền đầu tiên là lúc cài app, không phải bản mới
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had) { had = true; return; }
      fresh = true;
      if (working()) toast('Đã có bản cập nhật của app.', { action: { label: 'Tải lại', run: () => location.reload() }, ms: 12000 });
      else swap();
    });
    const reg = await navigator.serviceWorker.register('sw.js');
    // App để mở nhiều ngày trên điện thoại: mỗi lần quay lại thì hỏi xem có bản mới không.
    document.addEventListener('visibilitychange', () => {
      swap();
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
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
  let must = false; // có thay đổi do chính người dùng làm thì luôn vẽ lại
  // Thay đổi từ máy khác hay từ máy chủ đến trong lúc đang gõ dở: đừng vẽ lại, kẻo mất chữ.
  store.onChange(({ remote }) => {
    applyTheme();
    if (!remote) must = true;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      const skip = !must && typing();
      queued = false;
      must = false;
      if (!skip) render({ keepScroll: true });
    });
  });
  const onScroll = () => document.documentElement.classList.toggle('scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', () => render());
  await render();
  registerServiceWorker();
  startSync();
  refreshServer();
  // Dọn ảnh mồ côi còn sót từ lần đóng app đột ngột; xin trình duyệt giữ dữ liệu lâu dài.
  setTimeout(() => {
    if (!sheetOpen()) store.sweepOrphanPhotos().catch(() => {});
    if (store.all('places').length) requestPersist();
  }, 4000);
}

start().catch(reportError);
