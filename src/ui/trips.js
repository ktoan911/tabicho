// Chuyến đi: gom các lượt ghé theo ngày, khoản chi, nhật ký, chia sẻ.

import { html, icon, joinText } from '../dom.js';
import { EXPENSE_TYPES, byId, category } from '../models.js';
import { today, fmtDate, fmtDateLong, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { groupByDay, tripRange, tripLength, tripText, tripHtml } from '../lib/share.js';
import { diaryPrompt, receiptPrompt, receiptResult } from '../lib/ai-prompts.js';
import { importImage, toDataUrl } from '../lib/image.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog, chooseDialog, emptyState, photoImg, viewPhoto, saveFile, copyText } from './core.js';
import { catBadge, pickPlace } from './widgets.js';
import { openVisitForm, quickCreatePlace } from './place-form.js';
import { aiButton, needAi, askText, askJson } from './ai-ui.js';

function tripData(trip) {
  const places = new Map(store.all('places').map((p) => [p.id, p]));
  const visits = store.all('visits').filter((v) => v.tripId === trip.id && places.has(v.placeId)).map((v) => ({ ...v, place: places.get(v.placeId) }));
  const expenses = store.all('expenses').filter((e) => e.tripId === trip.id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const onSite = visits.reduce((n, v) => n + (Number(v.cost) || 0), 0);
  const spent = expenses.reduce((n, e) => n + (Number(e.amount) || 0), 0);
  return { visits, days: groupByDay(visits), expenses, total: onSite + spent, onSite, spent };
}

export function openTripForm(trip = null) {
  const isNew = !trip;
  const t = { startDate: today(), ...(trip || {}) };
  return openSheet({
    title: isNew ? 'Thêm chuyến đi' : 'Sửa chuyến đi',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên chuyến đi', value: t.name, required: true, full: true, placeholder: 'Ví dụ: Kyoto mùa lá đỏ' })}
      ${field({ name: 'startDate', label: 'Từ ngày', type: 'date', value: t.startDate, required: true })}
      ${field({ name: 'endDate', label: 'Đến ngày', type: 'date', value: t.endDate })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: t.notes, full: true, rows: 2 })}
      ${field({ name: 'diary', label: 'Nhật ký', type: 'textarea', value: t.diary, full: true, rows: 6, hint: 'Tự viết, hoặc nhờ AI viết từ ghi chép các điểm dừng trong trang chuyến đi.' })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu chuyến đi</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        if (!(await confirmDialog(`Xoá chuyến “${trip.name}” và các khoản chi của nó? Các lượt ghé vẫn được giữ.`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('trips', trip.id);
        closeSheet({ deleted: true });
        toast('Đã xoá chuyến đi.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên chuyến đi.');
          return;
        }
        if (!isYmd(f.startDate)) {
          formError(form, 'Chọn ngày bắt đầu.');
          return;
        }
        if (f.endDate && (!isYmd(f.endDate) || f.endDate < f.startDate)) {
          formError(form, 'Ngày kết thúc phải sau ngày bắt đầu.');
          return;
        }
        const saved = await store.save('trips', { ...(trip || {}), name: f.name, startDate: f.startDate, endDate: f.endDate || f.startDate, notes: f.notes, diary: f.diary });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã thêm chuyến đi.' : 'Đã lưu chuyến đi.');
      },
    },
  });
}

function openExpenseForm(trip, expense = null) {
  const isNew = !expense;
  const e = { date: trip.startDate || today(), type: 'transport', ...(expense || {}) };
  return openSheet({
    title: isNew ? 'Thêm khoản chi' : 'Sửa khoản chi',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'amount', label: 'Số tiền', type: 'number', value: e.amount, required: true, suffix: 'yên', min: 0, step: 1, inputmode: 'numeric' })}
      ${field({ name: 'type', label: 'Nhóm', type: 'select', value: e.type, options: EXPENSE_TYPES.map((t) => [t.id, t.vi]) })}
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: e.date })}
      ${field({ name: 'note', label: 'Nội dung', value: e.note, placeholder: 'Vé shinkansen, ryokan…' })}
      <div class="full">
        <label class="btn btn-sm">${icon('spark', 18)}<span>Đọc hoá đơn bằng AI</span><input type="file" accept="image/*" class="sr" data-change="receipt"></label>
      </div>
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu khoản chi</button>
      </div>
    </form>`,
    actions: {
      receipt: async (input) => {
        const file = input.files?.[0];
        input.value = '';
        if (!file || !needAi()) return;
        const form = input.closest('form');
        const label = input.closest('label');
        label.classList.add('is-busy');
        try {
          const img = await importImage(file);
          const r = receiptResult(await askJson(receiptPrompt(await toDataUrl(img.blob, 1400, 0.8))));
          if (r.amount == null) {
            toast('AI không đọc được số tiền trên hoá đơn này.');
            return;
          }
          form.elements.amount.value = r.amount;
          if (r.date) form.elements.date.value = r.date;
          if (r.type) form.elements.type.value = r.type;
          if (r.note && !form.elements.note.value) form.elements.note.value = r.note;
          form.dataset.dirty = '1';
          toast('AI đã điền từ hoá đơn. Hãy kiểm tra lại số tiền.', { ms: 5000 });
        } finally {
          label.classList.remove('is-busy');
        }
      },
      delete: async () => {
        await store.remove('expenses', expense.id);
        closeSheet({ deleted: true });
        toast('Đã xoá khoản chi.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!(f.amount > 0)) {
          formError(form, 'Nhập số tiền lớn hơn 0.');
          return;
        }
        const saved = await store.save('expenses', { ...(expense || {}), tripId: trip.id, amount: Math.round(f.amount), type: f.type, date: isYmd(f.date) ? f.date : trip.startDate, note: f.note });
        form.dataset.dirty = '';
        closeSheet(saved);
      },
    },
  });
}

export function listView() {
  const trips = store.all('trips').slice().sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  return {
    title: 'Chuyến đi',
    tab: 'trips',
    body: html`<div class="stack">
      ${trips.length ? html`<ul class="list">${trips.map((t) => {
        const d = tripData(t);
        const upcoming = t.startDate > today();
        return html`<li><a class="row" href="#/trips/${t.id}">
          <span class="badge g-culture"><span>${tripLength(t)}</span><small>ngày</small></span>
          <span class="row-main"><span class="row-title">${t.name}</span>
          <span class="row-meta">${joinText([tripRange(t), `${d.visits.length} điểm dừng`, d.total ? fmtYen(d.total) : ''], ' / ')}</span></span>
          ${upcoming ? html`<span class="row-end"><span class="tag hot">sắp đi</span></span>` : d.visits.find((v) => v.photoIds?.[0]) ? html`<span class="row-thumb photo">${photoImg(d.visits.find((v) => v.photoIds?.[0]).photoIds[0])}</span>` : ''}
        </a></li>`;
      })}</ul>` : emptyState('Chưa có chuyến đi nào', 'Gom các lượt ghé thành một chuyến để xem lại theo từng ngày, tính chi phí và chia sẻ cho bạn bè.')}
      <a class="btn btn-block" href="#/planner">${icon('route', 18)}<span>Xếp lộ trình cho một ngày sắp tới</span></a>
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Chuyến đi</span></button>`,
    actions: {
      add: async () => {
        const t = await openTripForm();
        if (t && !t.deleted) location.hash = `#/trips/${t.id}`;
      },
    },
  };
}

export function detailView({ id }) {
  const trip = store.get('trips', id);
  if (!trip) return { title: 'Chuyến đi', tab: 'trips', back: '#/trips', body: emptyState('Không tìm thấy chuyến đi', 'Có thể nó đã bị xoá.') };
  const d = tripData(trip);
  const end = trip.endDate || trip.startDate;
  const loose = store.all('visits').filter((v) => !v.tripId && v.date >= trip.startDate && v.date <= end && store.get('places', v.placeId));

  const body = html`<div class="stack-lg">
    <div class="sign g-culture">
      <div class="sign-main">
        <p class="sign-reading">${tripRange(trip)}</p>
        <h2 class="sign-name">${trip.name}</h2>
        <p class="sign-sub">${joinText([`${tripLength(trip)} ngày`, `${d.visits.length} điểm dừng`, d.total ? `tổng chi ${fmtYen(d.total)}` : ''], ' / ')}</p>
      </div>
      <div class="sign-band"></div>
    </div>
    ${trip.notes ? html`<p style="white-space:pre-line">${trip.notes}</p>` : ''}
    <div class="btn-row">
      <button type="button" class="btn btn-primary grow" data-act="add-stop">${icon('plus', 18)}<span>Thêm điểm dừng</span></button>
      <button type="button" class="btn grow" data-act="add-expense">${icon('yen', 18)}<span>Thêm khoản chi</span></button>
      <button type="button" class="btn grow" data-act="share">${icon('share', 18)}<span>Chia sẻ</span></button>
    </div>
    ${loose.length ? html`<p class="notice">Có ${loose.length} lượt ghé trong những ngày này chưa thuộc chuyến nào. <button type="button" class="linklike" data-act="adopt">Đưa vào chuyến này</button></p>` : ''}

    <section>
      <div class="section-head"><h2>Hành trình</h2></div>
      ${d.days.length ? html`<div class="list strip g-culture">${d.days.map((day) => html`
        <p class="strip-day">${fmtDateLong(day.date)}</p>
        ${day.stops.map((s) => html`<div class="row strip-item" style="--c:var(--g-culture)">
          ${catBadge(s.place.category)}
          <span class="row-main vstack">
            <a class="row-title" href="#/places/${s.place.id}" style="text-decoration:none">${s.place.name}${s.time ? html`<span class="reading">${s.time}</span>` : ''}</a>
            ${s.notes ? html`<span class="row-meta" style="white-space:pre-line">${s.notes}</span>` : ''}
            ${s.photoIds?.length ? html`<span class="photo-strip">${s.photoIds.map((pid) => html`<button type="button" class="photo" data-act="photo" data-id="${pid}" aria-label="Xem ảnh">${photoImg(pid)}</button>`)}</span>` : ''}
          </span>
          <span class="row-end"><button type="button" class="icon-btn" data-act="edit-stop" data-id="${s.id}" aria-label="Sửa điểm dừng ${s.place.name}">${icon('edit', 18)}</button></span>
        </div>`)}`)}</div>` : emptyState('Chưa có điểm dừng', 'Thêm những nơi bạn đã ghé trong chuyến này.')}
    </section>

    <section>
      <div class="section-head"><h2>Nhật ký</h2></div>
      ${trip.diary ? html`<div class="plate pad" style="white-space:pre-line">${trip.diary}</div>` : html`<p class="lede small">Chưa có nhật ký cho chuyến này.</p>`}
      <div class="btn-row" style="margin-top:10px">${aiButton('diary', trip.diary ? 'Nhờ AI viết lại' : 'Nhờ AI viết từ ghi chép')}</div>
    </section>

    <section>
      <div class="section-head"><h2>Chi phí</h2>${d.total ? html`<span class="num">${fmtYen(d.total)}</span>` : ''}</div>
      ${d.expenses.length || d.onSite ? html`<ul class="list">
        ${d.expenses.map((e) => html`<li><button type="button" class="row" data-act="edit-expense" data-id="${e.id}">
          <span class="row-main"><span class="row-title">${e.note || byId(EXPENSE_TYPES, e.type)?.vi || 'Khoản chi'}</span><span class="row-meta">${joinText([byId(EXPENSE_TYPES, e.type)?.vi, fmtDate(e.date)], ' / ')}</span></span>
          <span class="row-end num">${fmtYen(e.amount)}</span>
        </button></li>`)}
        ${d.onSite ? html`<li class="row"><span class="row-main"><span class="row-title">Chi tại các điểm tham quan</span><span class="row-meta">Cộng từ các lượt ghé</span></span><span class="row-end num">${fmtYen(d.onSite)}</span></li>` : ''}
      </ul>` : html`<p class="lede small">Chưa ghi khoản chi nào.</p>`}
    </section>
  </div>`;

  return {
    title: trip.name,
    tab: 'trips',
    back: '#/trips',
    top: html`<button type="button" class="icon-btn" data-act="edit" aria-label="Sửa chuyến đi">${icon('edit')}</button>`,
    body,
    actions: {
      edit: async () => {
        const res = await openTripForm(trip);
        if (res?.deleted) location.hash = '#/trips';
      },
      'add-stop': async () => {
        const res = await pickPlace({ allowFreeText: false, title: 'Điểm dừng ở đâu?' });
        if (!res) return;
        const date = trip.startDate <= today() ? (d.days.at(-1)?.date || trip.startDate) : today();
        const place = res.placeId ? store.get('places', res.placeId) : res.create ? await quickCreatePlace(res.create, { status: 'wish' }) : null;
        if (place) await openVisitForm(place.id, null, { tripId: trip.id, date: date > today() ? today() : date });
      },
      'edit-stop': (el) => {
        const v = store.get('visits', el.dataset.id);
        if (v) openVisitForm(v.placeId, v);
      },
      adopt: async () => {
        await store.saveMany(loose.map((v) => ['visits', { ...v, tripId: trip.id }]));
        toast(`Đã đưa ${loose.length} lượt ghé vào chuyến.`);
      },
      'add-expense': () => openExpenseForm(trip),
      'edit-expense': (el) => openExpenseForm(trip, store.get('expenses', el.dataset.id)),
      photo: (el) => viewPhoto(el.dataset.id, trip.name),
      diary: async (el) => {
        if (!d.visits.length) {
          toast('Thêm điểm dừng và ghi chú trước, rồi AI mới có chất liệu để viết.');
          return;
        }
        if (!needAi()) return;
        const text = await busy(el, () => askText(diaryPrompt({
          title: trip.name,
          days: d.days.map((day) => ({ ngay: day.date, noi: day.stops.map((s) => ({ ten: s.place.name, loai: category(s.place.category).vi, gio: s.time || undefined, di_cung: s.companions || undefined, ghi_chu: s.notes || undefined })) })),
        })));
        if (!text) return;
        const keep = await openSheet({
          title: 'Nhật ký do AI viết',
          tall: true,
          body: html`<div class="stack"><div class="ai-box">${text}</div>
            <p class="ai-note">AI viết dựa trên ghi chép của bạn. Hãy đọc lại và sửa cho đúng ý trước khi dùng.</p>
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Bỏ</button><button type="button" class="btn btn-primary" data-act="keep">Lưu làm nhật ký</button></div></div>`,
          actions: { keep: () => closeSheet(true) },
        });
        if (keep) {
          await store.save('trips', { ...trip, diary: text });
          toast('Đã lưu nhật ký.');
        }
      },
      share: async (el) => {
        const how = await chooseDialog('Chia sẻ chuyến đi', [
          { id: 'text', label: 'Gửi bản tóm tắt dạng chữ', hint: 'Dán vào tin nhắn hoặc mạng xã hội', icon: 'chat' },
          { id: 'html', label: 'Tải trang chuyến đi kèm ảnh (.html)', hint: 'Một tệp duy nhất, bạn bè mở bằng trình duyệt', icon: 'download' },
        ]);
        if (how === 'text') {
          const text = tripText(trip, d.days, { total: d.total });
          if (navigator.share) {
            try {
              await navigator.share({ title: trip.name, text });
              return;
            } catch (err) {
              if (err?.name === 'AbortError') return;
            }
          }
          toast((await copyText(text)) ? 'Đã chép bản tóm tắt. Dán vào nơi bạn muốn gửi.' : 'Không chép được. Hãy thử lại.');
        } else if (how === 'html') {
          await busy(el, async () => {
            const days = [];
            for (const day of d.days) {
              const stops = [];
              for (const s of day.stops) {
                const photos = [];
                for (const pid of (s.photoIds || []).slice(0, 4)) {
                  const rec = await store.getPhoto(pid);
                  if (rec?.blob) photos.push(await toDataUrl(rec.blob, 1000, 0.76));
                }
                stops.push({ ...s, photos });
              }
              days.push({ date: day.date, stops });
            }
            const page = tripHtml(trip, days, { total: d.total });
            const name = `${trip.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'chuyen-di'}.html`;
            await saveFile(new Blob([page], { type: 'text/html;charset=utf-8' }), name, { share: true });
          });
        }
      },
    },
  };
}
