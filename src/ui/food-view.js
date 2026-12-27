// Món ăn: món đã thử kèm điểm và ảnh, món muốn thử; AI đọc ảnh để điền giúp.

import { html, icon, joinText, attr, $ } from '../dom.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { fmtYen, matches } from '../lib/text.js';
import { FOOD_KINDS, foodKind, overall } from '../lib/food.js';
import { foodPrompt, foodResult } from '../lib/ai-prompts.js';
import { prefShortJa } from '../data/prefectures.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, photoImg, stars, busy, rerender } from './core.js';
import { createPhotoPicker, placeField, wirePlaceField, prefOptions } from './widgets.js';
import { quickCreatePlace } from './place-form.js';
import { aiButton, needAi, askJson, photoDataUrl } from './ai-ui.js';

const ui = { kind: '', q: '', sort: '' };

export function openFoodForm(food = null, preset = {}) {
  const isNew = !food;
  const f0 = { kind: 'other', date: today(), photoIds: [], wish: false, ...preset, ...(food || {}) };
  let picker = null;
  let saved = false;
  return openSheet({
    title: isNew ? 'Thêm món ăn' : 'Sửa món ăn',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      <div class="field full"><span class="label">Ảnh</span><div class="photo-picker" data-photos></div></div>
      <div class="full">${aiButton('ai-food', 'AI nhận ra món từ ảnh')}</div>
      ${field({ name: 'name', label: 'Tên món', value: f0.name, required: true, full: true, placeholder: 'Ví dụ: 博多ラーメン', lang: 'ja' })}
      ${field({ name: 'kind', label: 'Loại', type: 'select', value: f0.kind, options: FOOD_KINDS.map((k) => [k.id, k.vi]) })}
      ${field({ name: 'pref', label: 'Tỉnh', type: 'select', value: f0.pref ?? '', options: prefOptions(), numeric: true })}
      ${field({ name: 'wish', label: 'Mới chỉ muốn thử', type: 'checkbox', value: f0.wish, full: true, hint: 'Món nằm trong danh sách muốn thử cho tới khi bạn bỏ dấu này.' })}
      ${placeField({ placeId: f0.placeId, placeName: f0.shop, label: 'Quán hoặc địa điểm' })}
      ${field({ name: 'date', label: 'Ngày ăn', type: 'date', value: f0.date, max: today() })}
      ${field({ name: 'price', label: 'Giá', type: 'number', value: f0.price, suffix: 'yên', min: 0, step: 10, inputmode: 'numeric' })}
      ${field({ name: 'taste', label: 'Vị', type: 'rating', value: f0.taste, full: true })}
      ${field({ name: 'value', label: 'Đáng tiền', type: 'rating', value: f0.value, full: true })}
      ${field({ name: 'service', label: 'Phục vụ', type: 'rating', value: f0.service, full: true })}
      ${field({ name: 'specialty', label: 'Là đặc sản địa phương', type: 'checkbox', value: f0.specialty, full: true })}
      ${field({ name: 'best', label: 'Một trong những món ngon nhất từng ăn', type: 'checkbox', value: f0.best, full: true })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: f0.notes, full: true, rows: 2 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu món ăn</button>
      </div>
    </form>`,
    onMount: (el) => {
      picker = createPhotoPicker($('[data-photos]', el), f0.photoIds, { max: 4 });
      wirePlaceField(el, {
        createPlace: (name) => quickCreatePlace(name, { category: 'food' }),
        onChange: (place) => {
          const sel = el.querySelector('[name=pref]');
          if (place?.pref && !sel.value) sel.value = String(place.pref);
        },
      });
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      'ai-food': async (el) => {
        const form = el.closest('form');
        const first = picker.ids()[0];
        if (!first) return formError(form, 'Thêm ảnh món ăn trước, rồi AI mới nhận ra được.');
        if (!needAi()) return undefined;
        return busy(el, async () => {
          const r = foodResult(await askJson(foodPrompt(await photoDataUrl(first, 1024))));
          if (!r.name) return toast('AI không nhận ra món này. Bạn tự điền nhé.');
          const fill = (key, value) => {
            if (value != null && value !== '' && !String(form.elements[key].value).trim()) form.elements[key].value = value;
          };
          fill('name', r.name);
          fill('price', r.price);
          fill('notes', joinText([r.nameVi !== r.name ? r.nameVi : '', r.note], ': '));
          if (form.elements.kind.value === 'other') form.elements.kind.value = r.kind;
          form.dataset.dirty = '1';
          return toast(r.confidence < 0.5 ? 'AI đã điền nhưng không chắc lắm. Hãy kiểm tra lại.' : 'AI đã điền tên và loại món. Hãy xem lại.');
        });
      },
      delete: async () => {
        if (!(await confirmDialog(`Xoá món “${food.name}”?`, { ok: 'Xoá', danger: true }))) return;
        saved = true;
        await store.remove('foods', food.id);
        closeSheet({ deleted: true });
        toast('Đã xoá món ăn.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên món.');
          return;
        }
        const out = await store.save('foods', {
          ...(food || {}), name: f.name, kind: f.kind, pref: f.pref || null, wish: !!f.wish, placeId: f.placeId || null, shop: f.placeId ? '' : f.placeName,
          date: f.wish ? '' : isYmd(f.date) ? f.date : today(), price: f.price, taste: f.taste, value: f.value, service: f.service,
          specialty: !!f.specialty, best: !!f.best && !f.wish, notes: f.notes, photoIds: picker.ids(),
        });
        await picker.commit();
        saved = true;
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã ghi món ăn.' : 'Đã lưu món ăn.');
      },
    },
  });
}

function foodRow(f) {
  const k = foodKind(f.kind);
  const where = store.get('places', f.placeId)?.name || f.shop;
  const score = overall(f);
  return html`<li><button type="button" class="row" data-act="edit" data-id="${f.id}">
    <span class="badge${f.wish ? ' wish' : ''}">${k.glyph}</span>
    <span class="row-main"><span class="row-title">${f.name}${f.best ? html` <span class="tag hot">ngon nhất</span>` : ''}${f.specialty ? html` <span class="tag">đặc sản</span>` : ''}</span>
    <span class="row-meta">${joinText([where, f.pref ? prefShortJa(f.pref) : '', f.date ? fmtDate(f.date) : '', f.price ? fmtYen(f.price) : ''], ' / ')}</span>
    ${score ? html`<span class="row-meta">${stars(score)} <span class="small">${joinText([f.taste ? `vị ${f.taste}` : '', f.value ? `đáng tiền ${f.value}` : '', f.service ? `phục vụ ${f.service}` : ''])}</span></span>` : ''}</span>
    ${f.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(f.photoIds[0])}</span>` : ''}
  </button></li>`;
}

/** Nội dung tab món ăn trong màn hình Nhật ký. */
export function foodTab(wish) {
  const foods = store.all('foods');
  const list = foods.filter((f) => !!f.wish === wish).filter((f) => !ui.kind || (f.kind || 'other') === ui.kind)
    .filter((f) => matches(ui.q, [f.name, f.shop, store.get('places', f.placeId)?.name, f.notes]))
    .sort((a, b) => (ui.sort === 'best' ? Number(b.best || 0) - Number(a.best || 0) || overall(b) - overall(a) : 0) || (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const result = () => (list.length ? html`<ul class="list">${list.map(foodRow)}</ul>` : foods.some((f) => !!f.wish === wish) ? html`<p class="lede small">Không có món nào khớp.</p>`
    : wish ? emptyState('Chưa có món muốn thử', 'Lưu món nghe kể hoặc thấy trên mạng để lần sau đi ăn.')
      : emptyState('Chưa có món nào', 'Chụp món vừa ăn, AI điền tên và loại món, bạn chấm điểm rồi lưu.'));
  return {
    body: html`<div class="stack">
      <label class="search">${icon('search', 18)}<input type="search" value="${ui.q}" placeholder="Tìm món, quán…" aria-label="Tìm món ăn" data-input="q"></label>
      <div class="filters">
        <select aria-label="Loại món" data-change="kind"><option value="">Mọi loại món</option>${FOOD_KINDS.map((k) => html`<option value="${k.id}"${attr('selected', ui.kind === k.id)}>${k.vi}</option>`)}</select>
        ${wish ? '' : html`<select aria-label="Sắp xếp" data-change="sort"><option value="">Mới nhất</option><option value="best"${attr('selected', ui.sort === 'best')}>Ngon nhất</option></select>`}
      </div>
      ${result()}
    </div>`,
    actions: {
      add: () => openFoodForm(null, { wish }),
      edit: (el) => openFoodForm(store.get('foods', el.dataset.id)),
      kind: (el) => {
        ui.kind = el.value;
        rerender();
      },
      sort: (el) => {
        ui.sort = el.value;
        rerender();
      },
      q: (el) => {
        ui.q = el.value;
        clearTimeout(ui.timer);
        ui.timer = setTimeout(() => {
          rerender();
          requestAnimationFrame(() => {
            const input = document.querySelector('[data-input="q"]');
            if (input) {
              input.focus();
              input.setSelectionRange(input.value.length, input.value.length);
            }
          });
        }, 250);
      },
    },
  };
}
