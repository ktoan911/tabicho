// Gợi ý tour nhiều ngày: xem thời tiết, tìm web, rồi nhờ AI xếp lịch từng ngày; lưu thành chuyến đi.

import { html, icon, joinText, attr } from '../dom.js';
import { byId } from '../models.js';
import { today, addDays, fmtDate, fmtDateLong, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { hasPos } from '../lib/geo.js';
import { prefName, PREFS } from '../data/prefectures.js';
import { ENTRY_TYPES } from '../lib/timeline.js';
import { buildIndex } from '../lib/stats.js';
import { tourQuestion, tourQueries, tourPrompt, tourResult } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { field, readForm, formError, toast, busy, rerender, scrollAfterRender, more } from './core.js';
import { needAi, askJson } from './ai-ui.js';
import { searchOn, webSearch, sourcesBlock, noSearch, getPass, weatherFor, weatherLines, prefSpot, placeSpot, locatePlaces } from './tools.js';

const nextSaturday = () => {
  let d = today();
  while (new Date(`${d}T12:00:00`).getDay() !== 6) d = addDays(d, 1);
  return d;
};

// Yêu cầu và kết quả gần nhất chỉ giữ trong phiên làm việc.
const state = { form: null, tour: null, found: null, weather: [], note: '', status: '' };

const setStatus = (s) => {
  state.status = s;
  const el = document.querySelector('[data-tour-status]');
  if (el) el.textContent = s;
};

/** Điểm xem thời tiết của nơi định đến: địa điểm trong sổ, hoặc tỉnh có tên trong ô nơi đến. */
function areaSpot(area) {
  const place = store.findPlaceByName(area);
  if (place) return placeSpot(place);
  const text = area.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const p = PREFS.find((x) => area.includes(x.ja) || area.includes(x.short) || text.includes(x.romaji.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()));
  return p ? prefSpot(p.code) : null;
}

async function makeTour(f) {
  const db = store.snapshot();
  const idx = buildIndex(db);
  const t = { ...f, days: Number(f.days), endDate: addDays(f.startDate, Number(f.days) - 1), pass: getPass(), avoidVisited: !f.again };
  Object.assign(state, { form: f, tour: null, found: null, weather: [], note: '' });

  const spot = f.area ? areaSpot(f.area) : null;
  setStatus(searchOn() ? 'Đang tìm web và xem thời tiết…' : 'Đang xem thời tiết…');
  const [weather, found] = await Promise.all([
    spot ? weatherFor(spot, t.startDate, t.endDate).then((w) => weatherLines(spot.label, w)).catch(() => []) : [],
    searchOn() ? webSearch({ question: tourQuestion(t), queries: tourQueries(t) }).catch((err) => {
      state.note = `Không tìm được trên web: ${err.message}`;
      return null;
    }) : null,
  ]);
  Object.assign(state, { weather, found });

  setStatus('AI đang xếp lịch từng ngày…');
  state.tour = tourResult(await askJson(tourPrompt({
    ...t, weather, research: found?.text || '',
    liked: db.places.filter((p) => p.rating >= 4).map((p) => p.name),
    visited: db.places.filter((p) => idx.visited(p.id)).map((p) => p.name),
    wishlist: db.places.filter((p) => p.wish || !idx.visited(p.id)).map((p) => ({ name: p.name, where: joinText([prefName(p.pref), p.city], ' ') })),
  })), t);
  if (!state.tour.days.length) {
    state.tour = null;
    throw new Error('AI chưa đưa ra được lịch trình. Thử ghi rõ nơi muốn đến hoặc sở thích.');
  }
}

function tourBlock() {
  const { tour, found, weather, note } = state;
  if (!tour) return '';
  const sum = tour.days.flatMap((d) => d.items).reduce((n, i) => n + (i.cost || 0), 0);
  const total = sum || tour.total;
  return html`<section class="stack result" data-tour aria-live="polite">
    <div class="section-head"><h2>${tour.title || 'Tour gợi ý'}</h2>${total ? html`<span class="num">khoảng ${fmtYen(total)}</span>` : ''}</div>
    ${tour.summary ? html`<p>${tour.summary}</p>` : ''}
    ${note ? html`<p class="notice">${note}</p>` : ''}
    ${weather.length ? html`<details class="group"><summary>Thời tiết đã dùng để xếp lịch</summary><ul class="bullets">${weather.map((w) => html`<li>${w}</li>`)}</ul></details>` : ''}
    <div class="list strip g-culture">${tour.days.map((d) => html`<p class="strip-day">${fmtDateLong(d.date)}${d.theme ? `: ${d.theme}` : ''}</p>
      ${d.weather ? html`<p class="strip-leg">${d.weather}</p>` : ''}
      ${d.items.map((s) => html`<div class="row strip-item" style="--c:var(--g-culture)">
        <span class="badge">${(byId(ENTRY_TYPES, s.type) || ENTRY_TYPES[1]).glyph}</span>
        <span class="row-main vstack">
          <span class="row-title">${s.name}${s.start ? html`<span class="reading">${joinText([s.start, s.end], '–')}</span>` : ''}</span>
          <span class="row-meta">${joinText([s.reading, s.type !== 'move' && s.pref ? prefName(s.pref) : '', s.cost ? `khoảng ${fmtYen(s.cost)}` : '', s.fromWishlist ? 'trong danh sách muốn đi' : ''], ' / ')}</span>
          ${s.what ? html`<span class="small">${s.what}</span>` : ''}
        </span>
      </div>`)}`)}</div>
    ${tour.tips.length ? html`<div class="notice"><strong>Mẹo tiết kiệm</strong><ul class="tips">${tour.tips.map((x) => html`<li>${x}</li>`)}</ul></div>` : ''}
    <button type="button" class="btn btn-primary btn-block" data-act="save">${icon('bag', 18)}<span>Lưu thành chuyến đi</span></button>
    ${sourcesBlock(found)}
    <p class="ai-note">${found ? 'AI xếp lịch từ kết quả tìm web.' : 'Tour này chưa được đối chiếu với thông tin trên web, chỉ dựa trên kiến thức chung của AI.'} Giờ tàu, giờ mở cửa và chi phí là ước lượng: hãy kiểm tra lại trước khi đi.</p>
  </section>`;
}

/** Lưu tour thành chuyến đi; nơi chưa có trong sổ được thêm vào danh sách muốn đi và tự đặt vị trí. */
async function saveTour() {
  const { tour, form } = state;
  const fresh = [];
  const timeline = [];
  for (const d of tour.days) {
    for (const s of d.items) {
      let place = ['visit', 'eat'].includes(s.type) ? store.findPlaceByName(s.name) : null;
      if (!place && s.type === 'visit') {
        place = await store.save('places', { name: s.name, reading: s.reading, category: s.category, pref: s.pref, city: s.city, wish: true, notes: s.what, tags: ['AI gợi ý'], goshuin: {}, lat: null, lng: null });
        fresh.push(place.id);
      }
      timeline.push({ id: store.uid(), date: d.date, type: s.type, title: s.name, placeId: place?.id || null, start: s.start, end: s.end, note: s.what, cost: s.cost, status: 'plan', alt: '' });
    }
  }
  const trip = await store.save('trips', { name: tour.title || `Đi chơi ${fmtDate(form.startDate)}`, startDate: form.startDate, endDate: addDays(form.startDate, Number(form.days) - 1), budget: form.budget || null, notes: joinText([tour.summary, ...tour.tips.map((x) => `• ${x}`)], '\n'), timeline });
  state.tour = null;
  location.hash = `#/trips/${trip.id}?tab=plan`;
  toast('Đã lưu thành chuyến đi. App đang đặt vị trí các nơi mới lên bản đồ.');
  locatePlaces(fresh).then(({ located, missed }) => {
    if (missed) toast(`${missed} trong ${located + missed} nơi mới chưa tìm được vị trí. Mở địa điểm để tự đặt trên bản đồ.`, { ms: 6000 });
  }).catch(() => {});
}

export function view() {
  const home = store.getMeta('home', null);
  const pass = getPass();
  const f = state.form || { startDate: nextSaturday(), days: 2, origin: pass?.from || (hasPos(home) && home.pref ? prefSpot(home.pref).label : ''), area: '', budget: null, wish: '', again: false };
  return {
    title: 'Gợi ý tour',
    tab: 'trips',
    back: '#/trips',
    body: html`<div class="stack-lg">
      ${searchOn() ? '' : noSearch()}
      <form class="form" data-submit="go" novalidate>
        ${field({ name: 'startDate', half: true, label: 'Đi từ ngày', type: 'date', value: f.startDate, required: true })}
        ${field({ name: 'days', half: true, label: 'Mấy ngày', type: 'select', value: f.days, numeric: true, options: [1, 2, 3, 4, 5, 6, 7].map((n) => [n, `${n} ngày`]) })}
        ${field({ name: 'area', label: 'Muốn đến', value: f.area, placeholder: 'Nikkō, Kyoto… bỏ trống để AI chọn' })}
        ${field({ name: 'wish', label: 'Bạn thích gì', type: 'textarea', rows: 2, value: f.wish, full: true, placeholder: 'Ví dụ: chùa yên tĩnh có goshuin, ngắm tuyết, ăn hải sản, không đi bộ nhiều' })}
        ${more('Nơi xuất phát, ngân sách', html`
        ${field({ name: 'origin', label: 'Xuất phát từ', value: f.origin, lang: 'ja', placeholder: '横浜' })}
        ${field({ name: 'budget', label: 'Ngân sách', type: 'number', value: f.budget, suffix: 'yên', min: 0, step: 1000, inputmode: 'numeric' })}
        <label class="check full"><input type="checkbox" name="again" data-kind="bool"${attr('checked', f.again)}><span>Có thể đi lại nơi đã đến</span></label>
        `, { id: 'tour-more' })}
        <div class="btn-row"><button type="submit" class="btn btn-primary grow"${attr('disabled', !!state.status)}>${icon('spark', 18)}<span>Lên tour</span></button></div>
        <p class="lede small full" data-tour-status aria-live="polite">${state.status}</p>
      </form>
      ${tourBlock()}
    </div>`,
    actions: {
      go: async (form) => {
        const v = readForm(form);
        if (!isYmd(v.startDate) || v.startDate < today()) return formError(form, 'Chọn ngày đi từ hôm nay trở đi.');
        if (!needAi() || state.status) return undefined;
        form.dataset.dirty = '';
        try {
          await busy(form.querySelector('[type=submit]'), () => makeTour(v));
          scrollAfterRender('[data-tour]');
        } finally {
          state.status = '';
          rerender();
        }
        return undefined;
      },
      save: (el) => busy(el, saveTour),
    },
  };
}
