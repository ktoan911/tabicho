// Mục tiêu: các mục dựng sẵn (47 tỉnh, 23 quận Tokyo, UNESCO…) và thử thách tự đặt.

import { html, icon, joinText, attr } from '../dom.js';
import { CATEGORIES, KINDS } from '../models.js';
import { today, fmtDate, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { builtinGoals, goalProgress, forecast, deadlineState, GOAL_SOURCES } from '../lib/goals.js';
import { avgPerOutingDay } from '../lib/money.js';
import { prefShortJa } from '../data/prefectures.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, progressBar, emptyState } from './core.js';

const checksOf = () => store.getMeta('checks', {});

/** "Với nhịp 12 tháng qua… còn khoảng N năm", kèm ước tính chi phí. */
function forecastLine(done, total, dates, unit, db) {
  const f = forecast(done, total, dates, today());
  if (!f.remaining) return 'Đã hoàn thành.';
  if (!f.perYear) return `Còn ${f.remaining} ${unit}. Chưa có ${unit} nào trong 12 tháng qua nên chưa ước tính được thời gian.`;
  const avg = avgPerOutingDay(db).avg;
  const time = f.years < 1 ? `khoảng ${Math.max(1, Math.round(f.years * 12))} tháng nữa` : `khoảng ${String(f.years).replace('.', ',')} năm nữa`;
  return joinText([
    `Còn ${f.remaining} ${unit}. Với nhịp 12 tháng qua (${f.perYear} ${unit} mỗi năm) thì ${time}, quanh tháng ${f.eta.slice(5, 7)}/${f.eta.slice(0, 4)}.`,
    avg ? `Nếu mỗi ${unit} là một ngày đi chơi, cần thêm chừng ${fmtYen(avg * f.remaining)} (bạn chi trung bình ${fmtYen(avg)} mỗi ngày đi chơi).` : '',
  ], ' ');
}

const UNITS = { pref47: 'tỉnh', wards: 'quận', unesco: 'di sản', castle100: 'lâu đài', onsen: 'loại suối', islands: 'đảo' };

function openBuiltin(goalId) {
  const render = () => {
    const db = store.snapshot();
    const g = builtinGoals(db, checksOf()).find((x) => x.id === goalId);
    return html`<div class="stack">
      <div class="progress-line">${progressBar(g.done, g.total, g.title)}<span class="num">${g.done}/${g.total}</span></div>
      <p class="lede small">${g.hint || ''}</p>
      <p class="small">${forecastLine(g.done, g.total, g.dates, UNITS[g.id] || 'mục', db)}</p>
      ${g.items ? html`<ul class="list">${g.items.map((i) => html`<li><button type="button" class="row" data-act="toggle" data-id="${i.id}"${attr('disabled', i.auto)}>
        <span class="badge sm${i.done ? ' done' : ' off'}">${i.done ? icon('check', 16) : ''}</span>
        <span class="row-main"><span class="row-title">${i.name} <span class="reading">${i.ja}</span></span>
        <span class="row-meta">${joinText([i.sub, i.prefs ? i.prefs.map(prefShortJa).join('・') : '', i.done ? (i.auto ? `tự nhận, ${fmtDate(i.date)}` : isYmd(i.date) ? fmtDate(i.date) : 'đã đánh dấu') : ''], ' / ')}</span></span>
      </button></li>`)}</ul>` : ''}
      ${g.href ? html`<a class="btn btn-block" href="${g.href}" data-act="go">Mở trang liên quan</a>` : ''}
    </div>`;
  };
  const title = builtinGoals(store.snapshot(), checksOf()).find((x) => x.id === goalId)?.title || 'Mục tiêu';
  return openSheet({
    title,
    tall: true,
    body: html`<div data-goal-body>${render()}</div>`,
    actions: {
      go: () => closeSheet(),
      toggle: async (el) => {
        const checks = checksOf();
        const group = { ...(checks[goalId] || {}) };
        if (group[el.dataset.id]) delete group[el.dataset.id];
        else group[el.dataset.id] = today();
        await store.setMeta('checks', { ...checks, [goalId]: group });
        const host = document.querySelector('[data-goal-body]');
        if (host) host.innerHTML = String(render());
      },
    },
  });
}

function openGoalForm(goal = null, preset = {}) {
  const isNew = !goal;
  const g = { kind: 'count', source: 'manual', period: 'all', target: 10, ...preset, ...(goal || {}) };
  return openSheet({
    title: isNew ? 'Thêm mục tiêu' : 'Sửa mục tiêu',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'title', label: 'Mục tiêu', value: g.title, required: true, full: true, placeholder: 'Leo núi Phú Sĩ, đi 24 ngày trong năm…' })}
      ${field({ name: 'kind', label: 'Kiểu', type: 'select', value: g.kind, options: [['count', 'Đếm tới một con số'], ['list', 'Danh sách việc cần làm'], ['once', 'Làm một lần']] })}
      <div class="form full" data-for="count"${attr('hidden', g.kind !== 'count')}>
        ${field({ name: 'source', label: 'Đếm theo', type: 'select', value: g.source, options: GOAL_SOURCES.map((s) => [s.id, s.vi]) })}
        ${field({ name: 'target', label: 'Mục tiêu', type: 'number', value: g.target, min: 1, step: 1, inputmode: 'numeric' })}
        <div data-param="cat"${attr('hidden', g.source !== 'cat')}>${field({ name: 'paramCat', label: 'Loại địa điểm', type: 'select', value: g.source === 'cat' ? g.param : 'onsen', options: CATEGORIES.map((c) => [c.id, c.vi]) })}</div>
        <div data-param="kind"${attr('hidden', g.source !== 'kind')}>${field({ name: 'paramKind', label: 'Loại vật sưu tầm', type: 'select', value: g.source === 'kind' ? g.param : 'goshuin', options: KINDS.map((k) => [k.id, k.name]) })}</div>
        <div data-param="tag"${attr('hidden', g.source !== 'tag')}>${field({ name: 'paramTag', label: 'Thẻ', value: g.source === 'tag' ? g.param : '', placeholder: 'cảnh đêm' })}</div>
        ${field({ name: 'period', label: 'Tính trong', type: 'select', value: g.period, options: [['all', 'Từ trước tới nay'], ['year', 'Năm nay'], ['month', 'Tháng này']] })}
      </div>
      <div class="full" data-for="list"${attr('hidden', g.kind !== 'list')}>
        ${field({ name: 'itemsText', label: 'Các việc (mỗi dòng một việc)', type: 'textarea', rows: 5, value: (g.items || []).map((i) => i.text).join('\n'), full: true })}
      </div>
      ${field({ name: 'deadline', label: 'Hạn (không bắt buộc)', type: 'date', value: g.deadline })}
      ${field({ name: 'note', label: 'Ghi chú', type: 'textarea', value: g.note, full: true, rows: 2 })}
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu mục tiêu</button>
      </div>
    </form>`,
    actions: {
      delete: async () => {
        if (!(await confirmDialog(`Xoá mục tiêu “${goal.title}”?`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('goals', goal.id);
        closeSheet({ deleted: true });
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.title) {
          formError(form, 'Đặt tên cho mục tiêu.');
          return;
        }
        const rec = { ...(goal || {}), title: f.title, kind: f.kind, deadline: f.deadline, note: f.note };
        if (f.kind === 'count') {
          if (!(f.target >= 1)) {
            formError(form, 'Mục tiêu phải từ 1 trở lên.');
            return;
          }
          const param = f.source === 'cat' ? f.paramCat : f.source === 'kind' ? f.paramKind : f.source === 'tag' ? f.paramTag : '';
          if (f.source === 'tag' && !param) {
            formError(form, 'Nhập thẻ cần đếm.');
            return;
          }
          Object.assign(rec, { source: f.source, param, target: Math.round(f.target), period: f.period, count: rec.count || 0 });
        } else if (f.kind === 'list') {
          const old = new Map((goal?.items || []).map((i) => [i.text, i]));
          rec.items = f.itemsText.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => old.get(text) || { id: store.uid(), text, done: false });
          if (!rec.items.length) {
            formError(form, 'Thêm ít nhất một việc.');
            return;
          }
        }
        const saved = await store.save('goals', rec);
        form.dataset.dirty = '';
        closeSheet(saved);
      },
    },
    onMount: (el) => {
      const sync = () => {
        const kind = el.querySelector('[name=kind]').value;
        const source = el.querySelector('[name=source]').value;
        for (const box of el.querySelectorAll('[data-for]')) box.hidden = box.dataset.for !== kind;
        for (const box of el.querySelectorAll('[data-param]')) box.hidden = box.dataset.param !== source;
        el.querySelector('[name=period]').closest('.field').hidden = source === 'manual';
      };
      el.querySelector('[name=kind]').addEventListener('change', sync);
      el.querySelector('[name=source]').addEventListener('change', sync);
      sync();
    },
  });
}

function openListGoal(goalId) {
  const render = () => {
    const g = store.get('goals', goalId);
    return html`<ul class="list todo">${(g?.items || []).map((i) => html`<li class="row"><label class="check grow"><input type="checkbox" data-change="tick" data-id="${i.id}"${attr('checked', i.done)}><span${i.done ? html` class="struck"` : ''}>${i.text}${i.date ? html`<small>${fmtDate(i.date)}</small>` : ''}</span></label></li>`)}</ul>`;
  };
  return openSheet({
    title: store.get('goals', goalId)?.title || 'Mục tiêu',
    tall: true,
    body: html`<div class="stack"><div data-list-body>${render()}</div><div class="btn-row end"><button type="button" class="btn" data-act="edit">${icon('edit', 18)}<span>Sửa mục tiêu</span></button></div></div>`,
    actions: {
      tick: async (el) => {
        const g = store.get('goals', goalId);
        await store.save('goals', { ...g, items: g.items.map((i) => (i.id === el.dataset.id ? { ...i, done: el.checked, date: el.checked ? today() : '' } : i)) });
        const host = document.querySelector('[data-list-body]');
        if (host) host.innerHTML = String(render());
      },
      edit: () => {
        closeSheet();
        openGoalForm(store.get('goals', goalId));
      },
    },
  });
}

export function view() {
  const db = store.snapshot();
  const now = today();
  const builtin = builtinGoals(db, checksOf());
  const custom = (db.goals || []).slice().sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')).map((g) => ({ g, p: goalProgress(g, db, now) }));
  const hasYear = custom.some(({ g }) => g.source === 'outings' && g.period === 'year');
  const doneCount = builtin.filter((g) => g.complete).length + custom.filter((x) => x.p.complete).length;

  const body = html`<div class="stack-lg">
    <section>
      <div class="section-head"><h2>Khám phá Nhật Bản</h2><span class="num">${doneCount ? `${doneCount} đã xong` : ''}</span></div>
      <ul class="list">${builtin.map((g) => html`<li><button type="button" class="row" data-act="open" data-id="${g.id}">
        <span class="badge${g.complete ? ' done' : g.done ? '' : ' off'}">${g.glyph}</span>
        <span class="row-main"><span class="row-title">${g.title} <span class="reading">${g.ja}</span></span>
        <span class="progress-line">${progressBar(g.done, g.total, g.title)}<span class="num">${g.done}/${g.total}</span></span></span>
        ${icon('next', 18)}
      </button></li>`)}</ul>
    </section>

    <section>
      <div class="section-head"><h2>Thử thách của bạn</h2></div>
      ${custom.length ? html`<ul class="list">${custom.map(({ g, p }) => {
        const dl = deadlineState(g, p, now);
        const manual = g.kind === 'count' && (g.source || 'manual') === 'manual';
        return html`<li class="row">
          <button type="button" class="row-main as-button" data-act="open-custom" data-id="${g.id}">
            <span class="row-title">${g.title}${p.complete ? html` <span class="tag hot">xong</span>` : ''}</span>
            <span class="progress-line">${progressBar(Math.min(p.value, p.target), p.target, g.title)}<span class="num">${p.value}/${p.target}</span></span>
            ${dl ? html`<span class="row-meta${dl.overdue ? ' late' : ''}">${dl.overdue ? `Quá hạn ${-dl.daysLeft} ngày` : dl.remaining ? joinText([`Hạn ${fmtDate(g.deadline)}, còn ${dl.daysLeft} ngày`, dl.perMonth ? `cần ${String(dl.perMonth).replace('.', ',')} mỗi tháng` : ''], ' / ') : `Hạn ${fmtDate(g.deadline)}`}</span>` : ''}
            ${g.note ? html`<span class="row-meta">${g.note}</span>` : ''}
          </button>
          <span class="row-end pair">
            ${manual ? html`<button type="button" class="icon-btn" data-act="minus" data-id="${g.id}" aria-label="Bớt một: ${g.title}">${icon('down', 18)}</button><button type="button" class="icon-btn" data-act="plus" data-id="${g.id}" aria-label="Thêm một: ${g.title}">${icon('plus', 20)}</button>` : ''}
            ${g.kind === 'once' ? html`<button type="button" class="icon-btn" data-act="once" data-id="${g.id}" aria-label="${g.doneDate ? 'Bỏ đánh dấu' : 'Đánh dấu đã làm'}: ${g.title}">${icon(g.doneDate ? 'x' : 'check', 20)}</button>` : ''}
          </span>
        </li>`;
      })}</ul>` : emptyState('Chưa có thử thách nào', 'Đặt mục tiêu riêng: leo núi Phú Sĩ, đi chơi 24 ngày trong năm, tắm 20 onsen, hay một danh sách việc muốn làm.')}
      <div class="btn-row" style="margin-top:10px">
        <button type="button" class="btn btn-primary grow" data-act="add">${icon('plus', 18)}<span>Thêm mục tiêu</span></button>
        ${hasYear ? '' : html`<button type="button" class="btn grow" data-act="add-year">Đặt mục tiêu năm ${now.slice(0, 4)}</button>`}
      </div>
    </section>
  </div>`;

  const bump = async (id, delta) => {
    const g = store.get('goals', id);
    if (g) await store.save('goals', { ...g, count: Math.max(0, (Number(g.count) || 0) + delta) });
  };

  return {
    title: 'Mục tiêu',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      open: (el) => openBuiltin(el.dataset.id),
      'open-custom': (el) => {
        const g = store.get('goals', el.dataset.id);
        if (g?.kind === 'list') openListGoal(g.id);
        else if (g) openGoalForm(g);
      },
      add: () => openGoalForm(),
      'add-year': () => openGoalForm(null, { title: `Số ngày đi chơi năm ${now.slice(0, 4)}`, kind: 'count', source: 'outings', period: 'year', target: 24 }),
      plus: (el) => bump(el.dataset.id, 1),
      minus: (el) => bump(el.dataset.id, -1),
      once: async (el) => {
        const g = store.get('goals', el.dataset.id);
        if (!g) return;
        await store.save('goals', { ...g, doneDate: g.doneDate ? '' : today() });
        toast(g.doneDate ? 'Đã bỏ đánh dấu.' : 'Chúc mừng, bạn đã làm được!');
      },
    },
  };
}
