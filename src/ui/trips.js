// Chuyến đi: gom các lượt ghé theo ngày, khoản chi, nhật ký, chia sẻ.

import { html, icon, joinText, attr } from '../dom.js';
import { EXPENSE_TYPES, category } from '../models.js';
import { today, fmtDate, fmtDateLong, isYmd, diffDays, fmtDuration } from '../lib/dates.js';
import { fmtYen, fileSlug } from '../lib/text.js';
import { groupByDay, tripRange, tripLength, tripText, tripHtml } from '../lib/share.js';
import { tripSummary } from '../lib/timeline.js';
import { budgetState } from '../lib/money.js';
import { prefShortJa } from '../data/prefectures.js';
import { planTab, prepTab, costTab, membersOf, wishSkipped, ME } from './trip-plan.js';
import { diaryPrompt, receiptPrompt, receiptResult } from '../lib/ai-prompts.js';
import { importImage, toDataUrl } from '../lib/image.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog, chooseDialog, emptyState, photoImg, viewPhoto, saveFile, copyText } from './core.js';
import { catBadge, pickPlace } from './widgets.js';
import { openVisitForm, quickCreatePlace } from './place-form.js';
import { aiButton, needAi, askText, askJson } from './ai-ui.js';
import { openSlideshow, openPostcard, exportVideo, canRecordVideo, recordVoiceNote } from './memories.js';
import { mountJourney } from './explore-map.js';
import { hasPos } from '../lib/geo.js';

function tripData(trip) {
  const places = new Map(store.all('places').map((p) => [p.id, p]));
  const visits = store.all('visits').filter((v) => v.tripId === trip.id && places.has(v.placeId)).map((v) => ({ ...v, place: places.get(v.placeId) }));
  const expenses = store.all('expenses').filter((e) => e.tripId === trip.id).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const onSite = visits.reduce((n, v) => n + (Number(v.cost) || 0), 0);
  const spent = expenses.reduce((n, e) => n + (Number(e.amount) || 0), 0);
  return { visits, days: groupByDay(visits), expenses, total: onSite + spent, onSite, spent };
}

export function openTripForm(trip = null, preset = {}) {
  const isNew = !trip;
  const t = { startDate: today(), ...preset, ...(trip || {}) };
  return openSheet({
    title: isNew ? 'Thêm chuyến đi' : 'Sửa chuyến đi',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên chuyến đi', value: t.name, required: true, full: true, placeholder: 'Ví dụ: Kyoto mùa lá đỏ' })}
      ${field({ name: 'startDate', label: 'Từ ngày', type: 'date', value: t.startDate, required: true })}
      ${field({ name: 'endDate', label: 'Đến ngày', type: 'date', value: t.endDate })}
      ${field({ name: 'budget', label: 'Ngân sách', type: 'number', value: t.budget, suffix: 'yên', min: 0, step: 1000, inputmode: 'numeric', hint: 'App báo khi chi tới 80% và khi vượt.' })}
      ${field({ name: 'leaveDays', label: 'Số ngày phép dùng', type: 'number', value: t.leaveDays, suffix: 'ngày', min: 0, step: 0.5 })}
      ${field({ name: 'members', label: 'Đi cùng (để chia tiền)', type: 'tags', value: t.members, full: true, placeholder: 'Lan, Minh' })}
      ${field({ name: 'lastTrain', label: 'Chuyến tàu cuối về nhà', type: 'time', value: t.lastTrain, hint: 'Lịch trình sẽ cảnh báo nếu kết thúc muộn hơn giờ này.' })}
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
        const saved = await store.save('trips', { ...(trip ? store.get('trips', trip.id) || trip : {}), name: f.name, startDate: f.startDate, endDate: f.endDate || f.startDate, notes: f.notes, diary: f.diary, budget: f.budget || null, leaveDays: f.leaveDays || null, members: (f.members || []).filter((m) => m !== ME), lastTrain: f.lastTrain });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã thêm chuyến đi.' : 'Đã lưu chuyến đi.');
      },
    },
  });
}

function openExpenseForm(trip, expense = null) {
  const isNew = !expense;
  const e = { date: trip.startDate || today(), type: 'transport', paidBy: ME, ...(expense || {}) };
  const members = membersOf(trip);
  return openSheet({
    title: isNew ? 'Thêm khoản chi' : 'Sửa khoản chi',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'amount', label: 'Số tiền', type: 'number', value: e.amount, required: true, suffix: 'yên', min: 0, step: 1, inputmode: 'numeric' })}
      ${field({ name: 'type', label: 'Nhóm', type: 'select', value: e.type, options: EXPENSE_TYPES.map((t) => [t.id, t.vi]) })}
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: e.date })}
      ${field({ name: 'note', label: 'Nội dung', value: e.note, placeholder: 'Vé shinkansen, ryokan…' })}
      ${members.length > 1 ? html`${field({ name: 'paidBy', label: 'Người trả', type: 'select', value: members.includes(e.paidBy) ? e.paidBy : ME, options: members.map((m) => [m, m]) })}
        <fieldset class="full"><legend class="label">Chia cho</legend>
          ${members.map((m) => html`<label class="check"><input type="checkbox" name="split_${m}" data-kind="bool"${attr('checked', !(e.split || []).length || e.split.includes(m))}><span>${m}</span></label>`)}
        </fieldset>` : ''}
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
        const among = members.filter((m) => f[`split_${m}`]);
        if (members.length > 1 && !among.length) {
          formError(form, 'Chọn ít nhất một người để chia khoản này.');
          return;
        }
        const saved = await store.save('expenses', {
          ...(expense || {}), tripId: trip.id, amount: Math.round(f.amount), type: f.type, date: isYmd(f.date) ? f.date : trip.startDate, note: f.note,
          paidBy: members.length > 1 ? f.paidBy : expense?.paidBy || ME,
          split: members.length > 1 && among.length < members.length ? among : [],
        });
        form.dataset.dirty = '';
        closeSheet(saved);
      },
    },
  });
}

export function listView() {
  const now = today();
  const trips = store.all('trips').slice().sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  return {
    title: 'Chuyến đi',
    tab: 'trips',
    body: html`<div class="stack">
      ${trips.length ? html`<ul class="list">${trips.map((t) => {
        const d = tripData(t);
        const upcoming = t.startDate > now;
        const ongoing = t.startDate <= now && (t.endDate || t.startDate) >= now;
        const tripPhotos = d.visits.flatMap((v) => v.photoIds || []);
        const cover = tripPhotos.includes(t.coverPhotoId) ? t.coverPhotoId : tripPhotos[0];
        const over = budgetState(d.total, t.budget).level === 'over';
        return html`<li><a class="row" href="#/trips/${t.id}">
          <span class="badge g-culture"><span>${tripLength(t)}</span><small>ngày</small></span>
          <span class="row-main"><span class="row-title">${t.name}</span>
          <span class="row-meta">${joinText([tripRange(t), upcoming ? `${(t.timeline || []).length} mục lịch trình` : `${d.visits.length} điểm dừng`, d.total ? fmtYen(d.total) : ''], ' / ')}</span>
          ${over ? html`<span class="row-meta late">Vượt ngân sách</span>` : ''}</span>
          ${upcoming ? html`<span class="row-end"><span class="tag hot">còn ${diffDays(now, t.startDate)} ngày</span></span>` : ongoing ? html`<span class="row-end"><span class="tag hot">đang đi</span></span>` : cover ? html`<span class="row-thumb photo">${photoImg(cover)}</span>` : ''}
        </a></li>`;
      })}</ul>` : emptyState('Chưa có chuyến đi nào', 'Lên lịch trình theo giờ cho chuyến sắp tới, hoặc gom các lượt ghé thành một chuyến để xem lại, tính chi phí và chia sẻ.')}
      <div class="btn-row">
        <a class="btn grow" href="#/planner">${icon('route', 18)}<span>Xếp lộ trình một ngày</span></a>
        <a class="btn grow" href="#/calendar">${icon('calendar', 18)}<span>Lịch và ngày lễ</span></a>
      </div>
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

const TABS = [['stops', 'Đã ghé'], ['plan', 'Lịch trình'], ['prep', 'Chuẩn bị'], ['cost', 'Chi phí'], ['memo', 'Kỷ niệm']];

function stopsTab(trip, d, loose) {
  const body = html`<div class="stack-lg">
    <div class="btn-row"><button type="button" class="btn btn-primary grow" data-act="add-stop">${icon('plus', 18)}<span>Thêm điểm dừng</span></button></div>
    ${loose.length ? html`<p class="notice">Có ${loose.length} lượt ghé trong những ngày này chưa thuộc chuyến nào. <button type="button" class="linklike" data-act="adopt">Đưa vào chuyến này</button></p>` : ''}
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
      </div>`)}`)}</div>` : emptyState('Chưa có điểm dừng', 'Thêm những nơi bạn đã ghé trong chuyến này. Đánh dấu xong một mục tham quan trong tab Lịch trình cũng tự ghi lượt ghé.')}
  </div>`;
  return {
    body,
    actions: {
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
    },
  };
}

function memoTab(trip, d) {
  const sum = tripSummary({ trip, visits: d.visits, expenses: d.expenses, places: store.all('places'), allVisits: store.all('visits') });
  const ended = (trip.endDate || trip.startDate) < today();
  const photos = d.visits.flatMap((v) => (v.photoIds || []).map((id) => ({ id, name: v.place.name })));
  const moments = (trip.timeline || []).filter((e) => e.type === 'note');
  const p = sum.punctuality;
  const stops = d.days.flatMap((day) => day.stops);
  const slides = stops.flatMap((v) => (v.photoIds || []).map((id) => ({ id, caption: v.place.name })));
  const coverId = trip.coverPhotoId && photos.some((ph) => ph.id === trip.coverPhotoId) ? trip.coverPhotoId : photos[0]?.id;

  const body = html`<div class="stack-lg">
    <section class="stack">
      <div class="section-head"><h2>${ended ? 'Tổng kết chuyến đi' : 'Chuyến đi tới giờ'}</h2></div>
      <div class="stat-grid">
        <div class="stat"><div class="v num">${sum.days}</div><div class="l">ngày</div></div>
        <div class="stat"><div class="v num">${sum.places}</div><div class="l">địa điểm${sum.newPlaces ? `, ${sum.newPlaces} nơi mới` : ''}</div></div>
        <div class="stat"><div class="v num">${String(sum.km).replace('.', ',')}<small> km</small></div><div class="l">giữa các điểm (đường chim bay)</div></div>
        <div class="stat"><div class="v num">${sum.spent ? fmtYen(sum.spent) : '¥0'}</div><div class="l">${sum.budget ? `trên ngân sách ${fmtYen(sum.budget)}` : 'tổng chi'}</div></div>
      </div>
      ${sum.newPrefs.length ? html`<p>Lần đầu đặt chân tới ${joinText(sum.newPrefs.map(prefShortJa))}.</p>` : ''}
      ${sum.best ? html`<p>Nơi bạn chấm điểm cao nhất: <a href="#/places/${sum.best.placeId}">${sum.best.name}</a>.</p>` : ''}
      ${p.count ? html`<p>Lịch trình: ${sum.done}/${sum.planned} mục đã xong, ${p.onTime}/${p.count} mục bắt đầu đúng giờ${p.avgDelay ? `, trung bình ${p.avgDelay > 0 ? 'trễ' : 'sớm'} ${fmtDuration(Math.abs(p.avgDelay))}` : ''}.</p>` : ''}
      ${sum.overBudget ? html`<p class="notice">Chuyến này vượt ngân sách ${fmtYen(sum.spent - sum.budget)}.</p>` : ''}
      ${sum.skipped.length ? html`<div class="plate pad stack">
        <p><strong>Chưa kịp ghé:</strong> ${joinText(sum.skipped.map((x) => x.title))}</p>
        ${sum.skipped.some((x) => x.placeId) ? html`<div class="btn-row"><button type="button" class="btn btn-sm" data-act="wish-skipped">${icon('flag', 18)}<span>Đưa vào danh sách muốn đi</span></button></div>` : ''}
      </div>` : ''}
    </section>

    <section>
      <div class="section-head"><h2>Album</h2>${photos.length ? html`<span class="num">${photos.length} ảnh</span>` : ''}</div>
      ${photos.length ? html`<div class="photo-grid album">${photos.map((ph) => html`<button type="button" data-act="album-photo" data-id="${ph.id}" aria-label="Ảnh ở ${ph.name}">
        ${photoImg(ph.id, 'thumb', ph.name)}${trip.coverPhotoId === ph.id ? html`<span class="flag">ảnh bìa</span>` : ''}
      </button>`)}</div>` : html`<p class="lede small">Ảnh trong các lượt ghé của chuyến sẽ tự gom về đây.</p>`}
      ${photos.length ? html`<div class="btn-row" style="margin-top:10px">
        <button type="button" class="btn btn-sm" data-act="slideshow">${icon('image', 18)}<span>Trình chiếu</span></button>
        <button type="button" class="btn btn-sm" data-act="postcard">${icon('share', 18)}<span>Làm postcard</span></button>
        ${canRecordVideo() ? html`<button type="button" class="btn btn-sm" data-act="video">${icon('download', 18)}<span>Xuất video</span></button>` : ''}
      </div>` : ''}
    </section>

    ${stops.some((s) => hasPos(s.place)) ? html`<section>
      <div class="section-head"><h2>Bản đồ hành trình</h2></div>
      <div class="map small" data-journey aria-label="Bản đồ hành trình của chuyến đi"></div>
      <p class="lede small">Các điểm dừng nối theo thứ tự ngày giờ đã ghi. Đây là đường thẳng giữa các điểm, không phải vết GPS.</p>
    </section>` : ''}

    ${moments.length ? html`<section>
      <div class="section-head"><h2>Chuyện đáng nhớ</h2></div>
      <ul class="list">${moments.map((m) => html`<li class="row"><span class="badge off">記</span><span class="row-main"><span class="row-title">${m.title}</span><span class="row-meta" style="white-space:pre-line">${joinText([joinText([fmtDate(m.date), m.start], ' '), m.note], '\n')}</span></span></li>`)}</ul>
    </section>` : ''}

    <section>
      <div class="section-head"><h2>Nhật ký</h2></div>
      ${trip.diary ? html`<div class="plate pad" style="white-space:pre-line">${trip.diary}</div>` : html`<p class="lede small">Chưa có nhật ký cho chuyến này.</p>`}
      <div class="btn-row" style="margin-top:10px">${aiButton('diary', trip.diary ? 'Nhờ AI viết lại' : 'Nhờ AI viết từ ghi chép')}
        <button type="button" class="btn btn-sm" data-act="voice">${icon('chat', 18)}<span>Kể bằng giọng nói</span></button></div>
    </section>
  </div>`;

  return {
    body,
    mount: (root) => {
      const el = root.querySelector('[data-journey]');
      return el ? mountJourney(el, stops) : null;
    },
    actions: {
      'wish-skipped': () => wishSkipped(trip),
      slideshow: () => openSlideshow(slides, trip.name),
      postcard: (el) => busy(el, () => openPostcard({ photoId: coverId, title: trip.name, subtitle: tripRange(trip), date: trip.startDate, lines: [...new Set(stops.map((v) => v.place.name))] })),
      video: (el) => exportVideo(slides, trip.name, el),
      voice: async () => {
        const text = await recordVoiceNote({ title: 'Kể lại chuyến đi' });
        if (!text) return;
        const cur = store.get('trips', trip.id);
        await store.save('trips', { ...cur, diary: cur.diary ? `${cur.diary}\n\n${text}` : text });
        toast('Đã thêm vào nhật ký.');
      },
      'album-photo': async (el) => {
        const id = el.dataset.id;
        const how = await chooseDialog('Ảnh này', [
          { id: 'view', label: 'Xem ảnh lớn', icon: 'image' },
          trip.coverPhotoId === id ? { id: 'uncover', label: 'Bỏ làm ảnh bìa', icon: 'x' } : { id: 'cover', label: 'Đặt làm ảnh bìa của chuyến', icon: 'star' },
        ]);
        if (how === 'view') viewPhoto(id, trip.name);
        else if (how === 'cover' || how === 'uncover') {
          await store.save('trips', { ...store.get('trips', trip.id), coverPhotoId: how === 'cover' ? id : null });
          toast(how === 'cover' ? 'Đã đặt ảnh bìa.' : 'Đã bỏ ảnh bìa.');
        }
      },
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
          await store.save('trips', { ...store.get('trips', trip.id), diary: text });
          toast('Đã lưu nhật ký.');
        }
      },
    },
  };
}

async function shareTrip(trip, d, el) {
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
      const name = `${fileSlug(trip.name, 'chuyen-di')}.html`;
      await saveFile(new Blob([page], { type: 'text/html;charset=utf-8' }), name, { share: true });
    });
  }
}

export function detailView({ id }, query = {}) {
  const trip = store.get('trips', id);
  if (!trip) return { title: 'Chuyến đi', tab: 'trips', back: '#/trips', body: emptyState('Không tìm thấy chuyến đi', 'Có thể nó đã bị xoá.') };
  const d = tripData(trip);
  const end = trip.endDate || trip.startDate;
  const now = today();
  const loose = store.all('visits').filter((v) => !v.tripId && v.date >= trip.startDate && v.date <= end && store.get('places', v.placeId));
  const upcoming = trip.startDate > now;
  const active = TABS.some(([t]) => t === query.tab) ? query.tab : upcoming ? 'plan' : 'stops';
  const budget = budgetState(d.total, trip.budget);

  const tab = active === 'plan' ? planTab(trip)
    : active === 'prep' ? prepTab(trip)
    : active === 'cost' ? costTab(trip, d, { openExpense: (expense) => openExpenseForm(trip, expense) })
    : active === 'memo' ? memoTab(trip, d)
    : stopsTab(trip, d, loose);

  const body = html`<div class="stack-lg">
    <div class="sign g-culture">
      <div class="sign-main">
        <p class="sign-reading">${tripRange(trip)}</p>
        <h2 class="sign-name">${trip.name}</h2>
        <p class="sign-sub">${joinText([`${tripLength(trip)} ngày`, upcoming ? `còn ${diffDays(now, trip.startDate)} ngày nữa` : `${d.visits.length} điểm dừng`, d.total ? `tổng chi ${fmtYen(d.total)}` : '', (trip.members || []).length ? `cùng ${trip.members.join(', ')}` : ''], ' / ')}</p>
      </div>
      <div class="sign-band"></div>
    </div>
    ${trip.notes ? html`<p style="white-space:pre-line">${trip.notes}</p>` : ''}
    ${budget.level === 'over' || budget.level === 'warn' ? html`<p class="notice">${budget.level === 'over' ? `Đã vượt ngân sách ${fmtYen(-budget.left)}.` : `Đã chi ${budget.pct}% ngân sách, còn ${fmtYen(budget.left)}.`} <a href="#/trips/${trip.id}?tab=cost"><strong>Xem chi phí</strong></a></p>` : ''}
    <nav class="tabs" aria-label="Các phần của chuyến đi">${TABS.map(([t, label]) => html`<a href="#/trips/${trip.id}?tab=${t}"${t === active ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>
    ${tab.body}
  </div>`;

  return {
    title: trip.name,
    tab: 'trips',
    back: '#/trips',
    top: html`<button type="button" class="icon-btn" data-act="share" aria-label="Chia sẻ chuyến đi">${icon('share')}</button><button type="button" class="icon-btn" data-act="edit" aria-label="Sửa chuyến đi">${icon('edit')}</button>`,
    body,
    actions: {
      edit: async () => {
        const res = await openTripForm(trip);
        if (res?.deleted) location.hash = '#/trips';
      },
      share: (el) => shareTrip(trip, d, el),
      photo: (el) => viewPhoto(el.dataset.id, trip.name),
      ...tab.actions,
    },
    mount: tab.mount,
  };
}
