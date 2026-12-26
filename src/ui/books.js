// Sổ goshuincho: mỗi cuốn có số trang, goshuin nằm ở trang nào, còn bao nhiêu trang trống.

import { html, icon, joinText } from '../dom.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { bookUsage } from '../lib/collection.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, photoImg } from './core.js';
import { openItemForm, openItem, itemTile } from './items.js';

const FOR = [['', 'Chung cho chùa và đền'], ['temple', 'Riêng cho chùa'], ['shrine', 'Riêng cho đền'], ['route', 'Riêng cho một tuyến hành hương']];

export function openBookForm(book = null) {
  const isNew = !book;
  const b = { totalPages: 48, startedDate: today(), ...(book || {}) };
  return openSheet({
    title: isNew ? 'Thêm sổ goshuincho' : 'Sửa sổ',
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'name', label: 'Tên sổ', value: b.name, required: true, full: true, placeholder: 'Ví dụ: Sổ gấm xanh mua ở 清水寺' })}
      ${field({ name: 'totalPages', label: 'Tổng số trang', type: 'number', value: b.totalPages, min: 1, max: 400, step: 1, inputmode: 'numeric', hint: 'Đếm cả hai mặt nếu bạn dùng cả hai.' })}
      ${field({ name: 'usedFor', label: 'Dùng cho', type: 'select', value: b.usedFor || '', options: FOR })}
      ${field({ name: 'startedDate', label: 'Bắt đầu dùng', type: 'date', value: b.startedDate, max: today() })}
      ${field({ name: 'boughtAt', label: 'Mua ở đâu', value: b.boughtAt })}
      ${field({ name: 'price', label: 'Giá', type: 'number', value: b.price, suffix: 'yên', min: 0, step: 100, inputmode: 'numeric' })}
      ${field({ name: 'finished', label: 'Đã dùng hết cuốn này', type: 'checkbox', value: b.finished })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: b.notes, full: true, rows: 2 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu sổ</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        const n = store.all('items').filter((it) => it.bookId === book.id).length;
        if (!(await confirmDialog(`Xoá sổ “${book.name}”?${n ? ` ${n} goshuin trong sổ vẫn được giữ lại, chỉ mất số trang.` : ''}`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('books', book.id);
        closeSheet({ deleted: true });
        toast('Đã xoá sổ.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.name) {
          formError(form, 'Cần có tên sổ.');
          return;
        }
        if (!Number.isInteger(f.totalPages) || f.totalPages < 1 || f.totalPages > 400) {
          formError(form, 'Tổng số trang phải là số nguyên từ 1 đến 400.');
          return;
        }
        const saved = await store.save('books', { ...(book || {}), ...f, startedDate: isYmd(f.startedDate) ? f.startedDate : '' });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã thêm sổ.' : 'Đã lưu sổ.');
      },
    },
  });
}

export function listView() {
  const items = store.all('items');
  const books = store.all('books').slice().sort((a, b) => Number(!!a.finished) - Number(!!b.finished) || (b.startedDate || '').localeCompare(a.startedDate || ''));
  const loose = items.filter((it) => it.kind === 'goshuin' && !it.bookId).length;
  return {
    title: 'Sổ goshuincho',
    tab: 'temple',
    back: '#/temple',
    body: html`<div class="stack">
      ${books.length ? html`<ul class="list">${books.map((b) => {
        const u = bookUsage(b, items);
        const full = b.finished || (u.total && u.remaining === 0);
        return html`<li><a class="row" href="#/temple/books/${b.id}">
          <span class="badge g-shu">帳</span>
          <span class="row-main">
            <span class="row-title">${b.name}</span>
            <span class="progress-line">${html`<div class="progress shu" role="progressbar" aria-valuemin="0" aria-valuemax="${u.total}" aria-valuenow="${u.used}" aria-label="Số trang đã dùng"><div class="progress-fill" style="width:${u.pct}%"></div></div>`}<span class="num">${u.used}/${u.total} trang</span></span>
            <span class="row-meta">${full ? 'Đã kín' : `Còn ${u.remaining} trang trống`}${b.startedDate ? ` / dùng từ ${fmtDate(b.startedDate)}` : ''}</span>
          </span>
        </a></li>`;
      })}</ul>` : emptyState('Chưa có cuốn sổ nào', 'Thêm cuốn goshuincho bạn đang dùng để biết goshuin nằm ở trang nào và còn bao nhiêu trang trống.')}
      ${loose ? html`<p class="lede small">${loose} goshuin chưa xếp vào sổ nào (ví dụ bản giấy rời). <a href="#/temple/goshuin">Xem tất cả goshuin</a></p>` : ''}
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Sổ mới</span></button>`,
    actions: {
      add: async () => {
        const b = await openBookForm();
        if (b && !b.deleted) location.hash = `#/temple/books/${b.id}`;
      },
    },
  };
}

export function detailView({ id }) {
  const book = store.get('books', id);
  if (!book) return { title: 'Sổ goshuincho', tab: 'temple', back: '#/temple/books', body: emptyState('Không tìm thấy cuốn sổ này', 'Có thể nó đã bị xoá.') };
  const items = store.all('items');
  const u = bookUsage(book, items);
  const pages = Array.from({ length: Math.max(u.total, ...u.pages.keys(), 0) }, (_, i) => i + 1);
  const dates = u.items.map((it) => it.date).filter(Boolean).sort();

  return {
    title: book.name,
    tab: 'temple',
    back: '#/temple/books',
    top: html`<button type="button" class="icon-btn" data-act="edit" aria-label="Sửa sổ">${icon('edit')}</button>`,
    body: html`<div class="stack-lg">
      <div class="plate pad stack">
        <div class="progress-line">${html`<div class="progress shu" role="progressbar" aria-valuemin="0" aria-valuemax="${u.total}" aria-valuenow="${u.used}" aria-label="Số trang đã dùng"><div class="progress-fill" style="width:${u.pct}%"></div></div>`}<span class="num">${u.used}/${u.total} trang</span></div>
        <p>${book.finished || u.remaining === 0 ? 'Cuốn sổ này đã kín.' : html`Còn <strong>${u.remaining}</strong> trang trống.`}
          ${dates.length ? ` ${u.items.length} goshuin, từ ${fmtDate(dates[0])} đến ${fmtDate(dates[dates.length - 1])}.` : ''}</p>
        <p class="row-meta">${joinText([FOR.find(([v]) => v === (book.usedFor || ''))?.[1], book.boughtAt ? `mua ở ${book.boughtAt}` : '', book.notes], ' / ')}</p>
      </div>
      <section>
        <div class="section-head"><h2>Các trang</h2></div>
        <div class="book-pages">${pages.map((n) => {
          const it = u.pages.get(n);
          return it
            ? html`<button type="button" class="pg used photo" data-act="item" data-id="${it.id}" aria-label="Trang ${n}: ${store.placeNameOf(it) || 'goshuin'}">${it.photoIds?.[0] ? photoImg(it.photoIds[0]) : ''}<span>${n}</span></button>`
            : html`<button type="button" class="pg" data-act="add-at" data-page="${n}" aria-label="Trang ${n} còn trống, bấm để thêm goshuin"><span>${n}</span></button>`;
        })}</div>
        <p class="hint" style="margin-top:8px">Bấm vào trang trống để thêm goshuin đúng trang đó.</p>
      </section>
      ${u.unplaced.length ? html`<section>
        <div class="section-head"><h2>Trong sổ nhưng chưa đánh số trang (${u.unplaced.length})</h2></div>
        <div class="photo-grid">${u.unplaced.map((it) => itemTile(it))}</div>
      </section>` : ''}
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Goshuin</span></button>`,
    actions: {
      edit: async () => {
        const res = await openBookForm(book);
        if (res?.deleted) location.hash = '#/temple/books';
      },
      item: (el) => openItem(el.dataset.id),
      add: () => openItemForm(null, { kind: 'goshuin', bookId: book.id }),
      'add-at': (el) => openItemForm(null, { kind: 'goshuin', bookId: book.id, page: Number(el.dataset.page) }),
    },
  };
}

