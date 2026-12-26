// Omikuji (quẻ) và omamori (bùa).

import { html, icon, $, joinText } from '../dom.js';
import { FORTUNES, CHARM_TYPES, byId } from '../models.js';
import { today, fmtDate, isYmd, relDays, diffDays } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { defaultReturnBy } from '../lib/reminders.js';
import { omikujiPrompt, omikujiResult, omikujiText } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog, emptyState, photoImg } from './core.js';
import { createPhotoPicker, placeField, wirePlaceField } from './widgets.js';
import { quickCreatePlace } from './place-form.js';
import { aiButton, needAi, askJson, photoDataUrl } from './ai-ui.js';

const KEPT = [['', 'Chưa ghi'], ['tied', 'Buộc lại ở đền/chùa'], ['kept', 'Mang về']];

// ---------- Omikuji ----------

export function openFortuneForm(fortune = null) {
  const isNew = !fortune;
  const f0 = { date: today(), result: 'kichi', photoIds: [], ...(fortune || {}) };
  let picker = null;
  let saved = false;
  return openSheet({
    title: isNew ? 'Thêm quẻ omikuji' : 'Sửa quẻ omikuji',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      <div class="field full"><span class="label">Ảnh tờ quẻ</span><div data-photos></div></div>
      ${field({ name: 'result', label: 'Kết quả', type: 'select', value: f0.result, options: FORTUNES.map((x) => [x.id, `${x.ja} (${x.vi})`]) })}
      ${field({ name: 'date', label: 'Ngày rút', type: 'date', value: f0.date, required: true, max: today() })}
      ${placeField({ placeId: f0.placeId, placeName: f0.placeName, label: 'Rút ở đâu' })}
      ${field({ name: 'kept', label: 'Tờ quẻ', type: 'select', value: f0.kept || '', options: KEPT, full: true })}
      ${field({ name: 'text', label: 'Chữ trên tờ quẻ (nếu muốn AI giải nghĩa mà không có ảnh)', type: 'textarea', value: f0.text, full: true, rows: 2, lang: 'ja' })}
      <div class="full">${aiButton('ai-explain', 'Giải nghĩa quẻ bằng AI')}</div>
      ${field({ name: 'notes', label: 'Ý nghĩa và ghi chú', type: 'textarea', value: f0.notes, full: true, rows: 6 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu quẻ</button>
      </div>
    </form>`,
    onMount: (el) => {
      picker = createPhotoPicker($('[data-photos]', el), f0.photoIds, { max: 2 });
      wirePlaceField(el, { createPlace: (name) => quickCreatePlace(name, { status: 'visited', category: 'shrine' }) });
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      'ai-explain': async (el) => {
        const form = el.closest('form');
        const photo = picker.ids()[0];
        const text = form.elements.text.value.trim();
        if (!photo && !text) {
          formError(form, 'Thêm ảnh tờ quẻ hoặc gõ chữ trên tờ quẻ để AI giải nghĩa.');
          return;
        }
        if (!needAi()) return;
        await busy(el, async () => {
          const r = omikujiResult(await askJson(omikujiPrompt({ dataUrl: photo ? await photoDataUrl(photo, 1400) : null, text })));
          if (r.result) form.elements.result.value = r.result;
          const explained = omikujiText(r);
          if (!explained) {
            toast('AI không đọc được tờ quẻ này.');
            return;
          }
          const cur = form.elements.notes.value.trim();
          form.elements.notes.value = cur ? `${cur}\n\n${explained}` : explained;
          form.dataset.dirty = '1';
          toast('AI đã giải nghĩa. Văn cổ khó nên có thể chưa chuẩn.', { ms: 5000 });
        });
      },
      delete: async () => {
        if (!(await confirmDialog('Xoá quẻ này?', { ok: 'Xoá', danger: true }))) return;
        saved = true;
        await store.remove('fortunes', fortune.id);
        closeSheet({ deleted: true });
        toast('Đã xoá quẻ.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!isYmd(f.date) || f.date > today()) {
          formError(form, 'Chọn ngày rút quẻ (không ở tương lai).');
          return;
        }
        const out = await store.save('fortunes', { ...(fortune || {}), result: f.result, date: f.date, placeId: f.placeId || null, placeName: f.placeId ? '' : f.placeName, kept: f.kept, text: f.text, notes: f.notes, photoIds: picker.ids() });
        await picker.commit();
        saved = true;
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã lưu quẻ.' : 'Đã lưu thay đổi.');
      },
    },
  });
}

export function fortunesView() {
  const list = store.all('fortunes').slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const counts = FORTUNES.map((x) => ({ ...x, n: list.filter((f) => f.result === x.id).length })).filter((x) => x.n);
  return {
    title: 'Omikuji',
    tab: 'temple',
    back: '#/temple',
    body: html`<div class="stack">
      ${counts.length ? html`<p class="lede">${joinText(counts.map((c) => `${c.ja} ${c.n} lần`), ', ')}.</p>` : ''}
      ${list.length ? html`<ul class="list">${list.map((f) => {
        const res = byId(FORTUNES, f.result) || FORTUNES.at(-1);
        return html`<li><button type="button" class="row" data-act="open" data-id="${f.id}">
          <span class="fortune">${res.ja}</span>
          <span class="row-main"><span class="row-title">${store.placeNameOf(f) || 'Chưa ghi nơi rút'}</span>
          <span class="row-meta">${joinText([fmtDate(f.date), res.vi, KEPT.find(([v]) => v === f.kept && v)?.[1]], ' / ')}</span></span>
          ${f.photoIds?.[0] ? html`<span class="row-thumb photo">${photoImg(f.photoIds[0])}</span>` : ''}
        </button></li>`;
      })}</ul>` : emptyState('Chưa có quẻ nào', 'Rút omikuji xong, chụp lại tờ quẻ. AI có thể giải nghĩa giúp bạn.')}
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Quẻ mới</span></button>`,
    actions: {
      add: () => openFortuneForm(),
      open: (el) => openFortuneForm(store.get('fortunes', el.dataset.id)),
    },
  };
}

// ---------- Omamori ----------

export function openCharmForm(charm = null) {
  const isNew = !charm;
  const c0 = { date: today(), type: 'kaiun', photoIds: [], ...(charm || {}) };
  if (isNew) c0.returnBy = defaultReturnBy(c0.date);
  let picker = null;
  let saved = false;
  let returnTouched = !isNew;
  return openSheet({
    title: isNew ? 'Thêm omamori' : 'Sửa omamori',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên bùa', value: c0.name, required: true, full: true, placeholder: 'Ví dụ: 交通安全御守' })}
      ${field({ name: 'type', label: 'Cầu về', type: 'select', value: c0.type, options: CHARM_TYPES.map((t) => [t.id, `${t.vi} (${t.ja})`]) })}
      ${field({ name: 'forWhom', label: 'Dành cho ai', value: c0.forWhom, placeholder: 'Bản thân, mẹ…' })}
      ${placeField({ placeId: c0.placeId, placeName: c0.placeName, label: 'Nhận ở đâu' })}
      ${field({ name: 'date', label: 'Ngày nhận', type: 'date', value: c0.date, required: true, max: today() })}
      ${field({ name: 'price', label: 'Giá', type: 'number', value: c0.price, suffix: 'yên', min: 0, step: 100, inputmode: 'numeric' })}
      ${field({ name: 'returnBy', label: 'Nên mang trả trước ngày', type: 'date', value: c0.returnBy, full: true, hint: 'Theo thông lệ là khoảng một năm sau khi nhận. Để trống nếu không cần nhắc.' })}
      ${isNew ? '' : field({ name: 'returned', label: 'Đã mang trả', type: 'checkbox', value: c0.returned, full: true })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: c0.notes, full: true, rows: 2 })}
      <div class="field full"><span class="label">Ảnh</span><div data-photos></div></div>
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu omamori</button>
      </div>
    </form>`,
    onMount: (el) => {
      const form = $('form', el);
      form.elements.returnBy.addEventListener('input', () => { returnTouched = true; });
      form.elements.date.addEventListener('change', () => {
        if (!returnTouched) form.elements.returnBy.value = defaultReturnBy(form.elements.date.value);
      });
      picker = createPhotoPicker($('[data-photos]', el), c0.photoIds, { max: 2 });
      wirePlaceField(el, { createPlace: (name) => quickCreatePlace(name, { status: 'visited', category: 'shrine' }) });
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      delete: async () => {
        if (!(await confirmDialog(`Xoá omamori “${charm.name}”?`, { ok: 'Xoá', danger: true }))) return;
        saved = true;
        await store.remove('charms', charm.id);
        closeSheet({ deleted: true });
        toast('Đã xoá omamori.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên bùa.');
          return;
        }
        if (!isYmd(f.date) || f.date > today()) {
          formError(form, 'Chọn ngày nhận (không ở tương lai).');
          return;
        }
        if (f.returnBy && (!isYmd(f.returnBy) || f.returnBy < f.date)) {
          formError(form, 'Hạn mang trả phải sau ngày nhận.');
          return;
        }
        const out = await store.save('charms', {
          ...(charm || {}), name: f.name, type: f.type, forWhom: f.forWhom, placeId: f.placeId || null, placeName: f.placeId ? '' : f.placeName,
          date: f.date, price: f.price, returnBy: f.returnBy, returned: !!f.returned, returnedDate: f.returned ? charm?.returnedDate || today() : '', notes: f.notes, photoIds: picker.ids(),
        });
        await picker.commit();
        saved = true;
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã lưu omamori.' : 'Đã lưu thay đổi.');
      },
    },
  });
}

export function charmsView() {
  const now = today();
  const list = store.all('charms').slice().sort((a, b) => Number(!!a.returned) - Number(!!b.returned) || (a.returnBy || '9999').localeCompare(b.returnBy || '9999'));
  const row = (c) => {
    const type = byId(CHARM_TYPES, c.type);
    const days = c.returnBy && !c.returned ? diffDays(now, c.returnBy) : null;
    return html`<li class="row">
      <span class="badge ${c.returned ? 'off' : 'g-shu'}">守</span>
      <button type="button" class="row-main linklike" style="text-decoration:none;text-align:left" data-act="open" data-id="${c.id}">
        <span class="row-title" style="display:block">${c.name}</span>
        <span class="row-meta" style="display:block;font-weight:400">${joinText([type?.vi, store.placeNameOf(c), fmtDate(c.date), c.price ? fmtYen(c.price) : '', c.forWhom ? `cho ${c.forWhom}` : ''], ' / ')}</span>
        ${c.returned ? html`<span class="row-meta" style="display:block;font-weight:400">Đã mang trả${c.returnedDate ? ` ngày ${fmtDate(c.returnedDate)}` : ''}</span>`
          : c.returnBy ? html`<span class="row-meta ${days < 0 ? 'late' : ''}" style="display:block">Nên trả trước ${fmtDate(c.returnBy)} (${days < 0 ? `quá ${-days} ngày` : relDays(c.returnBy, now)})</span>` : ''}
      </button>
      ${c.returned ? '' : html`<span class="row-end"><button type="button" class="btn btn-sm" data-act="returned" data-id="${c.id}">Đã trả</button></span>`}
    </li>`;
  };
  return {
    title: 'Omamori',
    tab: 'temple',
    back: '#/temple',
    body: html`<div class="stack">
      ${list.length ? html`<ul class="list">${list.map(row)}</ul>
        <p class="hint">Omamori thường được mang trả lại đền, chùa sau khoảng một năm. Hạn trả cũng hiện trong Lịch nhắc.</p>`
        : emptyState('Chưa có omamori nào', 'Ghi lại bùa bạn đã thỉnh và app sẽ nhắc khi đến lúc mang trả.')}
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Omamori</span></button>`,
    actions: {
      add: () => openCharmForm(),
      open: (el) => openCharmForm(store.get('charms', el.dataset.id)),
      returned: async (el) => {
        const c = store.get('charms', el.dataset.id);
        await store.save('charms', { ...c, returned: true, returnedDate: now });
        toast(`Đã ghi: mang trả “${c.name}”.`, { action: { label: 'Hoàn tác', run: () => store.save('charms', { ...c }) } });
      },
    },
  };
}

