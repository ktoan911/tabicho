// Đã đến: ghi nhanh nơi vừa ghé, gợi ý đi tiếp gần đó, các lần ghé gần đây.

import { html, icon, joinText } from '../dom.js';
import { APP } from '../models.js';
import { today, fmtDate, relDays, diffDays, localDay } from '../lib/dates.js';
import { buildIndex, totals } from '../lib/stats.js';
import * as store from '../store.js';
import { photoImg, busy, toast } from './core.js';
import { catBadge, placeRow } from './widgets.js';
import { openPlaceForm } from './place-form.js';
import { openItemForm, openItem, itemTile } from './items.js';
import { checkInHere, addFromPhoto } from './quick.js';
import { loadDemo } from './demo.js';
import { lastVisitedPlace, nearbyPlaces } from './tools.js';
import { nearRow, addStops, openAiSuggest } from './planner.js';

const NEAR_KM = 30;

async function addPlace(preset) {
  const p = await openPlaceForm(null, preset);
  if (p && !p.deleted) location.hash = `#/places/${p.id}`;
}

function welcome() {
  return html`<div class="stack-lg">
    <div class="sign g-culture">
      <div class="sign-main">
        <p class="sign-reading">${APP.ja}</p>
        <h2 class="sign-name">${APP.name}</h2>
        <p class="sign-sub">${APP.tagline}</p>
      </div>
    </div>
    <div class="plate pad stack">
      <p>Ghi lại những nơi bạn đã đến ở Nhật kèm ảnh và goshuin, xem nên đi đâu tiếp, nhờ AI lên tour và tìm đường đi rẻ nhất.</p>
      <p class="lede">Mọi thứ lưu ngay trên máy này, không cần tài khoản. Nhớ sao lưu định kỳ trong Cài đặt.</p>
      <div class="btn-row">
        <button type="button" class="btn btn-primary grow" data-act="add-place">${icon('plus', 18)}<span>Thêm địa điểm đầu tiên</span></button>
        <button type="button" class="btn grow" data-act="demo">Xem thử với dữ liệu mẫu</button>
      </div>
      <a class="linklike" href="#/guide">Xem hướng dẫn sử dụng</a>
    </div>
  </div>`;
}

export function view() {
  const db = store.snapshot();
  if (!db.places.length && !db.items.length && !db.trips.length && !db.diaries.length && !db.foods.length) {
    return {
      title: APP.name,
      tab: 'home',
      body: welcome(),
      actions: {
        'add-place': () => addPlace(),
        demo: async (el) => {
          await busy(el, () => loadDemo());
          toast('Đã nạp dữ liệu mẫu. Bạn có thể xoá trong Cài đặt, mục Dữ liệu.');
        },
      },
    };
  }

  const idx = buildIndex(db);
  const t = totals(db);
  const now = today();
  const recent = db.visits.filter((v) => idx.placeById.has(v.placeId)).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6);
  const goshuin = db.items.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 4);
  const last = lastVisitedPlace();
  const near = last ? nearbyPlaces(last.place, NEAR_KM).filter((x) => x.item.id !== last.place.id).slice(0, 4) : [];
  const nextTrip = db.trips.filter((x) => (x.endDate || x.startDate) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const lastBackup = store.getMeta('lastBackup', null);
  const backupAge = lastBackup && localDay(lastBackup) ? diffDays(localDay(lastBackup), now) : null;
  const needBackup = db.visits.length + db.items.length >= 5 && (backupAge == null || backupAge > 30);

  const body = html`<div class="stack-lg">
    <a class="ask" href="#/ai">${icon('spark', 22)}<span>Hỏi hoặc ra lệnh cho trợ lý</span>${icon('camera', 22)}</a>

    <section aria-label="Ghi nhanh">
      <div class="quick">
        <button type="button" class="btn" data-act="here"><span class="ic g-culture">${icon('locate', 22)}</span><span>Tôi đang ở đây</span></button>
        <button type="button" class="btn" data-act="photo"><span class="ic g-nature">${icon('camera', 22)}</span><span>Thêm từ ảnh</span></button>
        <button type="button" class="btn" data-act="goshuin"><span class="ic g-faith">${icon('stamp', 22)}</span><span>Thêm goshuin</span></button>
      </div>
    </section>

    ${nextTrip ? html`<ul class="list"><li><a class="row" href="#/trips/${nextTrip.id}"><span class="badge g-culture">${icon('bag', 18)}</span><span class="row-main"><span class="row-title">${nextTrip.name}</span><span class="row-meta">${fmtDate(nextTrip.startDate)}</span></span><span class="row-end"><span class="tag hot">${nextTrip.startDate > now ? relDays(nextTrip.startDate, now) : 'đang đi'}</span></span></a></li></ul>` : ''}

    ${needBackup ? html`<p class="notice">${backupAge == null ? 'Bạn chưa sao lưu lần nào.' : `Lần sao lưu gần nhất là ${backupAge} ngày trước.`} Dữ liệu chỉ nằm trên máy này. <a href="#/data"><strong>Sao lưu ngay</strong></a></p>` : ''}

    ${last ? html`<section class="stack">
      <div class="section-head"><h2>Đi tiếp gần đó</h2><a href="#/nearby">Tìm thêm</a></div>
      ${near.length ? html`<p class="lede small">Nơi chưa đi trong vòng ${NEAR_KM} km quanh ${last.place.name}, nơi bạn ghé gần đây nhất.</p>
        <ul class="list">${near.map((x) => nearRow(x, idx))}</ul>`
        : html`<p class="lede small">Trong sổ chưa có nơi muốn đi nào gần ${last.place.name}.</p>
        <button type="button" class="btn btn-block" data-act="suggest">${icon('spark', 18)}<span>Nhờ AI tìm nơi gần đó</span></button>`}
    </section>` : ''}

    <section>
      <div class="section-head"><h2>Ghé gần đây</h2><a href="#/places">Tất cả ${db.places.length} địa điểm</a></div>
      ${recent.length ? html`<ul class="list">${recent.map((v) => {
        const p = idx.placeById.get(v.placeId);
        return html`<li><a class="row" href="#/places/${p.id}">
          ${catBadge(p.category)}
          <span class="row-main"><span class="row-title">${p.name}</span><span class="row-meta">${joinText([fmtDate(v.date), v.companions ? `cùng ${v.companions}` : ''], ' / ')}</span></span>
          ${v.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(v.photoIds[0])}</span>` : ''}
        </a></li>`;
      })}</ul>` : html`<ul class="list">${db.places.slice(0, 3).map((p) => placeRow(p, idx))}</ul>`}
    </section>

    <section>
      <div class="section-head"><h2>Goshuin</h2><a href="#/goshuin">${t.goshuin ? `Tất cả ${t.goshuin}` : 'Mở album'}</a></div>
      ${goshuin.length ? html`<div class="photo-grid">${goshuin.map(itemTile)}</div>` : html`<p class="lede small">Chụp goshuin vừa nhận rồi bấm “Thêm goshuin”, AI đọc giúp tên chùa và ngày.</p>`}
    </section>
  </div>
  <button type="button" class="fab" data-act="add-place">${icon('plus')}<span>Địa điểm</span></button>`;

  return {
    title: 'Đã đến',
    tab: 'home',
    body,
    actions: {
      here: (el) => checkInHere(el),
      photo: () => addFromPhoto(),
      goshuin: () => openItemForm(null, { kind: 'goshuin' }),
      item: (el) => openItem(el.dataset.id),
      plan: (el) => addStops([el.dataset.key]),
      suggest: () => openAiSuggest({ request: 'Nơi đáng ghé tiếp theo', around: last.place.name, km: NEAR_KM }),
      'add-place': () => addPlace(),
    },
  };
}
