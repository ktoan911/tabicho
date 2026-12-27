// Hai tab của trang chuyến đi: lịch trình theo giờ (kèm bản đồ, thời tiết) và chi phí.

import { html, icon, joinText, attr } from '../dom.js';
import { EXPENSE_TYPES, byId } from '../models.js';
import { today, fmtDate, fmtDateLong, addDays, diffDays, hmToMin, isYmd, fmtDuration } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { ENTRY_TYPES, BOOKING_TYPES, byDay, sortEntries, shiftFrom, lateness, warnings, sortBookings } from '../lib/timeline.js';
import { budgetState } from '../lib/money.js';
import { holidayOn } from '../lib/holidays.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, progressBar, rerender } from './core.js';
import { placeField, wirePlaceField } from './widgets.js';
import { quickCreatePlace } from './place-form.js';
import { mountRoute } from './planner.js';
import { weatherFor, placeSpot } from './tools.js';
import { forecastLine, climateLine } from '../lib/weather.js';
import { hasPos } from '../lib/geo.js';

const fresh = (trip) => store.get('trips', trip.id) || trip;
const patch = (trip, changes) => store.save('trips', { ...fresh(trip), ...changes });
const nowHm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const tripDays = (trip) => {
  const end = trip.endDate && trip.endDate >= trip.startDate ? trip.endDate : trip.startDate;
  return Array.from({ length: Math.min(60, diffDays(trip.startDate, end) + 1) }, (_, i) => addDays(trip.startDate, i));
};
const typeOf = (id) => byId(ENTRY_TYPES, id) || ENTRY_TYPES[1];
const lastTrainOf = (trip) => trip.lastTrain || store.all('stations').find((s) => s.home && s.lastTrain)?.lastTrain || '';

// ---------- Lịch trình theo giờ ----------

/** Thời tiết đã tải cho từng chuyến (chỉ giữ trong bộ nhớ). tripId → {days: Map ngày → dự báo kèm nơi, climate, label} */
const tripWeather = new Map();

/** Nơi xem thời tiết cho mỗi ngày: địa điểm đầu tiên có vị trí hoặc tỉnh; ngày không có thì theo ngày trước. */
function weatherSpots(trip) {
  const out = [];
  let last = null;
  for (const date of tripDays(trip)) {
    const e = (trip.timeline || []).find((x) => x.date === date && x.type !== 'move' && placeSpot(store.get('places', x.placeId)));
    last = e ? placeSpot(store.get('places', e.placeId)) : last;
    if (last && date >= today()) out.push({ date, spot: last });
  }
  return out;
}

async function loadTripWeather(trip) {
  const out = { days: new Map(), climate: null, label: '' };
  for (const { date, spot } of weatherSpots(trip)) {
    const w = await weatherFor(spot, date, date);
    if (w.list[0]) out.days.set(date, { ...w.list[0], where: spot.label });
    if (w.climate && !out.climate) Object.assign(out, { climate: w.climate, label: spot.label });
  }
  tripWeather.set(trip.id, out);
}

function openEntryForm(trip, entry = null, preset = {}) {
  const isNew = !entry;
  const days = tripDays(trip);
  const e = { type: 'visit', date: days.includes(today()) ? today() : days[0], status: 'plan', ...preset, ...(entry || {}) };
  return openSheet({
    title: isNew ? 'Thêm vào lịch trình' : 'Sửa mục lịch trình',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'type', label: 'Loại', type: 'select', value: e.type, options: ENTRY_TYPES.map((t) => [t.id, t.vi]) })}
      ${field({ name: 'date', label: 'Ngày', type: 'select', value: e.date, options: days.map((d) => [d, fmtDateLong(d)]) })}
      ${field({ name: 'title', label: 'Nội dung', value: e.title, full: true, placeholder: 'Ví dụ: Tàu Hikari đi Kyoto' })}
      ${placeField({ placeId: e.placeId, label: 'Địa điểm (không bắt buộc)' })}
      ${field({ name: 'start', label: 'Bắt đầu', type: 'time', value: e.start })}
      ${field({ name: 'end', label: 'Kết thúc', type: 'time', value: e.end })}
      ${field({ name: 'cost', label: 'Chi phí dự kiến', type: 'number', value: e.cost, suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
      ${field({ name: 'status', label: 'Trạng thái', type: 'select', value: e.status || 'plan', options: [['plan', 'Trong kế hoạch'], ['done', 'Đã xong'], ['skip', 'Chưa kịp ghé']] })}
      ${field({ name: 'alt', label: 'Phương án dự phòng', value: e.alt, full: true, placeholder: 'Nếu mưa hoặc đóng cửa thì đi đâu thay?' })}
      ${field({ name: 'note', label: 'Ghi chú', type: 'textarea', value: e.note, full: true, rows: 2 })}
      <details class="group full"${attr('open', !!(e.aStart || e.aEnd))}>
        <summary>Giờ thực tế</summary>
        <div class="form">
          ${field({ name: 'aStart', label: 'Bắt đầu thật', type: 'time', value: e.aStart })}
          ${field({ name: 'aEnd', label: 'Kết thúc thật', type: 'time', value: e.aEnd })}
        </div>
      </details>
      ${isNew ? '' : html`<div class="btn-row full">
        <button type="button" class="btn btn-sm" data-act="shift">${icon('clock', 18)}<span>Dời mục này và các mục sau</span></button>
        ${e.alt ? html`<button type="button" class="btn btn-sm" data-act="use-alt">Đổi sang phương án dự phòng</button>` : ''}
      </div>`}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu</button>
      </div>
    </form>`,
    onMount: (el) => {
      wirePlaceField(el, {
        createPlace: (name) => quickCreatePlace(name, { status: 'wish' }),
        onChange: (place) => {
          const title = el.querySelector('[name=title]');
          if (place && !title.value) title.value = place.name;
        },
      });
    },
    actions: {
      delete: async () => {
        await patch(trip, { timeline: (fresh(trip).timeline || []).filter((x) => x.id !== entry.id) });
        closeSheet({ deleted: true });
      },
      shift: async () => {
        const minutes = await askMinutes('Dời bao nhiêu phút?', 15, 'Số âm để kéo sớm lên. Mục đã xong không đổi.');
        if (!minutes) return;
        await patch(trip, { timeline: shiftFrom(fresh(trip).timeline || [], entry.id, minutes) });
        closeSheet({ shifted: true });
        toast(`Đã dời ${minutes > 0 ? 'muộn' : 'sớm'} ${Math.abs(minutes)} phút.`);
      },
      'use-alt': async () => {
        const list = (fresh(trip).timeline || []).map((x) => (x.id === entry.id ? { ...x, title: x.alt, alt: x.title, placeId: null } : x));
        await patch(trip, { timeline: list });
        closeSheet({ swapped: true });
        toast('Đã đổi sang phương án dự phòng.');
      },
      save: async (form) => {
        const f = readForm(form);
        const place = store.get('places', f.placeId);
        const title = f.title || place?.name || f.placeName || '';
        if (!title) {
          formError(form, 'Nhập nội dung hoặc chọn một địa điểm.');
          return;
        }
        if (f.start && f.end && hmToMin(f.end) < hmToMin(f.start)) {
          formError(form, 'Giờ kết thúc phải sau giờ bắt đầu.');
          return;
        }
        const rec = { ...(entry || {}), id: entry?.id || store.uid(), type: f.type, date: f.date, title, placeId: place?.id || null, start: f.start, end: f.end, cost: f.cost, status: f.status, alt: f.alt, note: f.note, aStart: f.aStart, aEnd: f.aEnd };
        const list = fresh(trip).timeline || [];
        await patch(trip, { timeline: isNew ? [...list, rec] : list.map((x) => (x.id === rec.id ? rec : x)) });
        form.dataset.dirty = '';
        closeSheet(rec);
      },
    },
  });
}

function askMinutes(title, value, hint = '') {
  return openSheet({
    title,
    body: html`<form class="form" data-submit="ok" novalidate>
      ${field({ name: 'minutes', label: 'Số phút', type: 'number', value, step: 5, full: true, hint, inputmode: 'numeric' })}
      <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Dời lịch</button></div>
    </form>`,
    actions: { ok: (form) => closeSheet(Math.round(readForm(form).minutes || 0)) },
  });
}

export function planTab(trip) {
  const list = trip.timeline || [];
  const days = byDay(list);
  const now = today();
  const placeOf = (id) => store.get('places', id);
  const lastTrain = lastTrainOf(trip);
  const late = lateness(list, now, hmToMin(nowHm()));
  const planned = list.reduce((n, e) => n + (Number(e.cost) || 0), 0);
  const weather = tripWeather.get(trip.id) || null;
  const canWeather = weatherSpots(trip).length > 0;
  const routeStops = [...new Map(sortEntries(list).filter((e) => e.type !== 'move' && hasPos(placeOf(e.placeId))).map((e) => [e.placeId, { ...placeOf(e.placeId), sub: joinText([fmtDate(e.date), e.start], ' '), href: `#/places/${e.placeId}` }])).values()];

  const row = (e, warn) => {
    const t = typeOf(e.type);
    const place = e.placeId ? placeOf(e.placeId) : null;
    const delay = e.start && e.aStart ? hmToMin(e.aStart) - hmToMin(e.start) : null;
    const real = e.aStart || e.aEnd ? `Thực tế ${joinText([e.aStart, e.aEnd], '–')}${delay ? ` (${delay > 0 ? 'trễ' : 'sớm'} ${fmtDuration(Math.abs(delay))})` : ''}` : '';
    return html`<div class="row strip-item${e.status === 'done' ? ' is-done' : e.status === 'skip' ? ' is-skip' : ''}" style="--c:var(--g-culture)">
      <span class="badge${e.status === 'done' ? ' done' : e.status === 'skip' ? ' off' : ''}">${t.glyph}</span>
      <span class="row-main vstack">
        <span class="row-title">${place ? html`<a href="#/places/${place.id}">${e.title}</a>` : e.title}${e.start ? html`<span class="reading">${joinText([e.start, e.end], '–')}</span>` : ''}</span>
        ${e.status === 'skip' ? html`<span class="row-meta"><span class="tag shu">chưa kịp ghé</span></span>` : ''}
        ${real ? html`<span class="row-meta">${real}</span>` : ''}
        ${e.note ? html`<span class="row-meta" style="white-space:pre-line">${e.note}</span>` : ''}
        ${e.alt ? html`<span class="row-meta">Dự phòng: ${e.alt}</span>` : ''}
        ${warn.map((w) => html`<span class="row-meta late">${w.text}</span>`)}
      </span>
      <span class="row-end">
        ${(!e.status || e.status === 'plan') && e.date <= now ? html`<button type="button" class="icon-btn" data-act="done" data-id="${e.id}" aria-label="Đánh dấu xong: ${e.title}">${icon('check', 20)}</button>` : ''}
        <button type="button" class="icon-btn" data-act="edit-entry" data-id="${e.id}" aria-label="Sửa: ${e.title}">${icon('edit', 18)}</button>
      </span>
    </div>`;
  };

  const body = html`<div class="stack-lg">
    <div class="btn-row">
      <button type="button" class="btn btn-primary grow" data-act="add-entry">${icon('plus', 18)}<span>Thêm mục</span></button>
      ${late ? html`<button type="button" class="btn grow" data-act="late">${icon('clock', 18)}<span>Tôi đang trễ ${late.minutes} phút</span></button>` : ''}
    </div>
    ${canWeather ? html`<p class="small"><button type="button" class="linklike" data-act="trip-weather">${weather ? 'Tải lại thời tiết' : 'Xem thời tiết các ngày đi, có tuyết không'}</button></p>` : ''}
    ${weather?.climate ? html`<p class="notice">${weather.label}, ${climateLine(weather.climate)}.</p>` : ''}
    ${days.length ? html`<div class="list strip g-culture">${days.map((day) => {
      const warn = warnings(day.entries, { placeOf, lastTrain });
      const hol = holidayOn(day.date);
      const wx = weather?.days.get(day.date);
      const backups = day.entries.filter((e) => e.alt && (!e.status || e.status === 'plan')).length;
      return html`<p class="strip-day">${fmtDateLong(day.date)}${hol ? html` <span class="tag">${hol.vi}</span>` : ''}${wx ? html` <span class="tag${wx.wet || wx.snow ? ' hot' : ''}">${forecastLine(wx)}</span>` : ''}</p>
        ${wx?.wet ? html`<p class="strip-leg late">${backups ? `${wx.snow ? 'Có tuyết' : 'Có thể mưa'}: ${backups} mục đã có phương án dự phòng.` : `${wx.snow ? 'Có tuyết' : 'Có thể mưa'}, mà ngày này chưa có phương án dự phòng nào.`}</p>` : ''}
        ${day.entries.map((e) => row(e, warn.filter((w) => w.id === e.id)))}`;
    })}</div>` : emptyState('Chưa có lịch trình', 'Xếp từng chặng theo giờ: đi tàu, tham quan, ăn, nghỉ. Trong chuyến đi bạn đánh dấu xong từng mục để so giờ dự kiến với giờ thật.')}
    ${list.length ? html`<p class="lede small">${joinText([`${list.filter((e) => e.status === 'done').length}/${list.length} mục đã xong`, planned ? `dự kiến chi ${fmtYen(planned)}` : '', lastTrain ? `chuyến tàu cuối ${lastTrain}` : ''], ' / ')}</p>` : ''}
    ${routeStops.length ? html`<section><div class="section-head"><h2>Trên bản đồ</h2><button type="button" class="linklike" data-act="to-planner">Sắp thứ tự đi</button></div><div class="map small" data-trip-map aria-label="Lịch trình trên bản đồ"></div></section>` : ''}
    ${bookingsBlock(trip)}
  </div>`;

  return {
    body,
    mount: (root) => mountRoute(root.querySelector('[data-trip-map]'), routeStops),
    actions: {
      'to-planner': async () => {
        const now0 = today();
        const day = days.find((x) => x.date >= now0) || days[0];
        const keys = [...new Set(day.entries.filter((e) => e.type !== 'move' && hasPos(placeOf(e.placeId))).map((e) => `p:${e.placeId}`))];
        await store.setMeta('planner', { ...(store.getMeta('planner', {}) || {}), name: trip.name, date: day.date, startTime: day.entries.find((e) => e.start)?.start || '09:00', stops: keys.map((key) => ({ key })) });
        location.hash = '#/planner';
        toast(`Đã đưa ${keys.length} điểm của ngày ${fmtDate(day.date)} sang Thứ tự đi.`);
      },
      'add-entry': () => openEntryForm(trip, null, { start: (trip.timeline || []).length ? '' : '09:00' }),
      'trip-weather': async (el) => {
        el.disabled = true;
        try {
          await loadTripWeather(fresh(trip));
        } finally {
          el.disabled = false;
        }
        rerender();
      },
      'edit-entry': (el) => openEntryForm(trip, (fresh(trip).timeline || []).find((e) => e.id === el.dataset.id)),
      done: async (el) => {
        const cur = fresh(trip);
        const entry = (cur.timeline || []).find((e) => e.id === el.dataset.id);
        if (!entry) return;
        const isToday = entry.date === today();
        const next = { ...entry, status: 'done', aStart: entry.aStart || (isToday ? entry.start || nowHm() : entry.start || ''), aEnd: entry.aEnd || (isToday ? nowHm() : entry.end || '') };
        await patch(trip, { timeline: cur.timeline.map((e) => (e.id === entry.id ? next : e)) });
        const place = entry.placeId ? store.get('places', entry.placeId) : null;
        const already = place && store.all('visits').some((v) => v.placeId === place.id && v.date === entry.date);
        if (place && entry.type === 'visit' && !already) {
          const visit = await store.addVisit(place.id, { date: entry.date, time: next.aStart || entry.start || '', tripId: trip.id });
          toast(`Đã xong và ghi lượt ghé ${place.name}.`, { action: { label: 'Bỏ lượt ghé', run: () => store.remove('visits', visit.id) } });
        } else {
          toast('Đã đánh dấu xong.');
        }
      },
      late: async () => {
        const cur = fresh(trip);
        const l = lateness(cur.timeline || [], today(), hmToMin(nowHm()));
        if (!l) return;
        const minutes = await askMinutes('Dời các mục còn lại của hôm nay', l.minutes, `Theo lịch, “${l.entry.title}” bắt đầu lúc ${l.entry.start}.`);
        if (!minutes) return;
        const before = cur.timeline;
        await patch(trip, { timeline: shiftFrom(before, l.entry.id, minutes) });
        toast(`Đã dời lịch ${minutes} phút.`, { action: { label: 'Hoàn tác', run: () => patch(trip, { timeline: before }) } });
      },
    },
  };
}

// Vé và chỗ đặt đã lưu từ bản trước: vẫn hiện để không mất mã đặt chỗ.
const BOOKING_EXPENSE = { train: 'transport', flight: 'transport', bus: 'transport', hotel: 'stay', ticket: 'ticket', other: 'other' };

function bookingsBlock(trip) {
  const list = sortBookings(trip.bookings || []);
  if (!list.length) return '';
  return html`<section><div class="section-head"><h2>Vé và chỗ đã đặt</h2></div>
    <ul class="list">${list.map((b) => html`<li class="row"><span class="badge">${(byId(BOOKING_TYPES, b.type) || BOOKING_TYPES.at(-1)).glyph}</span>
      <span class="row-main"><span class="row-title">${b.title}</span><span class="row-meta">${joinText([joinText([b.date ? fmtDate(b.date) : '', b.time], ' '), b.code ? `mã ${b.code}` : '', b.booked ? '' : 'chưa đặt', b.note], ' / ')}</span></span>
      <span class="row-end num">${b.price ? fmtYen(b.price) : ''}</span></li>`)}</ul></section>`;
}

// ---------- Chi phí: ngân sách, dự kiến và thực tế ----------

export function budgetBlock(spent, budget, label = 'Ngân sách') {
  const b = budgetState(spent, budget);
  if (b.level === 'none') return '';
  return html`<div class="budget budget-${b.level}">
    <div class="progress-line">${progressBar(Math.min(b.spent, b.budget), b.budget, label)}<span class="num">${b.pct}%</span></div>
    <p class="small">${label}: đã chi <strong>${fmtYen(b.spent)}</strong> trên ${fmtYen(b.budget)}.
      ${b.level === 'over' ? html`<strong class="late">Vượt ${fmtYen(-b.left)}.</strong>` : b.level === 'warn' ? html`<strong>Chỉ còn ${fmtYen(b.left)}.</strong>` : `Còn ${fmtYen(b.left)}.`}</p>
  </div>`;
}

/**
 * @param {object} trip
 * @param {{expenses: object[], total: number, onSite: number, spent: number}} d
 * @param {{openExpense: (expense?: object, preset?: object) => void}} hooks
 */
export function costTab(trip, d, hooks) {
  const planned = (trip.bookings || []).reduce((n, b) => n + (Number(b.price) || 0), 0) + (trip.timeline || []).reduce((n, e) => n + (Number(e.cost) || 0), 0);
  const days = tripDays(trip).length;
  const byType = EXPENSE_TYPES.map((t) => ({ ...t, value: d.expenses.filter((e) => (e.type || 'other') === t.id).reduce((n, e) => n + (Number(e.amount) || 0), 0) + (t.id === 'ticket' ? d.onSite : 0) })).filter((t) => t.value > 0);
  const max = Math.max(1, ...byType.map((t) => t.value));
  const unbilled = (trip.bookings || []).filter((b) => Number(b.price) > 0 && !b.expenseId);

  const body = html`<div class="stack-lg">
    <section class="stack">
      <div class="stat-grid">
        <div class="stat"><div class="v num">${d.total ? fmtYen(d.total) : '¥0'}</div><div class="l">Đã chi</div></div>
        <div class="stat"><div class="v num">${planned ? fmtYen(planned) : 'Chưa có'}</div><div class="l">Dự kiến (vé, lịch trình)</div></div>
        <div class="stat"><div class="v num">${trip.budget ? fmtYen(trip.budget) : 'Chưa đặt'}</div><div class="l">Ngân sách</div></div>
        <div class="stat"><div class="v num">${d.total ? fmtYen(Math.round(d.total / days)) : '¥0'}</div><div class="l">Trung bình mỗi ngày</div></div>
      </div>
      ${budgetBlock(d.total, trip.budget, 'Ngân sách chuyến đi')}
      ${planned && d.total ? html`<p class="lede small">${d.total > planned ? `Thực chi cao hơn dự kiến ${fmtYen(d.total - planned)}.` : `Thực chi thấp hơn dự kiến ${fmtYen(planned - d.total)}.`}</p>` : ''}
      ${trip.budget ? '' : html`<p class="lede small">Đặt ngân sách trong phần sửa chuyến đi để được báo khi sắp vượt.</p>`}
    </section>

    <section>
      <div class="section-head"><h2>Khoản chi</h2><button type="button" class="linklike" data-act="add-expense">Thêm khoản chi</button></div>
      ${byType.length ? html`<div class="chart"><div class="hbars">${byType.map((t) => html`<span class="name">${t.vi}</span><span class="track"><span class="bar" style="width:${Math.round((t.value / max) * 100)}%"></span></span><span class="v num">${fmtYen(t.value)}</span>`)}</div></div>` : ''}
      ${d.expenses.length || d.onSite ? html`<ul class="list" style="margin-top:10px">
        ${d.expenses.map((e) => html`<li><button type="button" class="row" data-act="edit-expense" data-id="${e.id}">
          <span class="row-main"><span class="row-title">${e.note || byId(EXPENSE_TYPES, e.type)?.vi || 'Khoản chi'}</span>
          <span class="row-meta">${joinText([byId(EXPENSE_TYPES, e.type)?.vi, fmtDate(e.date)], ' / ')}</span></span>
          <span class="row-end num">${fmtYen(e.amount)}</span>
        </button></li>`)}
        ${d.onSite ? html`<li class="row"><span class="row-main"><span class="row-title">Chi tại các điểm tham quan</span><span class="row-meta">Cộng từ các lượt ghé</span></span><span class="row-end num">${fmtYen(d.onSite)}</span></li>` : ''}
      </ul>` : html`<p class="lede small">Chưa ghi khoản chi nào.</p>`}
      ${unbilled.length ? html`<p class="notice" style="margin-top:10px">${unbilled.length} vé đã lưu chưa tính vào khoản chi. <button type="button" class="linklike" data-act="bill">Đưa vào khoản chi</button></p>` : ''}
    </section>
  </div>`;

  return {
    body,
    actions: {
      'add-expense': () => hooks.openExpense(),
      'edit-expense': (el) => hooks.openExpense(store.get('expenses', el.dataset.id)),
      bill: async () => {
        const cur = fresh(trip);
        const entries = [];
        const bookings = (cur.bookings || []).map((b) => {
          if (!(Number(b.price) > 0) || b.expenseId) return b;
          const id = store.uid();
          entries.push(['expenses', { id, tripId: trip.id, amount: Math.round(b.price), type: BOOKING_EXPENSE[b.type] || 'other', date: isYmd(b.date) ? b.date : trip.startDate, note: b.title }]);
          return { ...b, expenseId: id };
        });
        if (!entries.length) return;
        await store.saveMany([...entries, ['trips', { ...cur, bookings }]]);
        toast(`Đã đưa ${entries.length} vé vào khoản chi.`);
      },
    },
  };
}

/** Xác nhận rồi đưa các điểm chưa kịp ghé (có gắn địa điểm) vào danh sách muốn đi. */
export async function wishSkipped(trip) {
  const ids = [...new Set((fresh(trip).timeline || []).filter((e) => e.status === 'skip' && e.placeId).map((e) => e.placeId))];
  const places = ids.map((id) => store.get('places', id)).filter((p) => p && !p.wish);
  if (!places.length) {
    toast('Các điểm này đã nằm trong danh sách muốn đi, hoặc chưa gắn địa điểm.');
    return;
  }
  if (!(await confirmDialog(`Đưa ${places.length} nơi chưa kịp ghé vào danh sách muốn đi?`, { ok: 'Đưa vào' }))) return;
  await store.saveMany(places.map((p) => ['places', { ...p, wish: true }]));
  toast(`Đã thêm ${places.length} nơi vào danh sách muốn đi.`);
}
