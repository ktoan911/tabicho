// Thời tiết các vùng định đi: 16 ngày tới (có tuyết hay không), ngày xa hơn thì xem các năm trước.

import { html, icon, joinText } from '../dom.js';
import { today, addDays, fmtDate, fmtDateLong, isYmd } from '../lib/dates.js';
import { fmtCm, FORECAST_DAYS } from '../lib/weather.js';
import { hasPos } from '../lib/geo.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, rerender, reportError } from './core.js';
import { prefOptions, pickPlace } from './widgets.js';
import { weatherFor, placeSpot, prefSpot } from './tools.js';

const results = new Map(); // khoá nơi + khoảng ngày → {list, climate} hoặc {error}

/** Các nơi cần xem: chuyến sắp tới, tỉnh có nơi muốn đi, và nơi người dùng tự thêm. */
function spots() {
  const now = today();
  const out = [];
  const seen = new Set();
  const add = (s) => {
    const key = s && `${s.lat.toFixed(1)},${s.lng.toFixed(1)}|${s.from}`;
    if (!s || seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  for (const t of store.all('trips').filter((x) => (x.endDate || x.startDate) >= now).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 4)) {
    const from = t.startDate > now ? t.startDate : now;
    for (const e of t.timeline || []) {
      const s = e.type !== 'move' && placeSpot(store.get('places', e.placeId));
      if (s) add({ ...s, from, to: t.endDate || t.startDate, why: `Chuyến ${t.name}` });
    }
  }
  for (const s of store.getMeta('wxSpots', [])) add({ ...s, from: isYmd(s.from) && s.from > now ? s.from : now, to: isYmd(s.to) && s.to >= now ? s.to : addDays(now, 6), why: 'Bạn thêm', own: s.id });
  const visited = new Set(store.all('visits').map((v) => v.placeId));
  const wish = [...new Set(store.all('places').filter((p) => p.pref && (p.wish || !visited.has(p.id))).map((p) => p.pref))];
  for (const code of wish.filter((c) => !out.some((s) => s.label === prefSpot(c).label)).slice(0, 4)) add({ ...prefSpot(code), from: now, to: addDays(now, 6), why: 'Có nơi bạn muốn đi' });
  return out;
}

const keyOf = (s) => `${s.lat.toFixed(3)},${s.lng.toFixed(3)}|${s.from}|${s.to}|${today()}`;

function verdict({ list, climate }) {
  const snow = list.filter((f) => f.snow > 0);
  const wet = list.filter((f) => f.wet && !(f.snow > 0));
  const cold = list.filter((f) => f.tmin != null && f.tmin <= 0);
  const days = (xs) => xs.slice(0, 4).map((f) => fmtDate(f.date).slice(0, 5)).join(', ') + (xs.length > 4 ? '…' : '');
  return [
    list.length ? (snow.length ? `Có tuyết: ${days(snow)}, tổng khoảng ${fmtCm(snow.reduce((n, f) => n + f.snow, 0))}.` : 'Không có tuyết trong những ngày này.') : '',
    wet.length ? `Có mưa: ${days(wet)}.` : '',
    cold.length ? 'Có lúc dưới 0°C, đường có thể đóng băng.' : '',
    climate ? `${list.length ? 'Phần ngày xa hơn' : 'Còn quá xa để dự báo'}: ${climate.years} năm trước cùng dịp nhiệt độ từ ${climate.tmin} đến ${climate.tmax}°C, ${climate.snowPct ? `${climate.snowPct}% số ngày có tuyết, ngày nhiều nhất ${fmtCm(climate.snowMax)}` : 'không có tuyết'}, ${climate.rainPct}% số ngày có mưa hoặc tuyết.` : '',
  ].filter(Boolean);
}

function card(s) {
  const r = results.get(keyOf(s));
  return html`<section class="plate pad stack wx-card">
    <div class="section-head"><h2>${s.label}</h2>${s.own ? html`<button type="button" class="linklike small" data-act="del" data-id="${s.own}">Bỏ</button>` : ''}</div>
    <p class="lede small">${joinText([s.why, s.from === s.to ? fmtDate(s.from) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`], ' / ')}</p>
    ${!r ? html`<p class="lede small">Đang tải…</p>` : r.error ? html`<p class="notice">${r.error}</p>` : html`
      <div${r.list.some((f) => f.snow > 0) ? html` class="notice"` : ''}>${verdict(r).map((x) => html`<p>${x}</p>`)}</div>
      ${r.list.length ? html`<ul class="wx" aria-label="Dự báo từng ngày ở ${s.label}">${r.list.map((f) => html`<li class="${f.snow > 0 ? 'snow' : f.wet ? 'wet' : ''}" aria-label="${fmtDateLong(f.date)}: ${f.label}">
        <span>${fmtDate(f.date).slice(0, 5)}</span><b>${f.glyph}</b>
        <span class="num">${f.tmax != null ? `${Math.round(f.tmax)}°` : ''}<small>${f.tmin != null ? ` ${Math.round(f.tmin)}°` : ''}</small></span>
        <small>${f.snow > 0 ? `tuyết ${fmtCm(f.snow)}` : f.pop != null ? `mưa ${Math.round(f.pop)}%` : ''}</small></li>`)}</ul>` : ''}`}
  </section>`;
}

function openSpotForm() {
  let place = null;
  const now = today();
  return openSheet({
    title: 'Thêm vùng cần xem',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'pref', label: 'Tỉnh', type: 'select', options: prefOptions(), numeric: true, full: true })}
      <div class="field full"><span class="label">Hoặc một địa điểm trong sổ</span><div class="place-pick"><span class="chosen none" data-name>Chưa chọn</span><button type="button" class="btn" data-act="pick">Chọn</button></div></div>
      ${field({ name: 'from', label: 'Từ ngày', type: 'date', value: now })}
      ${field({ name: 'to', label: 'Đến ngày', type: 'date', value: addDays(now, 6) })}
      <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Xem thời tiết</button></div>
    </form>`,
    actions: {
      pick: async (el) => {
        const res = await pickPlace({ allowFreeText: false, allowCreate: false, filter: (p) => hasPos(p) || p.pref });
        place = store.get('places', res?.placeId);
        if (!place) return;
        const out = el.parentElement.querySelector('[data-name]');
        out.textContent = place.name;
        out.classList.remove('none');
      },
      save: (form) => {
        const f = readForm(form);
        const spot = place ? placeSpot(place) : prefSpot(f.pref);
        if (!spot) return formError(form, 'Chọn một tỉnh hoặc một địa điểm.');
        if (!isYmd(f.from) || !isYmd(f.to) || f.to < f.from || f.from < now) return formError(form, 'Chọn khoảng ngày từ hôm nay trở đi.');
        form.dataset.dirty = '';
        return closeSheet({ id: store.uid(), ...spot, from: f.from, to: f.to > addDays(f.from, 30) ? addDays(f.from, 30) : f.to });
      },
    },
  });
}

export function view() {
  const list = spots();
  return {
    title: 'Thời tiết',
    tab: 'trips',
    back: '#/trips',
    body: html`<div class="stack-lg">
      ${list.map(card)}
      ${list.length ? '' : html`<p class="lede">Thêm vùng bạn định đi để xem có mưa, có tuyết hay không.</p>`}
      <div class="btn-row">
        <button type="button" class="btn btn-primary grow" data-act="add">${icon('plus', 18)}<span>Thêm vùng</span></button>
        ${list.length ? html`<button type="button" class="btn grow" data-act="reload">Tải lại</button>` : ''}
      </div>
      <p class="hint">Dự báo cho ${FORECAST_DAYS} ngày tới, lấy từ Open-Meteo. Càng xa càng kém chính xác. Ngày xa hơn thì app cho xem thời tiết cùng dịp ba năm trước.</p>
    </div>`,
    actions: {
      add: async () => {
        const s = await openSpotForm();
        if (s) await store.setMeta('wxSpots', [...store.getMeta('wxSpots', []), s]);
      },
      del: (el) => store.setMeta('wxSpots', store.getMeta('wxSpots', []).filter((s) => s.id !== el.dataset.id)),
      reload: (el) => busy(el, async () => {
        results.clear();
        toast('Đang tải lại dự báo.');
        rerender();
      }),
    },
    mount: () => {
      const todo = list.filter((s) => !results.has(keyOf(s)));
      if (!todo.length) return null;
      let alive = true;
      Promise.all(todo.map(async (s) => {
        const key = keyOf(s);
        try {
          results.set(key, await weatherFor(s, s.from, s.to));
        } catch (err) {
          if (alive) results.set(key, { error: err?.message || 'Không tải được thời tiết.' });
        }
      })).then(() => alive && rerender()).catch(reportError);
      return () => { alive = false; };
    },
  };
}
