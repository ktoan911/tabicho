// Bản đồ: nơi đã đến, nơi muốn đi, thứ tự đi đang xếp, và bản đồ ô 47 tỉnh.

import { html, icon, $, joinText } from '../dom.js';
import { category } from '../models.js';
import { prefName } from '../data/prefectures.js';
import { fmtDate } from '../lib/dates.js';
import { hasPos } from '../lib/geo.js';
import { romajiName } from '../lib/text.js';
import { readingsPrompt, readingsResult } from '../lib/ai-prompts.js';
import { buildIndex, visitedPrefs } from '../lib/stats.js';
import * as store from '../store.js';
import { busy, toast, rerender, emptyState } from './core.js';
import { needAi, askJson } from './ai-ui.js';
import { createMap, mapName, placeIcon, numberIcon, popupHtml, fitTo, showMe, hadSavedView } from './map.js';
import { tileMapSvg, tileLegend, openPref, wireTileKeys } from './prefmap.js';

const ui = { show: 'all' };
const SHOW = [['all', 'Tất cả'], ['visited', 'Đã đến'], ['wish', 'Muốn đi']];

const ASK_AT_ONCE = 40;

/** Nhờ AI ghi cách đọc cho các nơi mới có tên chữ Hán. */
async function fillReadings(places) {
  if (!needAi()) return;
  let done = 0;
  for (let i = 0; i < places.length; i += ASK_AT_ONCE) {
    const part = places.slice(i, i + ASK_AT_ONCE);
    const got = readingsResult(await askJson(readingsPrompt(part.map((p) => ({ name: p.name, city: p.city, where: prefName(p.pref) })))), part.length);
    const entries = [...got].map(([n, reading]) => ['places', { ...store.get('places', part[n].id), reading }]).filter(([, p]) => p.id);
    if (entries.length) await store.saveMany(entries);
    done += entries.length;
  }
  toast(done ? `AI đã ghi romaji cho ${done} nơi. Thấy sai thì mở địa điểm để sửa.` : 'AI không chắc cách đọc nên chưa ghi gì.', { ms: 6000 });
}

export function view() {
  const db = store.snapshot();
  const idx = buildIndex(db);
  const list = db.places.filter((p) => (ui.show === 'visited' ? idx.visited(p.id) : ui.show === 'wish' ? p.wish || !idx.visited(p.id) : true));
  const pins = list.filter(hasPos);
  const missing = list.length - pins.length;
  const noRomaji = pins.filter((p) => !romajiName(p));
  const route = (store.getMeta('planner', {})?.stops || []).map((s) => store.get('places', s.key.slice(2))).filter(hasPos);
  let ctl = null;

  return {
    title: 'Bản đồ',
    tab: 'home',
    back: '#/home',
    body: html`<div class="stack-lg">
      <section class="stack">
        <div class="seg" role="group" aria-label="Hiện nơi nào">${SHOW.map(([v, l]) => html`<button type="button" data-act="show" data-v="${v}" aria-pressed="${String(ui.show === v)}">${l}</button>`)}</div>
        ${db.places.length ? html`<div class="map" id="mv-map" aria-label="Bản đồ các địa điểm"></div>` : emptyState('Chưa có gì trên bản đồ', 'Thêm địa điểm ở mục Đã đến, ghim sẽ hiện ở đây.')}
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-act="me">${icon('locate', 18)}<span>Vị trí của tôi</span></button>
          <button type="button" class="btn btn-sm" data-act="fit">Mọi ghim</button>
          ${route.length ? html`<a class="btn btn-sm" href="#/planner">${icon('route', 18)}<span>Thứ tự đi (${route.length} điểm)</span></a>` : ''}
        </div>
        ${noRomaji.length ? html`<div class="notice stack"><p>${noRomaji.length} nơi mới có tên chữ Hán nên ghim chưa ghi được romaji.</p>
          <button type="button" class="btn btn-sm" data-act="readings">${icon('spark', 18)}<span>Nhờ AI ghi romaji</span></button></div>` : ''}
        <p class="count-line">${pins.length} ghim${missing ? html`, <a href="#/places">${missing} nơi chưa đặt vị trí</a>` : ''}${route.length > 1 ? '. Đường xanh là thứ tự đi đang xếp' : ''}.</p>
      </section>
      <section class="plate pad stack home-map">
        <p>Bạn đã đặt chân tới <strong class="num">${visitedPrefs(db).size}</strong> trong 47 tỉnh.</p>
        ${tileMapSvg(db)}
        ${tileLegend()}
        <p class="hint">Mỗi ô là một tỉnh, càng đậm là đi càng nhiều nơi. Chạm vào một ô để xem tỉnh đó.</p>
      </section>
    </div>`,
    actions: {
      show: (el) => {
        ui.show = el.dataset.v;
        rerender();
      },
      pref: (el) => openPref(Number(el.dataset.code)),
      me: (el) => ctl && busy(el, () => showMe(ctl.map, ctl)),
      readings: (el) => busy(el, () => fillReadings(noRomaji)),
      fit: () => {
        if (!ctl || !fitTo(ctl.map, pins)) toast('Chưa có ghim nào để xem.');
      },
    },
    mount: (root) => {
      const offKeys = wireTileKeys(root);
      const el = $('#mv-map', root);
      const restore = hadSavedView();
      const map = el ? createMap(el, { remember: true }) : null;
      if (map) {
        const L = globalThis.L;
        ctl = { map };
        const inRoute = new Set(route.map((p) => p.id));
        for (const p of pins) {
          const n = idx.visitCount(p.id);
          const no = inRoute.has(p.id) && route.length > 1 ? route.findIndex((x) => x.id === p.id) + 1 : 0;
          L.marker([p.lat, p.lng], { icon: no ? numberIcon(String(no)) : placeIcon(p, { visited: n > 0 }), title: mapName(p) })
            .bindPopup(popupHtml(mapName(p), joinText([category(p.category).vi, n ? `ghé ${n} lần, gần nhất ${fmtDate(idx.lastVisit(p.id))}` : 'muốn đi', no ? `điểm số ${no}` : ''], ' / '), `#/places/${p.id}`)).addTo(map);
        }
        if (route.length > 1) L.polyline(route.map((p) => [p.lat, p.lng]), { color: '#257de0', weight: 4, opacity: 0.85 }).addTo(map);
        if (!restore) fitTo(map, pins);
      }
      return () => {
        offKeys();
        map?.remove();
        ctl = null;
      };
    },
  };
}
