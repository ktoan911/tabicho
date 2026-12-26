// Vật sưu tầm: goshuin (trong mục Chùa đền) và các loại dấu, thẻ khác.

import { html, raw, icon, $, joinText, attr } from '../dom.js';
import { KINDS, WRITTEN, LIMITED_TYPES, byId } from '../models.js';
import { today, isYmd, fmtDate, yearOf } from '../lib/dates.js';
import { matches, fmtYen } from '../lib/text.js';
import { nextFreePage, pageConflict } from '../lib/collection.js';
import { goshuinPrompt, goshuinResult } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog, photoImg, viewPhoto, emptyState, rerender, hydratePhotos } from './core.js';
import { createPhotoPicker, placeField, wirePlaceField } from './widgets.js';
import { quickCreatePlace } from './place-form.js';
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
    ['Sổ', book ? html`<a href="#/temple/books/${book.id}" data-act="go">${book.name}</a>${it.page ? `, trang ${it.page}${it.spread ? `–${it.page + 1}` : ''}` : ''}` : ''],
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
        if (!(await confirmDialog('Xoá vật sưu tầm này cùng ảnh của nó?', { ok: 'Xoá', danger: true }))) return;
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
 * @param {object} preset {kind, placeId, bookId, date}
 */
export function openItemForm(item = null, preset = {}) {
  const isNew = !item;
  const it = { kind: 'goshuin', date: today(), photoIds: [], ...preset, ...(item || {}) };
  const kinds = allKinds();
  const books = store.all('books').filter((b) => !b.finished || b.id === it.bookId);
  const presetPlace = store.get('places', it.placeId);
  if (isNew && it.kind === 'goshuin' && it.fee == null && presetPlace?.goshuin?.fee) it.fee = presetPlace.goshuin.fee;
  if (isNew && it.kind === 'goshuin' && !it.bookId) {
    const active = store.all('books').filter((b) => !b.finished).sort((a, b) => (b.startedDate || '').localeCompare(a.startedDate || ''));
    if (active.length === 1) it.bookId = active[0].id;
  }
  let picker = null;
  let saved = false;
  let dateTouched = !isNew || !!preset.date;

  const goshuinOnly = (inner) => html`<div class="full form" data-goshuin${attr('hidden', it.kind !== 'goshuin')}>${inner}</div>`;

  return openSheet({
    title: isNew ? (it.kind === 'goshuin' ? 'Thêm goshuin' : 'Thêm vật sưu tầm') : 'Sửa vật sưu tầm',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      <div class="field full"><span class="label">Ảnh</span><div data-photos></div></div>
      <div class="full" data-ai-row${attr('hidden', it.kind !== 'goshuin')}>
        ${aiButton('ai-read', 'Đọc goshuin từ ảnh bằng AI')}
        <div data-ai-out class="stack" style="margin-top:8px"></div>
      </div>
      ${field({ name: 'kind', label: 'Loại', type: 'select', value: it.kind, options: kinds.map((k) => [k.id, k.ja ? `${k.name} (${k.ja})` : k.name]), full: true })}
      ${placeField({ placeId: it.placeId, placeName: it.placeName, label: 'Nơi nhận' })}
      ${field({ name: 'date', label: 'Ngày nhận', type: 'date', value: it.date, required: true, max: today() })}
      ${field({ name: 'fee', label: 'Phí', type: 'number', value: it.fee, suffix: 'yên', min: 0, step: 50, inputmode: 'numeric' })}
      ${field({ name: 'title', label: 'Tên hoặc nội dung chính', value: it.title, full: true, placeholder: 'Ví dụ: 大悲閣, bản mùa thu', lang: 'ja' })}
      ${goshuinOnly(html`
        ${field({ name: 'written', label: 'Cách viết', type: 'select', value: it.written || '', options: [['', 'Chưa rõ'], ...WRITTEN.map((w) => [w.id, `${w.vi} (${w.ja})`])] })}
        ${field({ name: 'limitedType', label: 'Loại giới hạn', type: 'select', value: it.limited ? it.limitedType || 'other' : '', options: [['', 'Bản thường'], ...LIMITED_TYPES.map((l) => [l.id, `${l.vi} (${l.ja})`])] })}
        ${field({ name: 'bookId', label: 'Sổ goshuincho', type: 'select', value: it.bookId || '', options: [['', 'Không ở trong sổ'], ...books.map((b) => [b.id, b.name])] })}
        ${field({ name: 'page', label: 'Trang số', type: 'number', value: it.page, min: 1, step: 1, inputmode: 'numeric', hint: 'Để trống nếu chưa muốn đánh số.' })}
        ${field({ name: 'spread', label: 'Chiếm hai trang liền (見開き)', type: 'checkbox', value: it.spread, full: true })}
      `)}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: it.notes, full: true, rows: 3 })}
      ${isNew ? field({ name: 'alsoVisit', label: 'Ghi luôn một lượt ghé nơi này vào ngày đó', type: 'checkbox', value: true, full: true, hint: 'Bỏ qua nếu ngày đó đã có lượt ghé.' }) : ''}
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
      const suggestPage = () => {
        const book = store.get('books', form.elements.bookId.value);
        if (book && !form.elements.page.value) {
          const p = nextFreePage(book, store.all('items').filter((x) => x.id !== it.id), form.elements.spread.checked);
          if (p) form.elements.page.value = p;
        }
      };
      form.elements.bookId.addEventListener('change', suggestPage);
      if (isNew) suggestPage();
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
        const page = isG && f.bookId && Number.isInteger(f.page) && f.page >= 1 ? f.page : null;
        if (isG && f.bookId && f.page != null && page == null) {
          formError(form, 'Số trang phải là số nguyên từ 1 trở lên.');
          return;
        }
        if (page) {
          const book = store.get('books', f.bookId);
          if (book?.totalPages && page + (f.spread ? 1 : 0) > book.totalPages) {
            formError(form, `Sổ “${book.name}” chỉ có ${book.totalPages} trang.`);
            return;
          }
          const clash = book && pageConflict(book, store.all('items'), page, !!f.spread, it.id);
          if (clash && !(await confirmDialog(`Trang ${page} của sổ này đã có goshuin của ${store.placeNameOf(clash) || 'nơi khác'}. Vẫn lưu?`, { ok: 'Vẫn lưu' }))) return;
        }
        const record = {
          ...(item || {}),
          kind: f.kind, placeId: f.placeId || null, placeName: f.placeId ? '' : f.placeName, date: f.date, fee: f.fee, title: f.title, notes: f.notes,
          written: isG ? f.written : '', limited: isG && !!f.limitedType, limitedType: isG ? f.limitedType : '',
          spread: isG && !!f.spread, bookId: isG ? f.bookId || null : null, page,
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

// ---------- Màn hình lưới sưu tập ----------

const ui = { goshuin: { q: '', year: '', book: '', limited: false, faith: '' }, others: { q: '', year: '', kind: '' } };

function grid(list) {
  return html`<div class="photo-grid">${list.map((it) => itemTile(it))}</div>`;
}

function filterItems(scope) {
  const s = ui[scope];
  const year = s.year ? Number(s.year) : null;
  return store.all('items').filter((it) => {
    if (scope === 'goshuin' ? it.kind !== 'goshuin' : it.kind === 'goshuin') return false;
    if (scope === 'others' && s.kind && it.kind !== s.kind) return false;
    if (year && yearOf(it.date) !== year) return false;
    if (scope === 'goshuin') {
      if (s.book === 'none' ? it.bookId : s.book && it.bookId !== s.book) return false;
      if (s.limited && !it.limited) return false;
      if (s.faith && store.get('places', it.placeId)?.category !== s.faith) return false;
    }
    const place = store.get('places', it.placeId);
    return matches(s.q, [place?.name, place?.reading, place?.alias, it.placeName, it.title, it.notes, kindOf(it.kind).name]);
  }).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function yearsOf(list) {
  return [...new Set(list.map((it) => yearOf(it.date)).filter(Boolean))].sort((a, b) => b - a);
}

function result(scope) {
  const list = filterItems(scope);
  const total = store.all('items').filter((it) => (scope === 'goshuin' ? it.kind === 'goshuin' : it.kind !== 'goshuin')).length;
  if (!total) {
    return scope === 'goshuin'
      ? emptyState('Chưa có goshuin nào', 'Chụp ảnh goshuin vừa nhận và thêm vào đây.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('plus', 18)}<span>Thêm goshuin</span></button>`)
      : emptyState('Chưa có vật sưu tầm nào', 'Gojōin, dấu 100 lâu đài, tetsuin, dấu nhà ga, manhole card, dam card… đều lưu được ở đây.', html`<button type="button" class="btn btn-primary" data-act="add">${icon('plus', 18)}<span>Thêm vật sưu tầm</span></button>`);
  }
  if (!list.length) return emptyState('Không có gì khớp bộ lọc', 'Thử bỏ bớt bộ lọc.', html`<button type="button" class="btn" data-act="reset">Bỏ hết bộ lọc</button>`);
  const fee = list.reduce((n, it) => n + (Number(it.fee) || 0), 0);
  return html`<p class="count-line">${list.length} ${scope === 'goshuin' ? 'goshuin' : 'vật sưu tầm'}${fee ? `, tổng phí ${fmtYen(fee)}` : ''}</p>${grid(list)}`;
}

function collectionView(scope) {
  const s = ui[scope];
  const mine = store.all('items').filter((it) => (scope === 'goshuin' ? it.kind === 'goshuin' : it.kind !== 'goshuin'));
  const years = yearsOf(mine);
  const books = store.all('books');
  const kinds = allKinds().filter((k) => k.id !== 'goshuin');
  const sel = (key, options, label) => html`<select aria-label="${label}" data-change="set" data-key="${key}">${options.map(([v, l]) => html`<option value="${v}"${String(s[key]) === String(v) ? raw(' selected') : ''}>${l}</option>`)}</select>`;

  const body = html`<div class="stack">
    <div class="toolbar">
      <div class="search">${icon('search')}<input type="search" value="${s.q}" placeholder="Tìm theo nơi nhận, nội dung…" aria-label="Tìm trong bộ sưu tập" data-input="q" autocomplete="off"></div>
      <div class="filters">
        ${scope === 'others' ? sel('kind', [['', 'Mọi loại'], ...kinds.map((k) => [k.id, k.name])], 'Loại') : ''}
        ${sel('year', [['', 'Mọi năm'], ...years.map((y) => [y, y])], 'Năm')}
        ${scope === 'goshuin' ? html`
          ${sel('faith', [['', 'Chùa và đền'], ['temple', 'Chỉ chùa'], ['shrine', 'Chỉ đền']], 'Chùa hay đền')}
          ${sel('book', [['', 'Mọi sổ'], ['none', 'Không ở trong sổ'], ...books.map((b) => [b.id, b.name])], 'Sổ')}
          <button type="button" class="btn btn-sm" data-act="limited" aria-pressed="${String(s.limited)}">${s.limited ? icon('check', 16) : ''}<span>Chỉ bản giới hạn</span></button>` : html`
          <button type="button" class="btn btn-sm" data-act="add-kind">${icon('plus', 16)}<span>Loại mới</span></button>`}
      </div>
    </div>
    <div id="it-result" class="stack">${result(scope)}</div>
    ${scope === 'goshuin' && mine.length ? html`<a class="btn btn-block no-print" href="#/print/goshuin">${icon('print', 18)}<span>Làm sách ảnh để in hoặc lưu PDF</span></a>` : ''}
  </div>
  <button type="button" class="fab" data-act="add">${icon('plus')}<span>${scope === 'goshuin' ? 'Goshuin' : 'Thêm'}</span></button>`;

  return {
    title: scope === 'goshuin' ? 'Goshuin' : 'Sưu tập khác',
    tab: scope === 'goshuin' ? 'temple' : 'more',
    back: scope === 'goshuin' ? '#/temple' : '#/more',
    body,
    actions: {
      q: (el) => {
        s.q = el.value;
        $('#it-result').innerHTML = result(scope).s;
        hydratePhotos($('#it-result'));
      },
      set: (el) => {
        s[el.dataset.key] = el.value;
        rerender();
      },
      limited: () => {
        s.limited = !s.limited;
        rerender();
      },
      reset: () => {
        Object.assign(s, scope === 'goshuin' ? { q: '', year: '', book: '', limited: false, faith: '' } : { q: '', year: '', kind: '' });
        rerender();
      },
      item: (el) => openItem(el.dataset.id),
      add: () => openItemForm(null, { kind: scope === 'goshuin' ? 'goshuin' : s.kind || kinds[0].id, bookId: scope === 'goshuin' && s.book && s.book !== 'none' ? s.book : undefined }),
      'add-kind': async () => {
        const res = await openSheet({
          title: 'Loại sưu tầm mới',
          body: html`<form class="form" data-submit="save" novalidate>
            ${field({ name: 'name', label: 'Tên loại', required: true, full: true, placeholder: 'Ví dụ: Vé tàu kỷ niệm' })}
            ${field({ name: 'glyph', label: 'Một chữ làm ký hiệu', placeholder: '券', hint: 'Một chữ kanji hoặc chữ cái.' })}
            <div class="btn-row end"><button type="button" class="btn" data-act="close-sheet">Huỷ</button><button type="submit" class="btn btn-primary">Thêm loại</button></div>
          </form>`,
          actions: {
            save: async (form) => {
              const f = readForm(form);
              if (!f.name) {
                formError(form, 'Cần có tên loại.');
                return;
              }
              const k = await store.save('kinds', { name: f.name, glyph: [...(f.glyph || '集')][0] });
              form.dataset.dirty = '';
              closeSheet(k);
            },
          },
        });
        if (res) {
          s.kind = res.id;
          toast(`Đã thêm loại “${res.name}”.`);
        }
      },
    },
  };
}

export const goshuinView = () => collectionView('goshuin');
export const othersView = () => collectionView('others');
