// Lên kế hoạch: gợi ý nơi chưa đi ở gần, và xếp lộ trình một ngày có tính giờ nhận goshuin.

import { html, raw, icon, joinText } from '../dom.js';
import { TRAVEL_MODES, category } from '../models.js';
import { prefShortJa } from '../data/prefectures.js';
import { today, hmToMin, minToHm, fmtDuration, fmtDate } from '../lib/dates.js';
import { hasPos, fmtDistance, sortByDistance } from '../lib/geo.js';
import { schedule, optimize, gmapsDirectionsUrl, DETOUR } from '../lib/planner.js';
import { allRoutes, findRoute, stationPos, nearbyStations, routeProgress } from '../lib/routes.js';
import { buildIndex } from '../lib/stats.js';
import { suggestPrompt, suggestResult } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, toast, busy, confirmDialog, emptyState, rerender, currentPosition, reportError } from './core.js';
import { catBadge, pickPlace } from './widgets.js';
import { needAi, askJson, aiButton } from './ai-ui.js';

const DEFAULT_PLAN = { name: '', date: today(), startTime: '09:00', mode: 'walk', startKind: 'first', startPos: null, returnToStart: false, stops: [] };
const getPlan = () => ({ ...DEFAULT_PLAN, ...(store.getMeta('planner', {}) || {}) });
const setPlan = (patch) => store.setMeta('planner', { ...getPlan(), ...patch });
const overrides = () => store.getMeta('stationLoc', {});

/** Biến một mục trong kế hoạch ({key, stay}) thành điểm dừng có toạ độ và giờ mở/đóng. */
function resolveStop(entry) {
  const [type, a, b] = entry.key.split(':');
  if (type === 'p') {
    const p = store.get('places', a);
    if (!p) return null;
    const g = p.goshuin || {};
    return {
      id: entry.key, name: p.name, sub: joinText([category(p.category).vi, prefShortJa(p.pref)], ' / '), category: p.category, href: `#/places/${p.id}`,
      lat: p.lat, lng: p.lng, stay: entry.stay ?? p.stayMin ?? 30, open: hmToMin(g.open), close: hmToMin(g.close), hours: g.open || g.close ? `goshuin ${g.open || '?'}–${g.close || '?'}` : '',
    };
  }
  if (type === 's') {
    const route = findRoute(a, store.all('routes'));
    const s = route?.stations.find((x) => x.no === Number(b));
    if (!s) return null;
    const pos = stationPos(route.id, s, overrides());
    return {
      id: entry.key, name: `${route.numbered ? `#${s.no} ` : ''}${s.name}`, sub: route.name, category: route.kind === 'shrine' ? 'shrine' : 'temple', href: `#/temple/routes/${route.id}`,
      lat: pos?.lat ?? null, lng: pos?.lng ?? null, stay: entry.stay ?? 30, open: null, close: null, hours: '',
    };
  }
  return null;
}

async function addStops(keys) {
  const plan = getPlan();
  const have = new Set(plan.stops.map((s) => s.key));
  const fresh = keys.filter((k) => !have.has(k));
  if (!fresh.length) {
    toast('Điểm này đã có trong lộ trình.');
    return;
  }
  await setPlan({ stops: [...plan.stops, ...fresh.map((key) => ({ key }))] });
  toast(`Đã thêm ${fresh.length} điểm vào lộ trình.`, { action: { label: 'Mở lộ trình', run: () => { location.hash = '#/planner'; } } });
}

// ---------- AI gợi ý điểm đến ----------

export function openAiSuggest(defaultRequest = '') {
  if (!needAi()) return Promise.resolve();
  const db = store.snapshot();
  const idx = buildIndex(db);
  return openSheet({
    title: 'Nhờ AI gợi ý điểm đến',
    tall: true,
    body: html`<div class="stack">
      <form class="stack" data-submit="ask" novalidate>
        ${field({ name: 'request', label: 'Bạn muốn đi đâu, thích gì?', type: 'textarea', rows: 3, value: defaultRequest, full: true, placeholder: 'Ví dụ: một ngày ở Nara, thích chùa yên tĩnh và có goshuin đẹp' })}
        <button type="submit" class="btn btn-primary">${icon('spark', 18)}<span>Gợi ý</span></button>
      </form>
      <div data-out class="stack"></div>
      <p class="ai-note">AI gợi ý từ kiến thức chung và không tra cứu web: hãy tự kiểm tra giờ mở cửa và địa chỉ. Tên những nơi bạn đã đi được gửi kèm để AI không gợi ý trùng.</p>
    </div>`,
    actions: {
      ask: async (form) => {
        const { request } = readForm(form);
        if (!request) return;
        const out = form.closest('.sheet').querySelector('[data-out]');
        await busy(form.querySelector('button'), async () => {
          const ideas = suggestResult(await askJson(suggestPrompt({
            request,
            visited: db.places.filter((p) => idx.visited(p.id)).map((p) => p.name),
            wishlist: db.places.filter((p) => !idx.visited(p.id)).map((p) => p.name),
            liked: db.places.filter((p) => p.rating >= 4).map((p) => p.name),
          })));
          out._ideas = ideas;
          out.innerHTML = ideas.length
            ? html`<ul class="list">${ideas.map((i, n) => html`<li class="row">
                ${catBadge(i.category, { visited: false })}
                <span class="row-main"><span class="row-title">${i.name}${i.reading ? html`<span class="reading">${i.reading}</span>` : ''}</span>
                <span class="row-meta">${joinText([prefShortJa(i.pref), i.city, i.stay ? `khoảng ${i.stay} phút` : ''], ' / ')}</span>
                <span class="small">${i.why}</span></span>
                <span class="row-end"><button type="button" class="btn btn-sm" data-act="wish" data-i="${n}">Muốn đi</button></span>
              </li>`)}</ul>`.s
            : '<p class="lede">AI không đưa ra được gợi ý nào. Thử mô tả cụ thể hơn.</p>';
        });
      },
      wish: async (el) => {
        const idea = el.closest('[data-out]')._ideas?.[Number(el.dataset.i)];
        if (!idea) return;
        if (store.findPlaceByName(idea.name)) {
          toast('Nơi này đã có trong sổ.');
          return;
        }
        await store.save('places', { name: idea.name, reading: idea.reading, category: idea.category, pref: idea.pref, city: idea.city, wish: true, stayMin: idea.stay, notes: idea.why ? `AI gợi ý: ${idea.why}` : '', tags: ['AI gợi ý'], goshuin: {}, lat: null, lng: null });
        el.disabled = true;
        el.textContent = 'Đã thêm';
        toast('Đã thêm vào danh sách muốn đi. Mở địa điểm để đặt vị trí trên bản đồ.');
      },
    },
  });
}

// ---------- Gợi ý gần đây ----------

const near = { center: null, label: '', km: 5, onlyStarted: false };
const RADII = [1, 3, 5, 10, 30, 100];

export function nearbyView() {
  const db = store.snapshot();
  const idx = buildIndex(db);
  const home = store.getMeta('home', null);
  const routes = allRoutes(db.routes);
  const anyStarted = routes.some((r) => routeProgress(r, db.progress).count > 0);
  let places = [];
  let stations = [];
  if (near.center) {
    places = sortByDistance(db.places.filter((p) => p.wish || !idx.visited(p.id)), near.center).filter((x) => x.km <= near.km);
    stations = nearbyStations(routes, db.progress, overrides(), near.center, near.km, { onlyStarted: near.onlyStarted && anyStarted }).slice(0, 60);
  }
  const noPosWish = db.places.filter((p) => (p.wish || !idx.visited(p.id)) && !hasPos(p)).length;

  return {
    title: 'Gợi ý gần đây',
    tab: 'more',
    back: '#/more',
    body: html`<div class="stack-lg">
      <div class="plate pad stack">
        <p>${near.center ? html`Quanh <strong>${near.label}</strong>, bán kính ${near.km} km.` : 'Chọn điểm làm tâm để tìm nơi chưa đi ở xung quanh.'}</p>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-act="here">${icon('locate', 18)}<span>Vị trí hiện tại</span></button>
          ${hasPos(home) ? html`<button type="button" class="btn btn-sm" data-act="home">${icon('home', 18)}<span>${home.label || 'Nhà'}</span></button>` : ''}
          <button type="button" class="btn btn-sm" data-act="place">${icon('pin', 18)}<span>Quanh một địa điểm</span></button>
        </div>
        <div class="filters">
          <select aria-label="Bán kính" data-change="km">${RADII.map((r) => html`<option value="${r}"${near.km === r ? raw(' selected') : ''}>Trong ${r} km</option>`)}</select>
          ${anyStarted ? html`<select aria-label="Tuyến hành hương" data-change="started">
            <option value="0"${near.onlyStarted ? '' : raw(' selected')}>Mọi tuyến hành hương</option><option value="1"${near.onlyStarted ? raw(' selected') : ''}>Chỉ tuyến đang đi</option></select>` : ''}
        </div>
      </div>

      ${near.center ? html`
        <section>
          <div class="section-head"><h2>Nơi muốn đi (${places.length})</h2></div>
          ${places.length ? html`<ul class="list">${places.map(({ item, km }) => html`<li class="row">
            ${catBadge(item.category, { visited: idx.visited(item.id) })}
            <a class="row-main" href="#/places/${item.id}" style="text-decoration:none"><span class="row-title" style="display:block">${item.name}</span><span class="row-meta">${joinText([`cách ${fmtDistance(km)}`, category(item.category).vi], ' / ')}</span></a>
            <span class="row-end"><button type="button" class="btn btn-sm" data-act="plan" data-key="p:${item.id}">${icon('plus', 16)}<span>Lộ trình</span></button></span>
          </li>`)}</ul>` : html`<p class="lede small">Không có nơi muốn đi nào trong bán kính này.${noPosWish ? ` ${noPosWish} nơi muốn đi chưa đặt vị trí nên không tính được khoảng cách.` : ''}</p>`}
        </section>
        <section>
          <div class="section-head"><h2>Điểm hành hương chưa đi (${stations.length})</h2></div>
          ${stations.length ? html`<ul class="list">${stations.map((s) => html`<li class="row">
            <span class="badge g-faith">${s.route.numbered ? s.station.no : '巡'}</span>
            <a class="row-main" href="#/temple/routes/${s.route.id}" style="text-decoration:none"><span class="row-title" style="display:block">${s.station.name}</span><span class="row-meta">${joinText([`cách ${fmtDistance(s.km)}`, s.route.name], ' / ')}</span></a>
            <span class="row-end"><button type="button" class="btn btn-sm" data-act="plan" data-key="s:${s.route.id}:${s.station.no}">${icon('plus', 16)}<span>Lộ trình</span></button></span>
          </li>`)}</ul>` : html`<p class="lede small">Không có điểm hành hương nào còn thiếu trong bán kính này.</p>`}
        </section>` : ''}

      <section class="stack">
        <div class="section-head"><h2>Chưa biết đi đâu?</h2></div>
        ${aiButton('ai', 'Nhờ AI gợi ý điểm đến', { cls: 'btn btn-block' })}
        <a class="btn btn-block" href="#/planner">${icon('route', 18)}<span>Mở lộ trình đang xếp (${getPlan().stops.length} điểm)</span></a>
      </section>
    </div>`,
    actions: {
      here: async (el) => {
        await busy(el, async () => {
          near.center = await currentPosition();
          near.label = 'vị trí hiện tại';
        });
        rerender();
      },
      home: () => {
        near.center = { lat: home.lat, lng: home.lng };
        near.label = home.label || 'nhà';
        rerender();
      },
      place: async () => {
        const res = await pickPlace({ allowFreeText: false, allowCreate: false, title: 'Quanh địa điểm nào?', filter: hasPos });
        const p = store.get('places', res?.placeId);
        if (!p) return;
        near.center = { lat: p.lat, lng: p.lng };
        near.label = p.name;
        rerender();
      },
      km: (el) => {
        near.km = Number(el.value);
        rerender();
      },
      started: (el) => {
        near.onlyStarted = el.value === '1';
        rerender();
      },
      plan: (el) => addStops([el.dataset.key]),
      ai: () => openAiSuggest(near.center && near.label !== 'vị trí hiện tại' ? `Gợi ý nơi nên đi gần ${near.label}` : ''),
    },
  };
}

// ---------- Xếp lộ trình ----------

function startPoint(plan) {
  if (plan.startKind === 'home') {
    const home = store.getMeta('home', null);
    return hasPos(home) ? { lat: home.lat, lng: home.lng, label: home.label || 'Nhà' } : null;
  }
  if ((plan.startKind === 'here' || plan.startKind === 'place') && hasPos(plan.startPos)) return plan.startPos;
  return null;
}

export function view() {
  const plan = getPlan();
  const home = store.getMeta('home', null);
  const resolved = plan.stops.map((e) => ({ entry: e, stop: resolveStop(e) }));
  const usable = resolved.filter((r) => r.stop && hasPos(r.stop)).map((r) => r.stop);
  const start = startPoint(plan);
  const startMin = hmToMin(plan.startTime) ?? 540;
  const opts = { start, startMin, mode: plan.mode, returnToStart: plan.returnToStart && !!start };
  const result = usable.length ? schedule(usable, opts) : null;
  const saved = store.all('plans').slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const mode = TRAVEL_MODES.find((m) => m.id === plan.mode) || TRAVEL_MODES[0];
  const maps = usable.length ? gmapsDirectionsUrl(usable, opts) : { url: '' };
  const rowOf = new Map((result?.rows || []).map((r) => [r.stop.id, r]));
  const startOptions = [['first', 'Bắt đầu tại điểm đầu tiên'], ...(hasPos(home) ? [['home', `Từ ${home.label || 'nhà'}`]] : []),
    ['here', plan.startKind === 'here' && hasPos(plan.startPos) ? 'Từ vị trí hiện tại (đã lấy)' : 'Từ vị trí hiện tại'],
    ['place', plan.startKind === 'place' && plan.startPos?.label ? `Từ ${plan.startPos.label}` : 'Từ một địa điểm…']];

  const body = html`<div class="stack-lg">
    <div class="plate pad">
      <form class="form" data-change="settings">
        ${field({ name: 'date', label: 'Ngày đi', type: 'date', value: plan.date })}
        ${field({ name: 'startTime', label: 'Giờ xuất phát', type: 'time', value: plan.startTime })}
        ${field({ name: 'mode', label: 'Di chuyển bằng', type: 'select', value: plan.mode, options: TRAVEL_MODES.map((m) => [m.id, m.vi]) })}
        ${field({ name: 'startKind', label: 'Xuất phát', type: 'select', value: plan.startKind, options: startOptions })}
        ${field({ name: 'returnToStart', label: 'Quay về điểm xuất phát', type: 'checkbox', value: plan.returnToStart, full: true })}
      </form>
    </div>

    <section>
      <div class="section-head"><h2>Các điểm dừng (${plan.stops.length})</h2>${plan.stops.length ? html`<button type="button" class="linklike" data-act="clear">Xoá hết</button>` : ''}</div>
      ${resolved.length ? html`<ol class="list strip">
        ${start ? html`<li class="row strip-item" style="--c:var(--line-strong)"><span class="badge off">${icon('flag', 18)}</span><span class="row-main"><span class="row-title">${start.label || 'Điểm xuất phát'}</span><span class="row-meta">Xuất phát ${plan.startTime}</span></span></li>` : ''}
        ${resolved.map(({ entry, stop }, i) => {
          if (!stop) return html`<li class="row strip-item pending"><span class="badge off">?</span><span class="row-main"><span class="row-title">Điểm đã bị xoá</span></span><span class="row-end"><button type="button" class="icon-btn" data-act="remove" data-key="${entry.key}" aria-label="Bỏ khỏi lộ trình">${icon('x', 18)}</button></span></li>`;
          const r = rowOf.get(stop.id);
          const meta = r ? joinText([
            r.travel > 0.5 ? `đi ${fmtDuration(r.travel)}` : '',
            `đến ${minToHm(r.arrive)}`, r.wait > 0.5 ? `chờ mở cửa ${fmtDuration(r.wait)}` : '', `rời ${minToHm(r.depart)}`,
          ], ' / ') : 'Chưa đặt vị trí nên không xếp được vào lịch';
          return html`<li class="row strip-item${r ? '' : ' pending'}" style="--c:var(--g-${category(stop.category).group})">
            <span class="badge g-${category(stop.category).group}${r ? '' : ' off'}">${r ? usable.indexOf(stop) + 1 : '–'}</span>
            <span class="row-main vstack">
              <a class="row-title" href="${stop.href}" style="text-decoration:none">${stop.name}</a>
              <span class="row-meta">${meta}</span>
              ${stop.hours ? html`<span class="row-meta">${stop.hours}</span>` : ''}
              ${r?.late ? html`<span class="late">Đến lúc ${minToHm(r.begin)}, trễ ${fmtDuration(r.lateBy)} so với giờ nhận goshuin.</span>` : ''}
              <span class="loc-line">
                <label class="small muted" for="stay-${i}">Ở lại</label>
                <input id="stay-${i}" type="number" min="0" max="600" step="5" inputmode="numeric" value="${stop.stay}" data-change="stay" data-key="${entry.key}" style="width:84px;min-height:36px;padding:4px 8px" aria-label="Số phút ở lại ${stop.name}">
                <span class="small muted">phút</span>
              </span>
            </span>
            <span class="row-end" style="flex-direction:row">
              <button type="button" class="icon-btn" data-act="up" data-key="${entry.key}" aria-label="Đưa ${stop.name} lên trước"${i === 0 ? raw(' disabled') : ''}>${icon('up', 18)}</button>
              <button type="button" class="icon-btn" data-act="down" data-key="${entry.key}" aria-label="Đưa ${stop.name} ra sau"${i === resolved.length - 1 ? raw(' disabled') : ''}>${icon('down', 18)}</button>
              <button type="button" class="icon-btn" data-act="remove" data-key="${entry.key}" aria-label="Bỏ ${stop.name} khỏi lộ trình">${icon('x', 18)}</button>
            </span>
          </li>`;
        })}
        ${result && opts.returnToStart ? html`<li class="row strip-item" style="--c:var(--line-strong)"><span class="badge off">${icon('flag', 18)}</span><span class="row-main"><span class="row-title">Về ${start.label || 'điểm xuất phát'}</span><span class="row-meta">đi ${fmtDuration(result.back)} / đến ${minToHm(result.endMin)}</span></span></li>` : ''}
      </ol>` : emptyState('Chưa có điểm dừng nào', 'Thêm những nơi bạn định ghé trong ngày, rồi để app sắp thứ tự.')}
      <div class="btn-row" style="margin-top:12px">
        <button type="button" class="btn grow" data-act="add">${icon('plus', 18)}<span>Thêm điểm</span></button>
        <button type="button" class="btn btn-primary grow" data-act="optimize"${usable.length < 2 ? raw(' disabled') : ''}>${icon('route', 18)}<span>Sắp thứ tự tốt nhất</span></button>
      </div>
    </section>

    ${result ? html`<section class="plate pad stack">
      <p><strong>${fmtDuration(result.totalMin)}</strong> cho ${usable.length} điểm, kết thúc khoảng <strong>${minToHm(result.endMin)}</strong>.
        Riêng di chuyển ${fmtDuration(result.travelMin)} (${mode.vi.toLowerCase()})${result.waitMin > 0.5 ? `, chờ mở cửa ${fmtDuration(result.waitMin)}` : ''}.</p>
      ${result.lateCount ? html`<p class="late">${result.lateCount} điểm sẽ đến sau giờ nhận goshuin. Thử xuất phát sớm hơn, bớt điểm hoặc bấm “Sắp thứ tự tốt nhất”.</p>` : ''}
      <p class="hint">Thời gian di chuyển là ước tính từ khoảng cách đường chim bay nhân ${DETOUR} và tốc độ trung bình (${mode.kmh} km/h), không phải chỉ đường thật. Hãy kiểm tra lại bằng bản đồ.</p>
      <div class="btn-row">
        ${maps.url ? html`<a class="btn grow" href="${maps.url}" target="_blank" rel="noopener noreferrer">${icon('nav', 18)}<span>Mở chỉ đường Google Maps</span></a>` : ''}
        <button type="button" class="btn grow" data-act="save">${icon('download', 18)}<span>Lưu lộ trình này</span></button>
      </div>
      ${maps.truncated ? html`<p class="hint">Google Maps chỉ nhận tối đa 9 điểm trung gian nên đường dẫn bỏ bớt các điểm cuối.</p>` : ''}
    </section>` : ''}

    ${saved.length ? html`<section>
      <div class="section-head"><h2>Lộ trình đã lưu</h2></div>
      <ul class="list">${saved.map((p) => html`<li class="row">
        <button type="button" class="row-main linklike" style="text-decoration:none;text-align:left" data-act="load" data-id="${p.id}">
          <span class="row-title" style="display:block">${p.name}</span><span class="row-meta" style="display:block;font-weight:400">${joinText([p.date ? fmtDate(p.date) : '', `${p.stops?.length || 0} điểm`], ' / ')}</span></button>
        <span class="row-end"><button type="button" class="icon-btn" data-act="del-plan" data-id="${p.id}" aria-label="Xoá lộ trình ${p.name}">${icon('trash', 18)}</button></span>
      </li>`)}</ul>
    </section>` : ''}
  </div>`;

  const move = async (key, delta) => {
    const stops = getPlan().stops.slice();
    const i = stops.findIndex((s) => s.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= stops.length) return;
    [stops[i], stops[j]] = [stops[j], stops[i]];
    await setPlan({ stops });
  };

  return {
    title: 'Xếp lộ trình',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      settings: async (form, e) => {
        if (e.target.dataset.change && e.target.dataset.change !== 'settings') return;
        const f = readForm(form);
        const patch = { date: f.date, startTime: f.startTime || '09:00', mode: f.mode, startKind: f.startKind, returnToStart: !!f.returnToStart };
        if (f.startKind === 'here' && !(plan.startKind === 'here' && hasPos(plan.startPos))) {
          try {
            const pos = await currentPosition();
            patch.startPos = { lat: pos.lat, lng: pos.lng, label: 'Vị trí hiện tại' };
          } catch (err) {
            reportError(err);
            patch.startKind = 'first';
          }
        } else if (f.startKind === 'place' && e.target.name === 'startKind') {
          const res = await pickPlace({ allowFreeText: false, allowCreate: false, title: 'Xuất phát từ đâu?', filter: hasPos });
          const p = store.get('places', res?.placeId);
          if (p) patch.startPos = { lat: p.lat, lng: p.lng, label: p.name };
          else patch.startKind = plan.startKind === 'place' ? 'place' : 'first';
        }
        await setPlan(patch);
      },
      stay: async (el) => {
        const v = Math.max(0, Math.min(600, Math.round(Number(el.value) || 0)));
        await setPlan({ stops: getPlan().stops.map((s) => (s.key === el.dataset.key ? { ...s, stay: v } : s)) });
      },
      up: (el) => move(el.dataset.key, -1),
      down: (el) => move(el.dataset.key, 1),
      remove: async (el) => setPlan({ stops: getPlan().stops.filter((s) => s.key !== el.dataset.key) }),
      clear: async () => {
        if (await confirmDialog('Bỏ hết các điểm khỏi lộ trình đang xếp?', { ok: 'Xoá hết', danger: true })) await setPlan({ stops: [], name: '' });
      },
      add: async () => {
        const res = await pickPlace({ allowFreeText: false, allowCreate: false, title: 'Thêm điểm vào lộ trình' });
        if (!res?.placeId) return;
        const p = store.get('places', res.placeId);
        if (!hasPos(p)) toast('Nơi này chưa đặt vị trí trên bản đồ nên chưa xếp được vào lịch. Mở địa điểm để đặt vị trí.', { ms: 6000 });
        const cur = getPlan();
        if (cur.stops.some((s) => s.key === `p:${p.id}`)) toast('Điểm này đã có trong lộ trình.');
        else await setPlan({ stops: [...cur.stops, { key: `p:${p.id}` }] });
      },
      optimize: async () => {
        const best = optimize(usable, opts);
        const order = best.order.map((s) => s.id);
        const cur = getPlan().stops;
        const rest = cur.filter((s) => !order.includes(s.key));
        await setPlan({ stops: [...order.map((key) => cur.find((s) => s.key === key)), ...rest] });
        const saving = result.totalMin - best.plan.totalMin;
        toast(best.plan.lateCount
          ? `Đã sắp lại, nhưng vẫn còn ${best.plan.lateCount} điểm trễ giờ nhận goshuin.`
          : saving > 1 ? `Đã sắp lại, ngắn hơn ${fmtDuration(saving)}.` : 'Thứ tự hiện tại đã là tốt nhất.');
      },
      save: async () => {
        const name = await openSheet({
          title: 'Lưu lộ trình',
          body: html`<form class="form" data-submit="ok" novalidate>
            ${field({ name: 'name', label: 'Tên lộ trình', value: plan.name || `Lộ trình ${fmtDate(plan.date || today())}`, required: true, full: true })}
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button></div>
          </form>`,
          actions: { ok: (form) => closeSheet(readForm(form).name) },
        });
        if (!name) return;
        const existing = saved.find((p) => p.name === name);
        await store.save('plans', { ...(existing || {}), ...getPlan(), name });
        await setPlan({ name });
        toast('Đã lưu lộ trình.');
      },
      load: async (el) => {
        const p = store.get('plans', el.dataset.id);
        if (!p) return;
        const rest = Object.fromEntries(Object.entries(p).filter(([k]) => !['id', 'createdAt', 'updatedAt'].includes(k)));
        await store.setMeta('planner', { ...DEFAULT_PLAN, ...rest });
        window.scrollTo(0, 0);
        toast(`Đã mở “${p.name}”.`);
      },
      'del-plan': async (el) => {
        const p = store.get('plans', el.dataset.id);
        if (p && await confirmDialog(`Xoá lộ trình đã lưu “${p.name}”?`, { ok: 'Xoá', danger: true })) await store.remove('plans', p.id);
      },
    },
  };
}

