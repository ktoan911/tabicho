// Nhật ký ẩm thực: món đã thử, món muốn thử, đặc sản 47 tỉnh, quà đặc sản.

import { html, icon, joinText, attr, $ } from '../dom.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { fmtYen, matches } from '../lib/text.js';
import { FOOD_KINDS, foodKind, SPECIALTIES, specialtiesOf, overall, foodStats } from '../lib/food.js';
import { REGIONS, PREFS, prefShortJa } from '../data/prefectures.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, photoImg, stars, progressBar, rerender } from './core.js';
import { createPhotoPicker, placeField, wirePlaceField, prefOptions } from './widgets.js';
import { quickCreatePlace } from './place-form.js';

const ui = { kind: '', q: '' };

export function openFoodForm(food = null, preset = {}) {
  const isNew = !food;
  const f0 = { kind: 'other', date: today(), photoIds: [], wish: false, ...preset, ...(food || {}) };
  let picker = null;
  let saved = false;
  return openSheet({
    title: isNew ? 'Thêm món ăn' : 'Sửa món ăn',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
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
      <div class="field full"><span class="label">Ảnh</span><div class="photo-picker" data-photos></div></div>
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
    ${score ? html`<span class="row-meta">${stars(score)} <span class="small">vị ${f.taste || '–'}, đáng tiền ${f.value || '–'}, phục vụ ${f.service || '–'}</span></span>` : ''}</span>
    ${f.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(f.photoIds[0])}</span>` : ''}
  </button></li>`;
}

export function view(params, query = {}) {
  const foods = store.all('foods');
  const s = foodStats(foods);
  const tab = ['tried', 'wish', 'prefs'].includes(query.t) ? query.t : 'tried';
  const list = foods.filter((f) => (tab === 'wish' ? f.wish : !f.wish)).filter((f) => !ui.kind || (f.kind || 'other') === ui.kind)
    .filter((f) => matches(ui.q, [f.name, f.shop, store.get('places', f.placeId)?.name, f.notes]))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));

  const prefsTab = () => html`<div class="stack">
    <div class="progress-line">${progressBar(s.prefs, 47, 'Tỉnh đã thử đặc sản')}<span class="num">${s.prefs}/47 tỉnh</span></div>
    <p class="lede small">Mỗi tỉnh có hai món gợi ý. Chạm một món để ghi là đã thử hoặc muốn thử. Tỉnh được tính khi bạn có ít nhất một món đánh dấu “đặc sản địa phương” ở đó.</p>
    ${REGIONS.map((r) => {
      const prefs = PREFS.filter((p) => p.region === r.id);
      const doneHere = prefs.filter((p) => foods.some((f) => !f.wish && f.specialty && Number(f.pref) === p.code)).length;
      return html`<details class="group"${attr('open', doneHere > 0)}>
        <summary><span>${r.vi} <span class="reading">${r.ja}</span></span><span class="num small">${doneHere}/${prefs.length}</span></summary>
        <ul class="list flat">${prefs.map((p) => html`<li class="row">
          <span class="badge sm${foods.some((f) => !f.wish && f.specialty && Number(f.pref) === p.code) ? ' done' : ' off'}">${p.short.slice(0, 1)}</span>
          <span class="row-main"><span class="row-title">${p.romaji} <span class="reading">${p.ja}</span></span>
          <span class="chips">${specialtiesOf(p.code, foods).map((d) => html`<button type="button" class="chip-btn${d.tried ? ' on' : d.wish ? ' half' : ''}" data-act="dish" data-pref="${p.code}" data-ja="${d.ja}" data-food="${d.foodId || ''}">${d.tried ? icon('check', 14) : ''}<span>${d.name}</span></button>`)}</span></span>
        </li>`)}</ul>
      </details>`;
    })}
  </div>`;

  const body = html`<div class="stack-lg">
    <div class="stat-grid">
      <div class="stat"><div class="v num">${s.tried}</div><div class="l">món đã thử</div></div>
      <div class="stat"><div class="v num">${s.wish}</div><div class="l">món muốn thử</div></div>
      <div class="stat"><div class="v num">${s.prefs}<small>/47</small></div><div class="l">tỉnh đã thử đặc sản</div></div>
      <div class="stat"><div class="v num">${s.spent ? fmtYen(s.spent) : '¥0'}</div><div class="l">đã chi cho ăn uống</div></div>
    </div>
    <nav class="tabs" aria-label="Nhật ký ẩm thực">
      <a href="#/food"${tab === 'tried' ? html` aria-current="true"` : ''}>Đã thử</a>
      <a href="#/food?t=wish"${tab === 'wish' ? html` aria-current="true"` : ''}>Muốn thử</a>
      <a href="#/food?t=prefs"${tab === 'prefs' ? html` aria-current="true"` : ''}>Đặc sản 47 tỉnh</a>
    </nav>
    ${tab === 'prefs' ? prefsTab() : html`<div class="stack">
      <div class="toolbar">
        <label class="search">${icon('search', 18)}<input type="search" value="${ui.q}" placeholder="Tìm món, quán…" aria-label="Tìm món ăn" data-input="q"></label>
      </div>
      <form class="filters" data-change="kind"><select name="kind" aria-label="Loại món"><option value="">Mọi loại món</option>${FOOD_KINDS.map((k) => html`<option value="${k.id}"${attr('selected', ui.kind === k.id)}>${k.vi}</option>`)}</select></form>
      ${tab === 'tried' && s.best.length && !ui.q && !ui.kind ? html`<p class="lede small">Ngon nhất từng ăn: ${joinText(s.best.slice(0, 4).map((f) => f.name))}.</p>` : ''}
      ${list.length ? html`<ul class="list">${list.map(foodRow)}</ul>` : foods.length ? html`<p class="lede small">Không có món nào khớp.</p>`
        : emptyState('Chưa có món nào', 'Ghi lại món đã ăn, chấm điểm vị, giá và phục vụ, và lập danh sách những món muốn thử ở từng tỉnh.')}
    </div>`}
  </div>
  <button type="button" class="fab" data-act="add">${icon('plus')}<span>Món ăn</span></button>`;

  return {
    title: 'Nhật ký ẩm thực',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      add: () => openFoodForm(null, { wish: tab === 'wish' }),
      edit: (el) => openFoodForm(store.get('foods', el.dataset.id)),
      kind: (form) => {
        ui.kind = form.elements.kind.value;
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
      dish: (el) => {
        if (el.dataset.food) {
          openFoodForm(store.get('foods', el.dataset.food));
          return;
        }
        const code = Number(el.dataset.pref);
        const d = SPECIALTIES.get(code).find((x) => x.ja === el.dataset.ja);
        openFoodForm(null, { name: d.ja, kind: d.kind, pref: code, specialty: true, notes: d.name });
      },
    },
  };
}
