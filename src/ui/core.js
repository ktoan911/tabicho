// Hạ tầng giao diện: uỷ quyền sự kiện, bảng trượt (sheet), thông báo, trường nhập liệu.

import { html, raw, esc, attr, icon, $, $$ } from '../dom.js';
import { parseTags } from '../lib/text.js';
import * as store from '../store.js';

// ---------- Hành động (event delegation) ----------

let viewActions = {};
const sheets = []; // ngăn xếp các sheet đang mở

export function setViewActions(actions) {
  viewActions = actions || {};
}

let rerenderImpl = () => {};
/** main.js đăng ký hàm vẽ lại màn hình hiện tại; các màn hình gọi rerender() sau khi đổi bộ lọc. */
export const setRerender = (fn) => { rerenderImpl = fn; };
export const rerender = () => rerenderImpl();

/** Đưa kết quả vừa có vào tầm nhìn, sau khi màn hình đã vẽ lại. */
export function scrollAfterRender(selector) {
  setTimeout(() => document.querySelector(selector)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 120);
}

export function reportError(err) {
  console.error(err);
  toast(err?.message || 'Đã có lỗi xảy ra.', { kind: 'error' });
}

function scopeActions(el) {
  const sheetEl = el.closest('.sheet');
  if (sheetEl) return sheets.find((s) => s.el === sheetEl)?.actions || {};
  return viewActions;
}

function dispatch(attrName, e) {
  const el = e.target.closest?.(`[data-${attrName}]`);
  if (!el) return;
  const name = el.dataset[attrName];
  const fn = scopeActions(el)[name] || globalActions[name];
  if (!fn) return;
  if (attrName === 'act' || attrName === 'submit') e.preventDefault();
  Promise.resolve().then(() => fn(el, e)).catch(reportError);
}

const globalActions = {
  'close-sheet': () => requestCloseSheet(),
  back: () => history.back(),
};

/** Đăng ký thao tác dùng được ở mọi màn hình và mọi sheet. */
export const addGlobalActions = (actions) => Object.assign(globalActions, actions);

export function installEvents() {
  document.addEventListener('click', (e) => dispatch('act', e));
  document.addEventListener('submit', (e) => {
    if (e.target.closest('[data-submit]')) dispatch('submit', e);
    else e.preventDefault();
  });
  document.addEventListener('change', (e) => dispatch('change', e));
  document.addEventListener('input', (e) => {
    const form = e.target.closest?.('form');
    if (form) form.dataset.dirty = '1';
    dispatch('input', e);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheets.length) {
      e.preventDefault();
      requestCloseSheet();
    }
  });
}

// ---------- Thông báo ngắn ----------

let toastTimer = null;

export function toast(message, { kind = 'info', action = null, ms = 3500 } = {}) {
  const host = $('#toast');
  if (!host) return;
  clearTimeout(toastTimer);
  host.className = `toast toast-${kind} show`;
  host.innerHTML = html`<span>${message}</span>${action ? html`<button type="button" class="toast-btn">${action.label}</button>` : ''}`.s;
  if (action) host.querySelector('.toast-btn').addEventListener('click', () => {
    host.classList.remove('show');
    Promise.resolve().then(action.run).catch(reportError);
  });
  toastTimer = setTimeout(() => host.classList.remove('show'), action ? Math.max(ms, 6000) : ms);
}

// ---------- Sheet ----------

/**
 * Mở một bảng trượt từ dưới lên. Trả về Promise có giá trị khi sheet đóng (closeSheet(value)).
 * @param {{title: string, body: import('../dom.js').Safe|string, actions?: object, onMount?: (el: HTMLElement) => void|(() => void),
 *          tall?: boolean, onClose?: (value: any) => void}} opts
 */
export function openSheet(opts) {
  return new Promise((resolve) => {
    const host = $('#sheets');
    const wrap = document.createElement('div');
    wrap.className = 'sheet-layer';
    wrap.innerHTML = html`
      <div class="sheet-backdrop" data-act="close-sheet"></div>
      <section class="sheet${opts.tall ? ' sheet-tall' : ''}" role="dialog" aria-modal="true" aria-label="${opts.title}">
        <header class="sheet-head">
          <h2>${opts.title}</h2>
          <button type="button" class="icon-btn" data-act="close-sheet" aria-label="Đóng">${icon('x')}</button>
        </header>
        <div class="sheet-body">${opts.body}</div>
      </section>`.s;
    host.appendChild(wrap);
    const el = wrap.querySelector('.sheet');
    const entry = { el, wrap, actions: opts.actions || {}, resolve, onClose: opts.onClose, cleanup: null, opener: document.activeElement };
    sheets.push(entry);
    document.body.classList.add('has-sheet');
    hydratePhotos(el);
    try {
      entry.cleanup = opts.onMount?.(el) || null;
    } catch (err) {
      reportError(err);
    }
    requestAnimationFrame(() => {
      wrap.classList.add('open');
      const focusable = el.querySelector('[autofocus]') || el.querySelector('.sheet-body input:not([type=hidden]):not([type=file]), .sheet-body textarea, .sheet-body select') || el.querySelector('.icon-btn');
      // Không tự bật bàn phím trên điện thoại cho form dài: chỉ focus ô có [autofocus].
      if (focusable && (focusable.hasAttribute('autofocus') || !matchMedia('(pointer: coarse)').matches)) focusable.focus({ preventScroll: true });
    });
  });
}

export function closeSheet(value) {
  const entry = sheets.pop();
  if (!entry) return;
  try {
    entry.cleanup?.();
    entry.onClose?.(value);
  } catch (err) {
    console.error(err);
  }
  entry.wrap.classList.remove('open');
  setTimeout(() => entry.wrap.remove(), 180);
  if (!sheets.length) document.body.classList.remove('has-sheet');
  entry.opener?.focus?.({ preventScroll: true });
  entry.resolve(value);
}

/** Đóng sheet trên cùng; nếu form đang nhập dở thì hỏi lại. */
async function requestCloseSheet() {
  const entry = sheets[sheets.length - 1];
  if (!entry) return;
  const dirty = entry.el.querySelector('form[data-dirty="1"]');
  if (dirty && !entry.confirming) {
    entry.confirming = true;
    const ok = await confirmDialog('Bỏ những gì đang nhập?', { ok: 'Bỏ', cancel: 'Nhập tiếp' });
    entry.confirming = false;
    if (!ok) return;
  }
  if (sheets[sheets.length - 1] === entry) closeSheet(undefined);
}

export const sheetOpen = () => sheets.length > 0;
/** Hộp xác nhận. Trả về true nếu người dùng đồng ý. */
export function confirmDialog(message, { ok = 'Đồng ý', cancel = 'Huỷ', danger = false } = {}) {
  return openSheet({
    title: 'Xác nhận',
    body: html`
      <p class="confirm-text">${message}</p>
      <div class="btn-row">
        <button type="button" class="btn" data-act="no">${cancel}</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="yes" autofocus>${ok}</button>
      </div>`,
    actions: { yes: () => closeSheet(true), no: () => closeSheet(false) },
  }).then((v) => v === true);
}

/** Menu chọn một trong nhiều mục. items = [{id, label, hint?, icon?, danger?}] → id hoặc undefined. */
export function chooseDialog(title, items) {
  return openSheet({
    title,
    body: html`<div class="menu">${items.map((it) => html`
      <button type="button" class="menu-item${it.danger ? ' danger' : ''}" data-act="pick" data-id="${it.id}">
        ${it.icon ? icon(it.icon) : ''}
        <span><strong>${it.label}</strong>${it.hint ? html`<small>${it.hint}</small>` : ''}</span>
      </button>`)}</div>`,
    actions: { pick: (el) => closeSheet(el.dataset.id) },
  });
}

// ---------- Ảnh ----------

/** Gán src cho mọi <img data-photo="id" data-size="thumb|full"> trong vùng `root`. */
export function hydratePhotos(root = document) {
  for (const img of $$('img[data-photo]', root)) {
    if (img.dataset.done) continue;
    img.dataset.done = '1';
    store.photoUrl(img.dataset.photo, img.dataset.size || 'thumb').then((url) => {
      if (url) img.src = url;
      else img.closest('.photo')?.classList.add('missing');
    }).catch(() => {});
  }
}

export function photoImg(id, size = 'thumb', alt = '') {
  return html`<img data-photo="${id}" data-size="${size}" alt="${alt}" loading="lazy" decoding="async">`;
}

/** Xem ảnh lớn. */
export function viewPhoto(id, caption = '') {
  return openSheet({
    title: caption || 'Ảnh',
    tall: true,
    body: html`<figure class="photo-full photo">${photoImg(id, 'full', caption)}</figure>`,
  });
}

// ---------- Trường nhập liệu ----------

let fieldSeq = 0;

/**
 * Sinh HTML cho một trường. spec:
 * { name, label, type, value, options, placeholder, hint, required, min, max, step, rows, inputmode, suffix, full }
 * type: text | textarea | date | time | number | select | checkbox | rating | tags | hidden | url
 * options (select): [{value, label}] hoặc [[value, label]]
 */
export function field(spec) {
  const id = `f${++fieldSeq}`;
  const { name, label, type = 'text', hint, required } = spec;
  const value = spec.value ?? '';
  const common = raw(`id="${id}" name="${esc(name)}"${required ? ' required' : ''}`);
  let control;

  if (type === 'hidden') return html`<input type="hidden" name="${name}" value="${value}">`;
  if (type === 'textarea') {
    control = html`<textarea ${common} rows="${spec.rows || 3}" placeholder="${spec.placeholder || ''}">${value}</textarea>`;
  } else if (type === 'select') {
    const opts = (spec.options || []).map((o) => (Array.isArray(o) ? { value: o[0], label: o[1] } : o));
    control = html`<select ${common} data-kind="${spec.numeric ? 'number' : 'text'}">${opts.map((o) => html`<option value="${o.value}"${attr('selected', String(o.value) === String(value))}>${o.label}</option>`)}</select>`;
  } else if (type === 'checkbox') {
    return html`<label class="check${spec.full ? ' full' : ''}"><input type="checkbox" name="${name}" data-kind="bool"${attr('checked', !!spec.value)}><span>${label}${hint ? html`<small>${hint}</small>` : ''}</span></label>`;
  } else if (type === 'rating') {
    const v = Number(value) || 0;
    control = html`<div class="rating-input" role="radiogroup" aria-label="${label}">
      ${[1, 2, 3, 4, 5].map((n) => html`<label><input type="radio" name="${name}" value="${n}" data-kind="number"${attr('checked', v === n)}><span aria-hidden="true">★</span><span class="sr">${n} sao</span></label>`)}
      <label class="rating-clear"><input type="radio" name="${name}" value="" data-kind="number"${attr('checked', !v)}><span>Bỏ</span></label>
    </div>`;
    return html`<div class="field${spec.full ? ' full' : ''}"><span class="label">${label}</span>${control}</div>`;
  } else if (type === 'number') {
    control = html`<input type="number" ${common} data-kind="number" value="${value}" inputmode="${spec.inputmode || 'decimal'}"
      ${spec.min != null ? raw(`min="${Number(spec.min)}"`) : ''} ${spec.max != null ? raw(`max="${Number(spec.max)}"`) : ''} step="${spec.step ?? 'any'}" placeholder="${spec.placeholder || ''}">`;
  } else if (type === 'tags') {
    control = html`<input type="text" ${common} data-kind="tags" value="${Array.isArray(value) ? value.join(', ') : value}" placeholder="${spec.placeholder || 'cách nhau bằng dấu phẩy'}" autocapitalize="none">`;
  } else {
    const t = ['date', 'time', 'url', 'password', 'search'].includes(type) ? type : 'text';
    control = html`<input type="${t}" ${common} value="${value}" placeholder="${spec.placeholder || ''}"
      ${spec.max != null ? raw(`max="${esc(spec.max)}"`) : ''} ${spec.autocomplete ? raw(`autocomplete="${esc(spec.autocomplete)}"`) : raw('autocomplete="off"')}
      ${spec.lang ? raw(`lang="${esc(spec.lang)}"`) : ''}>`;
  }
  return html`<div class="field${spec.full ? ' full' : spec.half ? ' half' : ''}">
    <label class="label" for="${id}">${label}${required ? html`<span class="req" aria-hidden="true"> *</span>` : ''}</label>
    ${spec.suffix ? html`<div class="with-suffix">${control}<span class="suffix">${spec.suffix}</span></div>` : control}
    ${hint ? html`<small class="hint">${hint}</small>` : ''}
  </div>`;
}

/** Phần ít dùng của form, gập lại sau một dòng. `open`: mở sẵn khi trong đó đã có dữ liệu. */
export const more = (label, inner, { open = false, id = '' } = {}) => html`<details class="group"${attr('open', !!open)}${id ? html` id="${id}"` : ''}><summary>${label}</summary><div class="form">${inner}</div></details>`;

/** Đọc mọi trường có `name` trong form thành một đối tượng, ép kiểu theo data-kind. */
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    const kind = el.dataset.kind;
    if (el.type === 'radio') {
      if (!el.checked) {
        if (!(el.name in out)) out[el.name] = null;
        continue;
      }
      out[el.name] = kind === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value;
    } else if (el.type === 'checkbox') {
      out[el.name] = el.checked;
    } else if (el.type === 'file') {
      continue;
    } else if (kind === 'number') {
      const v = el.value.trim().replace(',', '.');
      out[el.name] = v === '' || Number.isNaN(Number(v)) ? null : Number(v);
    } else if (kind === 'tags') {
      out[el.name] = parseTags(el.value);
    } else if (kind === 'json') {
      try {
        out[el.name] = el.value ? JSON.parse(el.value) : null;
      } catch {
        out[el.name] = null;
      }
    } else {
      out[el.name] = el.value.trim();
    }
  }
  return out;
}

/** Hiện lỗi ngay dưới form và cuộn tới đó. */
export function formError(form, message) {
  let box = form.querySelector('.form-error');
  if (!box) {
    box = document.createElement('p');
    box.className = 'form-error';
    box.setAttribute('role', 'alert');
    form.prepend(box);
  }
  box.textContent = message;
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** Bật/tắt trạng thái bận của một nút (chặn bấm hai lần). */
export async function busy(button, fn) {
  if (!button) return fn();
  if (button.disabled) return undefined;
  const label = button.innerHTML;
  button.disabled = true;
  button.classList.add('is-busy');
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.classList.remove('is-busy');
    button.innerHTML = label;
  }
}

// ---------- Mảnh giao diện dùng chung ----------

export function emptyState(title, text, action = null) {
  return html`<div class="empty">
    <p class="empty-title">${title}</p>
    <p>${text}</p>
    ${action || ''}
  </div>`;
}

export function stars(n) {
  const v = Math.round(Number(n) || 0);
  if (!v) return '';
  return html`<span class="stars" aria-label="${v} trên 5 sao">${'★'.repeat(v)}<span class="stars-off">${'★'.repeat(5 - v)}</span></span>`;
}

export function progressBar(value, total, label = '') {
  const pct = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return html`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${value}" aria-label="${label}">
    <div class="progress-fill" style="width:${pct}%"></div>
  </div>`;
}

/** Tải một Blob xuống máy; trên điện thoại ưu tiên bảng chia sẻ của hệ thống nếu có. */
export async function saveFile(blob, filename, { share = false } = {}) {
  if (share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: blob.type });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      }
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'downloaded';
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch { /* bỏ qua */ }
    ta.remove();
    return ok;
  }
}

/** Lấy vị trí hiện tại; lỗi được đổi thành thông báo dễ hiểu. */
export function currentPosition({ timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Thiết bị này không hỗ trợ định vị.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(new Error(err.code === 1
        ? 'Bạn chưa cho phép app dùng vị trí. Bật quyền định vị trong cài đặt trình duyệt.'
        : 'Không lấy được vị trí hiện tại. Thử lại ở nơi thoáng hơn.')),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 },
    );
  });
}
