// Nhật ký theo ngày và món ăn, có AI viết giúp từ ghi chép, ảnh và giọng nói.

import { html, icon, $, joinText } from '../dom.js';
import { category } from '../models.js';
import { today, fmtDate, fmtDateLong, isYmd } from '../lib/dates.js';
import { truncate, matches, fmtYen } from '../lib/text.js';
import { foodKind } from '../lib/food.js';
import { diaryPrompt, polishPrompt } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, photoImg, viewPhoto, busy } from './core.js';
import { createPhotoPicker } from './widgets.js';
import { needAi, askText, aiButton } from './ai-ui.js';
import { recordVoiceNote } from './voice.js';
import { periodReview } from '../lib/stats.js';
import { foodTab } from './food-view.js';

/** Ghi chép có thật của một ngày, làm chất liệu cho AI. */
function dayRecords(date) {
  const places = new Map(store.all('places').map((p) => [p.id, p]));
  const name = (r) => places.get(r.placeId)?.name || r.placeName || r.shop || undefined;
  const visits = store.all('visits').filter((v) => v.date === date && places.has(v.placeId)).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const foods = store.all('foods').filter((f) => !f.wish && f.date === date);
  const items = store.all('items').filter((i) => i.date === date);
  return {
    count: visits.length + foods.length + items.length,
    ngay: date,
    noi: visits.map((v) => ({ ten: name(v), loai: category(places.get(v.placeId).category).vi, gio: v.time || undefined, di_cung: v.companions || undefined, ghi_chu: v.notes || undefined })),
    mon_an: foods.map((f) => ({ ten: f.name, loai: foodKind(f.kind).vi, quan: name(f), vi: f.taste || undefined, ghi_chu: f.notes || undefined })),
    goshuin: items.map((i) => ({ noi: name(i), chu: i.title || undefined, ghi_chu: i.notes || undefined })),
  };
}

export function openDiaryForm(diary = null, preset = {}) {
  const isNew = !diary;
  const d = { date: today(), title: '', text: '', photoIds: [], ...preset, ...(diary || {}) };
  let picker = null;
  let saved = false;
  const put = (form, text) => {
    form.elements.text.value = text;
    form.dataset.dirty = '1';
  };
  return openSheet({
    title: isNew ? 'Viết nhật ký' : 'Sửa nhật ký',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: d.date, max: today(), required: true })}
      ${field({ name: 'title', label: 'Tiêu đề', value: d.title, placeholder: 'Không bắt buộc' })}
      ${field({ name: 'text', label: 'Hôm đó thế nào', type: 'textarea', rows: 9, value: d.text, full: true, placeholder: 'Gõ vài ý cũng được, AI viết thành đoạn giúp bạn.' })}
      <div class="full btn-row">
        ${aiButton('write', 'AI viết từ ghi chép ngày này')}
        ${aiButton('polish', 'AI sửa câu chữ')}
        <button type="button" class="btn btn-sm" data-act="voice">${icon('chat', 18)}<span>Kể bằng giọng nói</span></button>
      </div>
      <div class="field full"><span class="label">Ảnh</span><div data-photos></div></div>
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu nhật ký</button>
      </div>
    </form>`,
    onMount: (el) => {
      picker = createPhotoPicker($('[data-photos]', el), d.photoIds);
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      write: async (el) => {
        const form = el.closest('form');
        const f = readForm(form);
        const rec = dayRecords(f.date);
        if (!rec.count && !f.text) return toast('Ngày này chưa có lượt ghé hay món ăn nào, và bạn cũng chưa gõ gì. Gõ vài ý rồi thử lại.', { ms: 5000 });
        if (!needAi()) return undefined;
        const data = { ...rec, count: undefined };
        return busy(el, async () => {
          put(form, await askText(diaryPrompt({ title: f.title || fmtDateLong(f.date), days: [{ ...data, nguoi_dung_ke: f.text || undefined }] })));
          toast('AI đã viết xong. Đọc lại và sửa cho đúng ý trước khi lưu.', { ms: 5000 });
        });
      },
      polish: async (el) => {
        const form = el.closest('form');
        const text = form.elements.text.value.trim();
        if (!text) return toast('Gõ vài câu trước đã.');
        if (!needAi()) return undefined;
        return busy(el, async () => {
          put(form, await askText(polishPrompt(text)));
          toast('AI đã sửa câu chữ.', { action: { label: 'Lấy lại bản cũ', run: () => put(form, text) }, ms: 8000 });
        });
      },
      voice: async (el) => {
        const form = el.closest('form');
        const text = await recordVoiceNote({ title: 'Kể về ngày hôm đó' });
        if (text) put(form, joinText([form.elements.text.value.trim(), text], '\n\n'));
      },
      delete: async () => {
        if (!(await confirmDialog('Xoá trang nhật ký này cùng ảnh của nó?', { ok: 'Xoá', danger: true }))) return;
        saved = true;
        await store.remove('diaries', diary.id);
        closeSheet({ deleted: true });
        toast('Đã xoá nhật ký.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!isYmd(f.date) || f.date > today()) return formError(form, 'Chọn ngày từ hôm nay trở về trước.');
        if (!f.text && !picker.ids().length) return formError(form, 'Viết vài chữ hoặc thêm ảnh rồi hãy lưu.');
        const trip = store.all('trips').find((t) => f.date >= t.startDate && f.date <= (t.endDate || t.startDate));
        const out = await store.save('diaries', { ...(diary || {}), date: f.date, title: f.title, text: f.text, photoIds: picker.ids(), tripId: trip?.id || null });
        await picker.commit();
        saved = true;
        form.dataset.dirty = '';
        closeSheet(out);
        return toast('Đã lưu nhật ký.');
      },
    },
  });
}

const ui = { q: '' };

/** Trang nhật ký theo ngày và nhật ký của từng chuyến, mới nhất trước. */
function entries() {
  return [
    ...store.all('diaries').map((d) => ({ d, date: d.date, title: d.title, text: d.text, photoIds: d.photoIds || [] })),
    ...store.all('trips').filter((t) => t.diary).map((t) => ({ trip: t, date: t.startDate, title: t.name, text: t.diary, photoIds: [] })),
  ].filter((x) => matches(ui.q, [x.title, x.text])).sort((a, b) => (b.date || '').localeCompare(a.date || '') || ((b.d?.createdAt || '').localeCompare(a.d?.createdAt || '')));
}

function listHtml() {
  const list = entries();
  if (!list.length) {
    return ui.q ? html`<p class="lede small">Không có trang nào khớp.</p>` : emptyState('Chưa có trang nhật ký nào', 'Gõ vài ý hoặc để AI viết từ những nơi bạn đã ghé trong ngày.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('edit', 18)}<span>Viết nhật ký</span></button>`);
  }
  return html`${list.map((x) => html`<article class="plate pad stack diary">
    <div class="section-head"><h2>${x.title || fmtDateLong(x.date)}</h2>${x.trip ? html`<a href="#/trips/${x.trip.id}?tab=memo">Mở chuyến đi</a>` : html`<button type="button" class="icon-btn" data-act="edit" data-id="${x.d.id}" aria-label="Sửa nhật ký ngày ${fmtDate(x.date)}">${icon('edit', 18)}</button>`}</div>
    ${x.title ? html`<p class="lede small">${fmtDateLong(x.date)}</p>` : ''}
    ${x.text.length > 420 ? html`<details class="more-text"><summary>${truncate(x.text, 300)}</summary><p>${x.text}</p></details>` : html`<p class="pre">${x.text}</p>`}
    ${x.photoIds.length ? html`<span class="photo-strip">${x.photoIds.map((id) => html`<button type="button" class="photo" data-act="photo" data-id="${id}" aria-label="Xem ảnh">${photoImg(id)}</button>`)}</span>` : ''}
  </article>`)}`;
}

/** Lối vào Tổng kết, kèm vài con số của tháng này. */
function summaryRow() {
  const month = today().slice(0, 7);
  const r = periodReview(store.snapshot(), month);
  return html`<ul class="list"><li><a class="row" href="#/summary"><span class="badge g-culture">${icon('chart', 18)}</span><span class="row-main"><span class="row-title">Tổng kết</span>
    <span class="row-meta">${r.visits ? joinText([`Tháng này đến ${r.places} nơi`, r.spend ? `chi ${fmtYen(r.spend)}` : ''], ', ') : 'Xem lại từng tháng, từng năm'}</span></span><span class="row-end">${icon('next', 18)}</span></a></li></ul>`;
}

export function view(params, query = {}) {
  const t = ['food', 'wish'].includes(query.t) ? 'food' : 'diary'; // t=wish là đường dẫn cũ
  const food = t === 'food' ? foodTab() : null;
  const tabs = html`<nav class="tabs" aria-label="Nhật ký">${[['diary', 'Nhật ký'], ['food', 'Món ăn']].map(([id, label]) => html`<a href="#/diary${id === 'diary' ? '' : `?t=${id}`}"${t === id ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>`;
  const had = store.all('diaries').some((d) => d.date === today());
  const rec = dayRecords(today());

  return {
    title: 'Nhật ký',
    tab: 'diary',
    body: html`<div class="stack-lg">${tabs}
      ${food ? food.body : html`
        ${summaryRow()}
        ${rec.count && !had ? html`<p class="notice">Hôm nay bạn đã ghi ${rec.count} mục. <button type="button" class="linklike" data-act="add">Viết nhật ký hôm nay</button></p>` : ''}
        ${store.all('diaries').length > 4 ? html`<label class="search">${icon('search', 18)}<input type="search" value="${ui.q}" placeholder="Tìm trong nhật ký" aria-label="Tìm trong nhật ký" data-input="q"></label>` : ''}
        <div class="stack" id="dr-list">${listHtml()}</div>`}
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>${food ? 'Món ăn' : 'Nhật ký'}</span></button>`,
    actions: food ? food.actions : {
      add: () => openDiaryForm(),
      edit: (el) => openDiaryForm(store.get('diaries', el.dataset.id)),
      photo: (el) => viewPhoto(el.dataset.id),
      q: (el) => {
        ui.q = el.value;
        $('#dr-list').innerHTML = listHtml().s;
      },
    },
  };
}
