// Tab Goshuin: album dấu (và các loại dấu khác đã lưu), thêm bằng ảnh, danh sách chùa và đền.

import { html, raw, icon, $, joinText, attr } from '../dom.js';
import { KINDS, WRITTEN, LIMITED_TYPES, byId, isFaith } from '../models.js';
import { buildIndex } from '../lib/stats.js';
import { today, isYmd, fmtDate, yearOf } from '../lib/dates.js';
import { matches, fmtYen } from '../lib/text.js';
import { goshuinPrompt, goshuinResult } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog, photoImg, viewPhoto, emptyState, rerender, hydratePhotos, more } from './core.js';
import { createPhotoPicker, placeField, wirePlaceField, placeRow, filterButton, filterOpen, toggleFilters } from './widgets.js';
import { quickCreatePlace, openPlaceForm } from './place-form.js';
import { aiButton, needAi, askJson, photoDataUrl } from './ai-ui.js';

export function allKinds() {
  return [...KINDS, ...store.all('kinds').map((k) => ({ id: k.id, name: k.name, ja: '', glyph: k.glyph || '集', custom: true }))];
}
export const kindOf = (id) => allKinds().find((k) => k.id === id) || { id, name: 'Vật sưu tầm', ja: '', glyph: '集' };

/** Ô ảnh trong lưới sưu tập. */
export function itemTile(it) {
  const name = store.placeNameOf(it) || it.title || kindOf(it.kind).name;
  const kind = kindOf(it.kind);
  return html`<button type="button" data-act="item" data-id="${it.id}" class="photo" aria-label="${kind.name}: ${name}, ${fmtDate(it.date)}">
    ${it.photoIds?.[0] ? photoImg(it.photoIds[0], 'thumb', '') : html`<span class="nophoto"><span class="seal" aria-hidden="true">${kind.glyph}</span><span>${name}</span></span>`}
    ${it.limited ? html`<span class="flag">giới hạn</span>` : ''}
    <span class="cap"><strong>${name}</strong>${fmtDate(it.date)}</span>
  </button>`;
}

/** Xem một vật sưu tầm. */
export function openItem(id) {
  const it = store.get('items', id);
  if (!it) return Promise.resolve();
  const kind = kindOf(it.kind);
  const place = store.get('places', it.placeId);
  const book = store.get('books', it.bookId);
  const rows = [
    ['Loại', joinText([kind.name, kind.ja], ' / ')],
    ['Nơi nhận', place ? html`<a href="#/places/${place.id}" data-act="go">${place.name}</a>` : it.placeName],
    ['Ngày', fmtDate(it.date)],
    ['Tên / nội dung', it.title],
    ['Phí', it.fee ? fmtYen(it.fee) : ''],
    ['Cách viết', byId(WRITTEN, it.written) ? `${byId(WRITTEN, it.written).vi} (${byId(WRITTEN, it.written).ja})` : ''],
    ['Bản giới hạn', it.limited ? (byId(LIMITED_TYPES, it.limitedType) ? `${byId(LIMITED_TYPES, it.limitedType).vi} (${byId(LIMITED_TYPES, it.limitedType).ja})` : 'Có') : ''],
    ['Sổ', book ? html`${book.name}${it.page ? `, trang ${it.page}${it.spread ? `–${it.page + 1}` : ''}` : ''}` : ''],
    ['Khổ', it.spread ? 'Hai trang liền (見開き)' : ''],
    ['Ghi chú', it.notes],
  ].filter(([, v]) => v);
  return openSheet({
    title: store.placeNameOf(it) || kind.name,
    tall: true,
    body: html`<div class="stack">
      ${it.photoIds?.length ? html`<div class="photo-strip">${it.photoIds.map((pid) => html`<button type="button" class="photo" style="width:${it.photoIds.length === 1 ? '100%' : '70%'};height:auto" data-act="photo" data-id="${pid}" aria-label="Phóng to ảnh">${photoImg(pid, 'full', '')}</button>`)}</div>` : ''}
      <dl class="kv plate">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>
      <div class="btn-row end">
        <button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>
        <button type="button" class="btn btn-primary" data-act="edit">${icon('edit', 18)}<span>Sửa</span></button>
      </div>
    </div>`,
    actions: {
      photo: (el) => viewPhoto(el.dataset.id, store.placeNameOf(it)),
      go: (el) => {
        closeSheet();
        location.hash = el.getAttribute('href');
      },
      edit: () => {
        closeSheet();
        openItemForm(it);
      },
      delete: async () => {
        if (!(await confirmDialog('Xoá mục này cùng ảnh của nó?', { ok: 'Xoá', danger: true }))) return;
        await store.remove('items', it.id);
        closeSheet();
        toast('Đã xoá.');
      },
    },
  });
}

/**
 * Form thêm/sửa vật sưu tầm.
 * @param {object|null} item
 * @param {object} preset {kind, placeId, date}
 */
export function openItemForm(item = null, preset = {}) {
  const isNew = !item;
  const it = { kind: 'goshuin', date: today(), photoIds: [], ...preset, ...(item || {}) };
  const kinds = allKinds();
  const presetPlace = store.get('places', it.placeId);
  if (isNew && it.kind === 'goshuin' && it.fee == null && presetPlace?.goshuin?.fee) it.fee = presetPlace.goshuin.fee;
  let picker = null;
  let saved = false;
  let dateTouched = !isNew || !!preset.date;

  const goshuinOnly = (inner) => html`<div class="full form" data-goshuin${attr('hidden', it.kind !== 'goshuin')}>${inner}</div>`;

  return openSheet({
    title: isNew ? (it.kind === 'goshuin' ? 'Thêm goshuin' : 'Thêm vật sưu tầm') : it.kind === 'goshuin' ? 'Sửa goshuin' : 'Sửa vật sưu tầm',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      <div class="field full"><span class="label">Ảnh</span><div data-photos></div></div>
      <div class="full" data-ai-row${attr('hidden', it.kind !== 'goshuin')}>
        ${aiButton('ai-read', 'Đọc goshuin từ ảnh bằng AI')}
        <div data-ai-out class="stack" style="margin-top:8px"></div>
      </div>
      ${placeField({ placeId: it.placeId, placeName: it.placeName, label: 'Nơi nhận' })}
      ${field({ name: 'date', half: true, label: 'Ngày nhận', type: 'date', value: it.date, required: true, max: today() })}
      ${field({ name: 'fee', half: true, label: 'Phí', type: 'number', value: it.fee, suffix: 'yên', min: 0, step: 50, inputmode: 'numeric' })}
      ${isNew ? field({ name: 'alsoVisit', label: 'Ghi luôn một lượt ghé nơi này vào ngày đó', type: 'checkbox', value: true, full: true }) : ''}
      ${more('Loại dấu, nội dung, ghi chú', html`
      ${field({ name: 'kind', label: 'Loại', type: 'select', value: it.kind, options: kinds.map((k) => [k.id, k.ja ? `${k.name} (${k.ja})` : k.name]), full: true })}
      ${field({ name: 'title', label: 'Tên hoặc nội dung chính', value: it.title, full: true, placeholder: 'Ví dụ: 大悲閣, bản mùa thu', lang: 'ja' })}
      ${goshuinOnly(html`
        ${field({ name: 'written', label: 'Cách viết', type: 'select', value: it.written || '', options: [['', 'Chưa rõ'], ...WRITTEN.map((w) => [w.id, `${w.vi} (${w.ja})`])] })}
        ${field({ name: 'limitedType', label: 'Loại giới hạn', type: 'select', value: it.limited ? it.limitedType || 'other' : '', options: [['', 'Bản thường'], ...LIMITED_TYPES.map((l) => [l.id, `${l.vi} (${l.ja})`])] })}
      `)}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: it.notes, full: true, rows: 3 })}
      `, { open: it.kind !== 'goshuin' || (!isNew && !!(it.title || it.written || it.limited || it.notes)) })}
      <div class="btn-row end">
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu</button>
      </div>
    </form>`,
    onMount: (el) => {
      const form = $('form', el);
      form.elements.date.addEventListener('input', () => { dateTouched = true; });
      form.elements.kind.addEventListener('change', () => {
        const isG = form.elements.kind.value === 'goshuin';
        $('[data-goshuin]', form).hidden = !isG;
        $('[data-ai-row]', form).hidden = !isG;
      });
      picker = createPhotoPicker($('[data-photos]', el), it.photoIds, {
        max: 4,
        onMeta: (meta) => {
          if (isNew && !dateTouched && meta.takenAt && meta.takenAt <= today() && meta.takenAt !== form.elements.date.value) {
            form.elements.date.value = meta.takenAt;
            toast(`Đã lấy ngày chụp ${fmtDate(meta.takenAt)} từ ảnh.`);
          }
        },
      });
      el._place = wirePlaceField(el, {
        createPlace: (name) => quickCreatePlace(name, { status: 'visited', date: form.elements.date.value || today(), category: form.elements.kind.value === 'gojoin' || form.elements.kind.value === 'castle100' ? 'castle' : 'temple' }),
        onChange: (place) => {
          if (isNew && place?.goshuin?.fee && !form.elements.fee.value && form.elements.kind.value === 'goshuin') form.elements.fee.value = place.goshuin.fee;
        },
      });
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      'ai-read': async (el) => {
        const form = el.closest('form');
        const out = $('[data-ai-out]', form);
        const first = picker.ids()[0];
        if (!first) {
          formError(form, 'Thêm ảnh goshuin trước, rồi AI mới đọc được.');
          return;
        }
        if (!needAi()) return;
        await busy(el, async () => {
          const r = goshuinResult(await askJson(goshuinPrompt(await photoDataUrl(first, 1400))));
          const lines = [
            r.placeName ? `Nơi: ${r.placeName}${r.placeReading ? ` (${r.placeReading})` : ''}` : 'Không đọc được tên chùa/đền.',
            r.dateText ? `Ngày viết: ${r.dateText}${r.date ? ` → ${fmtDate(r.date)}` : ''}` : '',
            r.centerText ? `Chữ chính: ${r.centerText}` : '',
            r.explain,
          ].filter(Boolean);
          out.innerHTML = html`<div class="ai-box"><h4>AI đọc được (độ chắc ${Math.round(r.confidence * 100)}%)</h4>${lines.join('\n')}</div>
            <p class="ai-note">Chữ thư pháp rất khó đọc nên AI có thể sai. Hãy đối chiếu với ảnh trước khi lưu.</p>`.s;
          if (r.date && (!dateTouched || isNew)) {
            form.elements.date.value = r.date;
            dateTouched = true;
          }
          if (r.centerText && !form.elements.title.value.trim()) form.elements.title.value = r.centerText;
          if (r.explain && !form.elements.notes.value.trim()) form.elements.notes.value = r.explain;
          if (r.placeName && !form.elements.placeId.value && !form.elements.placeName.value) {
            const existing = store.findPlaceByName(r.placeName);
            form.closest('.sheet')._place.set(existing || null, existing ? '' : r.placeName);
          }
          form.dataset.dirty = '1';
        });
      },
      save: async (form) => {
        const f = readForm(form);
        if (!isYmd(f.date)) {
          formError(form, 'Chọn ngày nhận.');
          return;
        }
        if (f.date > today()) {
          formError(form, 'Ngày nhận không thể ở tương lai.');
          return;
        }
        const isG = f.kind === 'goshuin';
        const record = {
          ...(item || {}),
          kind: f.kind, placeId: f.placeId || null, placeName: f.placeId ? '' : f.placeName, date: f.date, fee: f.fee, title: f.title, notes: f.notes,
          written: isG ? f.written : '', limited: isG && !!f.limitedType, limitedType: isG ? f.limitedType : '',
          photoIds: picker.ids(),
        };
        const out = await store.save('items', record);
        await picker.commit();
        saved = true;
        if (isNew && f.alsoVisit && record.placeId && !store.all('visits').some((v) => v.placeId === record.placeId && v.date === record.date)) {
          await store.addVisit(record.placeId, { date: record.date });
        }
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã thêm vào bộ sưu tập.' : 'Đã lưu.');
      },
    },
  });
}

// ---------- Album ----------

const ui = { show: 'album', q: '', year: '', faith: '', kind: '', need: '' };

function filtered() {
  return store.all('items').filter((it) => {
    if (ui.kind && it.kind !== ui.kind) return false;
    if (ui.year && String(yearOf(it.date)) !== ui.year) return false;
    const place = store.get('places', it.placeId);
    if (ui.faith && place?.category !== ui.faith) return false;
    return matches(ui.q, [place?.name, place?.reading, place?.alias, it.placeName, it.title, it.notes, kindOf(it.kind).name]);
  }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function result() {
  if (!store.all('items').length) {
    return emptyState('Chưa có goshuin nào', 'Chụp ảnh goshuin vừa nhận và thêm vào đây.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('plus', 18)}<span>Thêm goshuin</span></button>`);
  }
  const list = filtered();
  if (!list.length) return emptyState('Không có gì khớp bộ lọc', 'Thử bỏ bớt bộ lọc.', html`<button type="button" class="btn" data-act="reset">Bỏ hết bộ lọc</button>`);
  const fee = list.reduce((n, it) => n + (Number(it.fee) || 0), 0);
  return html`<p class="count-line">${list.length} mục${fee ? `, tổng phí ${fmtYen(fee)}` : ''}</p><div class="photo-grid">${list.map(itemTile)}</div>`;
}

// ---------- Chùa và đền ----------

const NEED = { visited: 'Đã đến', none: 'Đã đến, chưa có goshuin', wish: 'Muốn đi' };

function temples() {
  const idx = buildIndex(store.snapshot());
  const stamps = new Map();
  for (const it of store.all('items')) if (it.placeId) stamps.set(it.placeId, (stamps.get(it.placeId) || 0) + 1);
  const all = store.all('places').filter((p) => isFaith(p.category)).map((p) => ({ p, visited: idx.visited(p.id), n: stamps.get(p.id) || 0, last: idx.lastVisit(p.id) || '' }));
  const list = all.filter((x) => (!ui.faith || x.p.category === ui.faith)
    && (ui.need === 'visited' ? x.visited : ui.need === 'none' ? x.visited && !x.n : ui.need === 'wish' ? x.p.wish || !x.visited : true)
    && matches(ui.q, [x.p.name, x.p.reading, x.p.alias, x.p.city]));
  list.sort((a, b) => b.last.localeCompare(a.last) || a.p.name.localeCompare(b.p.name, 'ja'));
  return { idx, all, list };
}

function templeResult() {
  const { idx, all, list } = temples();
  if (!all.length) return emptyState('Chưa có chùa hay đền nào', 'Thêm nơi đã đến hoặc muốn đến, kể cả khi chưa có goshuin.', html`<button type="button" class="btn btn-primary" data-act="add-temple">${icon('plus', 18)}<span>Thêm chùa, đền</span></button>`);
  if (!list.length) return emptyState('Không có gì khớp bộ lọc', 'Thử bỏ bớt bộ lọc.', html`<button type="button" class="btn" data-act="reset">Bỏ hết bộ lọc</button>`);
  const been = all.filter((x) => x.visited);
  const count = (cat) => been.filter((x) => x.p.category === cat).length;
  return html`<p class="count-line">Đã đến ${count('temple')} chùa và ${count('shrine')} đền, ${been.filter((x) => !x.n).length} nơi chưa có goshuin.</p>
    <ul class="list">${list.map((x) => placeRow(x.p, idx, { extra: x.n ? `${x.n} goshuin` : x.visited ? 'chưa có goshuin' : '' }))}</ul>`;
}

export function goshuinView() {
  const all = store.all('items');
  const temple = ui.show === 'temples';
  const active = ui.faith || (temple ? ui.need : ui.year || ui.kind);
  const draw = temple ? templeResult : result;
  const years = [...new Set(all.map((it) => yearOf(it.date)).filter(Boolean))].sort((a, b) => b - a);
  const kinds = [...new Set(all.map((it) => it.kind))].map(kindOf);
  const sel = (key, options, label) => html`<select aria-label="${label}" data-change="set" data-key="${key}">${options.map(([v, l]) => html`<option value="${v}"${ui[key] === String(v) ? raw(' selected') : ''}>${l}</option>`)}</select>`;
  return {
    title: 'Goshuin',
    tab: 'goshuin',
    body: html`<div class="stack">
      <div class="seg" role="group" aria-label="Xem">${[['album', 'Goshuin'], ['temples', 'Chùa và đền']].map(([v, l]) => html`<button type="button" data-act="show" data-v="${v}" aria-pressed="${String(ui.show === v)}">${l}</button>`)}</div>
      <div class="toolbar">
        <div class="search-row"><div class="search">${icon('search')}<input type="search" value="${ui.q}" placeholder="${temple ? 'Tìm chùa, đền…' : 'Tìm theo nơi nhận, nội dung…'}" aria-label="${temple ? 'Tìm chùa, đền' : 'Tìm goshuin'}" data-input="q" autocomplete="off"></div>${filterButton(ui, active)}</div>
        ${filterOpen(ui, active) ? html`<div class="filters">
          ${temple ? sel('need', [['', 'Tất cả'], ...Object.entries(NEED)], 'Tình trạng') : sel('year', [['', 'Mọi năm'], ...years.map((y) => [y, y])], 'Năm')}
          ${sel('faith', [['', 'Chùa và đền'], ['temple', 'Chỉ chùa'], ['shrine', 'Chỉ đền']], 'Chùa hay đền')}
          ${!temple && kinds.length > 1 ? sel('kind', [['', 'Mọi loại dấu'], ...kinds.map((k) => [k.id, k.name])], 'Loại') : ''}
        </div>` : ''}
      </div>
      <div id="it-result" class="stack">${draw()}</div>
    </div>
    <button type="button" class="fab" data-act="${temple ? 'add-temple' : 'add'}">${icon('plus')}<span>${temple ? 'Chùa, đền' : 'Goshuin'}</span></button>`,
    actions: {
      filters: () => toggleFilters(ui, active),
      q: (el) => {
        ui.q = el.value;
        $('#it-result').innerHTML = draw().s;
        hydratePhotos($('#it-result'));
      },
      set: (el) => {
        ui[el.dataset.key] = el.value;
        rerender();
      },
      reset: () => {
        Object.assign(ui, { q: '', year: '', faith: '', kind: '', need: '' });
        rerender();
      },
      show: (el) => {
        ui.show = el.dataset.v;
        rerender();
      },
      'add-temple': async () => {
        const p = await openPlaceForm(null, { category: ui.faith || 'temple' });
        if (p && !p.deleted) location.hash = `#/places/${p.id}`;
      },
      item: (el) => openItem(el.dataset.id),
      add: () => openItemForm(null, { kind: 'goshuin' }),
    },
  };
}
