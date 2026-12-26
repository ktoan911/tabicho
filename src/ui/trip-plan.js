// Các tab mở rộng của trang chuyến đi: lịch trình theo giờ, chuẩn bị (checklist, vé), chi phí (ngân sách, chia tiền).

import { html, icon, joinText, attr } from '../dom.js';
import { EXPENSE_TYPES, byId } from '../models.js';
import { today, fmtDate, fmtDateLong, addDays, diffDays, hmToMin, isYmd, fmtDuration } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { ENTRY_TYPES, BOOKING_TYPES, CHECKLISTS, byDay, shiftFrom, lateness, warnings, checklistProgress, mergeChecklist, sortBookings } from '../lib/timeline.js';
import { budgetState, settle, compareOptions } from '../lib/money.js';
import { crowdLevel } from '../lib/seasons.js';
import { holidayOn } from '../lib/holidays.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, chooseDialog, emptyState, progressBar, copyText, rerender } from './core.js';
import { placeField, wirePlaceField } from './widgets.js';
import { quickCreatePlace } from './place-form.js';
import { forecastFor } from './tools-view.js';
import { hasPos } from '../lib/geo.js';

export const ME = 'Tôi';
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
export const membersOf = (trip) => [ME, ...(trip.members || []).filter((m) => m && m !== ME)];
const typeOf = (id) => byId(ENTRY_TYPES, id) || ENTRY_TYPES[1];
const lastTrainOf = (trip) => trip.lastTrain || store.all('stations').find((s) => s.home && s.lastTrain)?.lastTrain || '';

// ---------- Lịch trình theo giờ ----------

/** Dự báo đã tải cho từng chuyến (chỉ giữ trong bộ nhớ). tripId → {spot, list} */
const tripWeather = new Map();

/** Nơi lấy dự báo cho chuyến: địa điểm đầu tiên có toạ độ trong lịch trình, nếu không có thì là nhà. */
function weatherSpot(trip) {
  for (const e of trip.timeline || []) {
    const p = e.placeId ? store.get('places', e.placeId) : null;
    if (hasPos(p)) return { lat: p.lat, lng: p.lng, label: p.name };
  }
  const home = store.getMeta('home', null);
  return hasPos(home) ? { lat: home.lat, lng: home.lng, label: home.label || 'Nhà' } : null;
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
  const spot = weatherSpot(trip);
  // Dự báo chỉ có cho 7 ngày tới, nên chỉ mời xem khi chuyến đi đã gần.
  const weatherUseful = !!spot && days.some((d) => d.date >= now && diffDays(now, d.date) <= 6);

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
    ${weatherUseful ? html`<p class="small">${weather ? `Thời tiết lấy tại ${weather.spot.label} (Open-Meteo).` : ''} <button type="button" class="linklike" data-act="trip-weather">${weather ? 'Tải lại dự báo' : 'Xem thời tiết các ngày đi'}</button></p>` : ''}
    ${days.length ? html`<div class="list strip g-culture">${days.map((day) => {
      const warn = warnings(day.entries, { placeOf, lastTrain });
      const crowd = crowdLevel(day.date);
      const hol = holidayOn(day.date);
      const wx = weather?.list.find((f) => f.date === day.date);
      const backups = day.entries.filter((e) => e.alt && (!e.status || e.status === 'plan')).length;
      return html`<p class="strip-day">${fmtDateLong(day.date)}${hol ? html` <span class="tag">${hol.vi}</span>` : ''}${crowd.level >= 3 ? html` <span class="tag shu">dự đoán ${crowd.label.toLowerCase()}</span>` : ''}${wx ? html` <span class="tag${wx.wet ? ' hot' : ''}">${wx.label}${wx.tmax != null ? `, ${Math.round(wx.tmin)}–${Math.round(wx.tmax)}°C` : ''}${wx.pop != null ? `, mưa ${Math.round(wx.pop)}%` : ''}</span>` : ''}</p>
        ${wx?.wet ? html`<p class="strip-leg late">${backups ? `Có thể mưa: ${backups} mục đã có phương án dự phòng.` : 'Có thể mưa, mà ngày này chưa có phương án dự phòng nào.'}</p>` : ''}
        ${day.entries.map((e) => row(e, warn.filter((w) => w.id === e.id)))}`;
    })}</div>` : emptyState('Chưa có lịch trình', 'Xếp từng chặng theo giờ: đi tàu, tham quan, ăn, nghỉ. Trong chuyến đi bạn đánh dấu xong từng mục để so giờ dự kiến với giờ thật.')}
    ${list.length ? html`<p class="lede small">${joinText([`${list.filter((e) => e.status === 'done').length}/${list.length} mục đã xong`, planned ? `dự kiến chi ${fmtYen(planned)}` : '', lastTrain ? `chuyến tàu cuối ${lastTrain}` : ''], ' / ')}</p>` : ''}
  </div>`;

  return {
    body,
    actions: {
      'add-entry': () => openEntryForm(trip, null, { start: (trip.timeline || []).length ? '' : '09:00' }),
      'trip-weather': async (el) => {
        el.disabled = true;
        try {
          tripWeather.set(trip.id, { spot, list: await forecastFor(spot) });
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

// ---------- Chuẩn bị: checklist, vé và đặt chỗ ----------

const BOOKING_EXPENSE = { train: 'transport', flight: 'transport', bus: 'transport', hotel: 'stay', ticket: 'ticket', other: 'other' };

/** Giữ lịch nhắc "đặt trước ngày…" khớp với trạng thái của vé. */
async function syncBookingReminder(trip, booking) {
  const want = !booking.booked && isYmd(booking.bookBy);
  if (want) {
    const saved = await store.save('reminders', { ...(store.get('reminders', booking.reminderId) || {}), title: `Đặt: ${booking.title}`, kind: 'booking', repeat: 'none', startDate: booking.bookBy, endDate: booking.bookBy, leadDays: 7, notes: `Cho chuyến ${trip.name}` });
    return saved.id;
  }
  if (booking.reminderId && store.get('reminders', booking.reminderId)) await store.remove('reminders', booking.reminderId);
  return null;
}

function openBookingForm(trip, booking = null) {
  const isNew = !booking;
  const b = { type: 'train', booked: true, date: trip.startDate, ...(booking || {}) };
  return openSheet({
    title: isNew ? 'Thêm vé hoặc đặt chỗ' : 'Sửa vé, đặt chỗ',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'type', label: 'Loại', type: 'select', value: b.type, options: BOOKING_TYPES.map((t) => [t.id, t.vi]) })}
      ${field({ name: 'title', label: 'Tên', value: b.title, required: true, placeholder: 'Nozomi 215, khách sạn…' })}
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: b.date })}
      ${field({ name: 'time', label: 'Giờ', type: 'time', value: b.time })}
      ${field({ name: 'endDate', label: 'Đến ngày (trả phòng)', type: 'date', value: b.endDate })}
      ${field({ name: 'price', label: 'Giá', type: 'number', value: b.price, suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
      ${field({ name: 'code', label: 'Mã đặt chỗ, số ghế', value: b.code, full: true })}
      ${field({ name: 'booked', label: 'Đã đặt xong', type: 'checkbox', value: b.booked, full: true })}
      ${field({ name: 'bookBy', label: 'Cần đặt trước ngày', type: 'date', value: b.bookBy, hint: 'Nếu chưa đặt, app tạo lịch nhắc cho ngày này.' })}
      ${field({ name: 'note', label: 'Ghi chú', type: 'textarea', value: b.note, full: true, rows: 2 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        await syncBookingReminder(trip, { ...booking, booked: true });
        await patch(trip, { bookings: (fresh(trip).bookings || []).filter((x) => x.id !== booking.id) });
        closeSheet({ deleted: true });
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.title) {
          formError(form, 'Cần có tên vé hoặc chỗ đặt.');
          return;
        }
        const rec = { ...(booking || {}), id: booking?.id || store.uid(), ...f };
        rec.reminderId = await syncBookingReminder(trip, rec);
        const list = fresh(trip).bookings || [];
        await patch(trip, { bookings: isNew ? [...list, rec] : list.map((x) => (x.id === rec.id ? rec : x)) });
        form.dataset.dirty = '';
        closeSheet(rec);
        if (rec.reminderId) toast(`Đã tạo lịch nhắc đặt trước ngày ${fmtDate(rec.bookBy)}.`);
      },
    },
  });
}

export function prepTab(trip) {
  const checklist = trip.checklist || [];
  const prog = checklistProgress(checklist);
  const bookings = sortBookings(trip.bookings || []);
  const bookingTotal = bookings.reduce((n, b) => n + (Number(b.price) || 0), 0);
  const daysTo = diffDays(today(), trip.startDate);

  const body = html`<div class="stack-lg">
    <section>
      <div class="section-head"><h2>Checklist chuẩn bị</h2>${prog.total ? html`<span class="num">${prog.done}/${prog.total}</span>` : ''}</div>
      ${prog.total ? html`${progressBar(prog.done, prog.total, 'Tiến độ chuẩn bị')}
        ${daysTo >= 0 && daysTo <= 3 && prog.left ? html`<p class="notice" style="margin-top:10px">Còn ${prog.left} việc chưa xong, ${daysTo === 0 ? 'hôm nay khởi hành' : `còn ${daysTo} ngày nữa khởi hành`}.</p>` : ''}
        <ul class="list todo" style="margin-top:10px">${checklist.map((i) => html`<li class="row">
          <label class="check grow"><input type="checkbox" data-change="toggle" data-id="${i.id}"${attr('checked', i.done)}><span${i.done ? html` class="struck"` : ''}>${i.text}</span></label>
          <button type="button" class="icon-btn" data-act="del-item" data-id="${i.id}" aria-label="Xoá: ${i.text}">${icon('x', 18)}</button>
        </li>`)}</ul>` : html`<p class="lede small">Chưa có việc nào. Thêm từng việc, hoặc lấy một danh sách mẫu theo loại chuyến đi.</p>`}
      <form class="inline-add" data-submit="add-item" novalidate>
        <input type="text" name="text" placeholder="Thêm việc cần chuẩn bị" aria-label="Việc cần chuẩn bị" autocomplete="off">
        <button type="submit" class="btn">Thêm</button>
      </form>
      <div class="btn-row" style="margin-top:10px"><button type="button" class="btn btn-sm" data-act="template">${icon('list', 18)}<span>Lấy danh sách mẫu</span></button></div>
    </section>

    <section>
      <div class="section-head"><h2>Vé và đặt chỗ</h2>${bookingTotal ? html`<span class="num">${fmtYen(bookingTotal)}</span>` : ''}</div>
      ${bookings.length ? html`<ul class="list">${bookings.map((b) => {
        const t = byId(BOOKING_TYPES, b.type) || BOOKING_TYPES[BOOKING_TYPES.length - 1];
        const due = !b.booked && isYmd(b.bookBy) ? diffDays(today(), b.bookBy) : null;
        return html`<li><button type="button" class="row" data-act="edit-booking" data-id="${b.id}">
          <span class="badge${b.booked ? '' : ' wish'}">${t.glyph}</span>
          <span class="row-main"><span class="row-title">${b.title}</span>
          <span class="row-meta">${joinText([t.vi, joinText([b.date ? fmtDate(b.date) : '', b.time], ' '), b.code ? `mã ${b.code}` : ''], ' / ')}</span>
          ${b.booked ? '' : html`<span class="row-meta${due != null && due <= 7 ? ' late' : ''}">Chưa đặt${due != null ? (due < 0 ? `, đã quá hạn ${-due} ngày` : `, cần đặt trước ${fmtDate(b.bookBy)}`) : ''}</span>`}</span>
          <span class="row-end num">${b.price ? fmtYen(b.price) : ''}</span>
        </button></li>`;
      })}</ul>` : html`<p class="lede small">Lưu vé tàu, vé máy bay, đặt phòng và vé tham quan ở đây để lúc cần mở ra là thấy mã đặt chỗ.</p>`}
      <div class="btn-row" style="margin-top:10px"><button type="button" class="btn" data-act="add-booking">${icon('plus', 18)}<span>Thêm vé hoặc đặt chỗ</span></button></div>
    </section>
  </div>`;

  return {
    body,
    actions: {
      toggle: (el) => patch(trip, { checklist: (fresh(trip).checklist || []).map((i) => (i.id === el.dataset.id ? { ...i, done: el.checked } : i)) }),
      'del-item': (el) => patch(trip, { checklist: (fresh(trip).checklist || []).filter((i) => i.id !== el.dataset.id) }),
      'add-item': async (form) => {
        const text = form.elements.text.value.trim();
        if (!text) return;
        await patch(trip, { checklist: [...(fresh(trip).checklist || []), { id: store.uid(), text, done: false }] });
      },
      template: async () => {
        const id = await chooseDialog('Danh sách mẫu', CHECKLISTS.map((c) => ({ id: c.id, label: c.name, hint: `${c.items.length} việc` })));
        const tpl = CHECKLISTS.find((c) => c.id === id);
        if (!tpl) return;
        const before = fresh(trip).checklist || [];
        const after = mergeChecklist(before, tpl, store.uid);
        await patch(trip, { checklist: after });
        toast(`Đã thêm ${after.length - before.length} việc từ mẫu “${tpl.name}”.`);
      },
      'add-booking': () => openBookingForm(trip),
      'edit-booking': (el) => openBookingForm(trip, (fresh(trip).bookings || []).find((b) => b.id === el.dataset.id)),
    },
  };
}

// ---------- Chi phí: ngân sách, dự kiến và thực tế, chia tiền, so sánh phương án ----------

export function budgetBlock(spent, budget, label = 'Ngân sách') {
  const b = budgetState(spent, budget);
  if (b.level === 'none') return '';
  return html`<div class="budget budget-${b.level}">
    <div class="progress-line">${progressBar(Math.min(b.spent, b.budget), b.budget, label)}<span class="num">${b.pct}%</span></div>
    <p class="small">${label}: đã chi <strong>${fmtYen(b.spent)}</strong> trên ${fmtYen(b.budget)}.
      ${b.level === 'over' ? html`<strong class="late">Vượt ${fmtYen(-b.left)}.</strong>` : b.level === 'warn' ? html`<strong>Chỉ còn ${fmtYen(b.left)}.</strong>` : `Còn ${fmtYen(b.left)}.`}</p>
  </div>`;
}

function openOptionForm(trip, option = null) {
  const isNew = !option;
  const o = option || {};
  return openSheet({
    title: isNew ? 'Thêm phương án di chuyển' : 'Sửa phương án',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Phương án', value: o.name, required: true, full: true, placeholder: 'Shinkansen, xe buýt đêm, tàu thường…' })}
      ${field({ name: 'cost', label: 'Chi phí', type: 'number', value: o.cost, suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
      ${field({ name: 'minutes', label: 'Thời gian', type: 'number', value: o.minutes, suffix: 'phút', min: 0, step: 5, inputmode: 'numeric' })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">Xoá</button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Lưu</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        await patch(trip, { options: (fresh(trip).options || []).filter((x) => x.id !== option.id) });
        closeSheet(true);
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Đặt tên cho phương án.');
          return;
        }
        const rec = { id: option?.id || store.uid(), name: f.name, cost: f.cost || 0, minutes: f.minutes || 0 };
        const list = fresh(trip).options || [];
        await patch(trip, { options: isNew ? [...list, rec] : list.map((x) => (x.id === rec.id ? rec : x)) });
        form.dataset.dirty = '';
        closeSheet(rec);
      },
    },
  });
}

/**
 * @param {object} trip
 * @param {{expenses: object[], total: number, onSite: number, spent: number}} d
 * @param {{openExpense: (expense?: object, preset?: object) => void}} hooks
 */
export function costTab(trip, d, hooks) {
  const members = membersOf(trip);
  const planned = (trip.bookings || []).reduce((n, b) => n + (Number(b.price) || 0), 0) + (trip.timeline || []).reduce((n, e) => n + (Number(e.cost) || 0), 0);
  const days = tripDays(trip).length;
  const byType = EXPENSE_TYPES.map((t) => ({ ...t, value: d.expenses.filter((e) => (e.type || 'other') === t.id).reduce((n, e) => n + (Number(e.amount) || 0), 0) + (t.id === 'ticket' ? d.onSite : 0) })).filter((t) => t.value > 0);
  const max = Math.max(1, ...byType.map((t) => t.value));
  const split = members.length > 1 ? settle(d.expenses, members) : null;
  const options = compareOptions(trip.options || []);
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
          <span class="row-meta">${joinText([byId(EXPENSE_TYPES, e.type)?.vi, fmtDate(e.date), members.length > 1 ? `${e.paidBy || ME} trả` : ''], ' / ')}</span></span>
          <span class="row-end num">${fmtYen(e.amount)}</span>
        </button></li>`)}
        ${d.onSite ? html`<li class="row"><span class="row-main"><span class="row-title">Chi tại các điểm tham quan</span><span class="row-meta">Cộng từ các lượt ghé</span></span><span class="row-end num">${fmtYen(d.onSite)}</span></li>` : ''}
      </ul>` : html`<p class="lede small">Chưa ghi khoản chi nào.</p>`}
      ${unbilled.length ? html`<p class="notice" style="margin-top:10px">${unbilled.length} vé đã lưu chưa tính vào khoản chi. <button type="button" class="linklike" data-act="bill">Đưa vào khoản chi</button></p>` : ''}
    </section>

    ${split ? html`<section>
      <div class="section-head"><h2>Chia tiền</h2><span class="num">${fmtYen(split.total)}</span></div>
      <ul class="list">${split.members.map((m) => html`<li class="row">
        <span class="row-main"><span class="row-title">${m}</span><span class="row-meta">Đã trả ${fmtYen(split.paid[m]) || '¥0'}, phần mình ${fmtYen(split.share[m]) || '¥0'}</span></span>
        <span class="row-end num${split.balance[m] < 0 ? ' late' : ''}">${split.balance[m] === 0 ? 'đủ' : `${split.balance[m] > 0 ? '+' : '−'}${fmtYen(Math.abs(split.balance[m]))}`}</span>
      </li>`)}</ul>
      ${split.transfers.length ? html`<div class="plate pad stack" style="margin-top:10px">
        ${split.transfers.map((t) => html`<p><strong>${t.from}</strong> chuyển cho <strong>${t.to}</strong> <span class="num">${fmtYen(t.amount)}</span></p>`)}
        <div class="btn-row"><button type="button" class="btn btn-sm" data-act="copy-split">${icon('share', 18)}<span>Chép để gửi cho nhóm</span></button></div>
      </div>` : html`<p class="lede small" style="margin-top:10px">${split.total ? 'Mọi người đã cân bằng.' : 'Ghi khoản chi và chọn người trả để tính ai cần chuyển cho ai.'}</p>`}
      <p class="lede small">Chi tại các điểm tham quan không nằm trong phần chia tiền.</p>
    </section>` : html`<p class="lede small">Đi cùng bạn bè? Thêm tên họ trong phần sửa chuyến đi để chia tiền.</p>`}

    <section>
      <div class="section-head"><h2>So sánh cách di chuyển</h2><button type="button" class="linklike" data-act="add-option">Thêm phương án</button></div>
      ${options.length ? html`<ul class="list">${options.map((o) => html`<li><button type="button" class="row" data-act="edit-option" data-id="${o.id}">
        <span class="row-main"><span class="row-title">${o.name} ${o.cheapest ? html`<span class="tag hot">rẻ nhất</span>` : ''} ${o.fastest ? html`<span class="tag">nhanh nhất</span>` : ''}</span>
        <span class="row-meta">${joinText([o.minutes ? fmtDuration(o.minutes) : '', o.extra > 0 ? `đắt hơn ${fmtYen(o.extra)}` : '', o.savedMin > 0 ? `nhanh hơn ${fmtDuration(o.savedMin)}` : '', o.yenPerHourSaved ? `${fmtYen(o.yenPerHourSaved)} cho mỗi giờ tiết kiệm` : ''], ' / ')}</span></span>
        <span class="row-end num">${fmtYen(o.cost) || '¥0'}</span>
      </button></li>`)}</ul>` : html`<p class="lede small">Ghi giá và thời gian của từng cách đi (shinkansen, xe buýt đêm, tàu thường) để thấy trả thêm bao nhiêu cho mỗi giờ tiết kiệm.</p>`}
    </section>
  </div>`;

  return {
    body,
    actions: {
      'add-expense': () => hooks.openExpense(),
      'edit-expense': (el) => hooks.openExpense(store.get('expenses', el.dataset.id)),
      'add-option': () => openOptionForm(trip),
      'edit-option': (el) => openOptionForm(trip, (fresh(trip).options || []).find((o) => o.id === el.dataset.id)),
      bill: async () => {
        const cur = fresh(trip);
        const entries = [];
        const bookings = (cur.bookings || []).map((b) => {
          if (!(Number(b.price) > 0) || b.expenseId) return b;
          const id = store.uid();
          entries.push(['expenses', { id, tripId: trip.id, amount: Math.round(b.price), type: BOOKING_EXPENSE[b.type] || 'other', date: isYmd(b.date) ? b.date : trip.startDate, note: b.title, paidBy: ME }]);
          return { ...b, expenseId: id };
        });
        if (!entries.length) return;
        await store.saveMany([...entries, ['trips', { ...cur, bookings }]]);
        toast(`Đã đưa ${entries.length} vé vào khoản chi.`);
      },
      'copy-split': async () => {
        const text = [`Chia tiền chuyến ${trip.name} (tổng ${fmtYen(split.total)})`, ...split.transfers.map((t) => `${t.from} → ${t.to}: ${fmtYen(t.amount)}`)].join('\n');
        toast((await copyText(text)) ? 'Đã chép. Dán vào nhóm chat của bạn.' : 'Không chép được. Hãy thử lại.');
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
