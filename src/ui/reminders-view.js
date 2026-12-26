// Lịch nhắc: goshuin giới hạn, lễ hội, ngày lễ hằng tháng; kèm hạn trả omamori.

import { html, icon, joinText } from '../dom.js';
import { REMINDER_KINDS, byId } from '../models.js';
import { today, fmtDate, fmtDayMonth, isYmd, relDays } from '../lib/dates.js';
import { upcoming, nextOccurrence, toICS } from '../lib/reminders.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, confirmDialog, emptyState, saveFile } from './core.js';
import { placeField, wirePlaceField } from './widgets.js';
import { quickCreatePlace } from './place-form.js';

const REPEAT = [['yearly', 'Hằng năm'], ['monthly', 'Hằng tháng'], ['none', 'Chỉ một lần']];
const STATUS = { active: 'đang diễn ra', soon: 'sắp tới', overdue: 'quá hạn' };

export function openReminderForm(reminder = null, preset = {}) {
  const isNew = !reminder;
  const r = { kind: 'limited', repeat: 'yearly', leadDays: 7, startDate: today(), ...preset, ...(reminder || {}) };
  return openSheet({
    title: isNew ? 'Thêm lịch nhắc' : 'Sửa lịch nhắc',
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'title', label: 'Nhắc về việc gì', value: r.title, required: true, full: true, placeholder: 'Ví dụ: Goshuin lá đỏ ở 永観堂' })}
      ${field({ name: 'kind', label: 'Loại', type: 'select', value: r.kind, options: REMINDER_KINDS.map((k) => [k.id, k.vi]) })}
      ${field({ name: 'repeat', label: 'Lặp lại', type: 'select', value: r.repeat, options: REPEAT })}
      ${field({ name: 'startDate', label: 'Từ ngày', type: 'date', value: r.startDate, required: true })}
      ${field({ name: 'endDate', label: 'Đến ngày', type: 'date', value: r.endDate, hint: 'Để trống nếu chỉ một ngày.' })}
      ${field({ name: 'leadDays', label: 'Nhắc trước', type: 'number', value: r.leadDays, suffix: 'ngày', min: 0, max: 60, step: 1, inputmode: 'numeric' })}
      ${placeField({ placeId: r.placeId, label: 'Ở đâu' })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: r.notes, full: true, rows: 2, placeholder: 'Số lượng có hạn, cần đến sớm…' })}
      <p class="hint">Với lịch hằng năm, app lặp lại đúng ngày và tháng này mỗi năm; hằng tháng thì lặp lại đúng ngày này mỗi tháng.</p>
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu lịch nhắc</button>
      </div>
    </form>`,
    onMount: (el) => {
      wirePlaceField(el, { createPlace: (name) => quickCreatePlace(name, { status: 'wish' }) });
    },
    actions: {
      delete: async () => {
        if (!(await confirmDialog(`Xoá lịch nhắc “${reminder.title}”?`, { ok: 'Xoá', danger: true }))) return;
        await store.remove('reminders', reminder.id);
        closeSheet({ deleted: true });
        toast('Đã xoá lịch nhắc.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!f.title) {
          formError(form, 'Ghi ngắn gọn bạn muốn được nhắc về việc gì.');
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
        const out = await store.save('reminders', {
          ...(reminder || {}), title: f.title, kind: f.kind, repeat: f.repeat, startDate: f.startDate, endDate: f.endDate || '',
          leadDays: Number.isInteger(f.leadDays) && f.leadDays >= 0 ? f.leadDays : 7, placeId: f.placeId || null, notes: f.notes,
        });
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã thêm lịch nhắc.' : 'Đã lưu lịch nhắc.');
      },
    },
  });
}

export function view() {
  const now = today();
  const reminders = store.all('reminders');
  const charms = store.all('charms');
  const soon = upcoming(reminders, charms, now, 400);
  const past = reminders.filter((r) => !nextOccurrence(r, now));
  const range = (s) => (s.start === s.end ? fmtDate(s.start) : `${fmtDayMonth(s.start)} – ${fmtDate(s.end)}`);

  return {
    title: 'Lịch nhắc',
    tab: 'temple',
    back: '#/temple',
    body: html`<div class="stack">
      ${soon.length ? html`<ul class="list">${soon.map((s) => html`<li><button type="button" class="row" data-act="open" data-id="${s.id}">
        <span class="badge ${s.status === 'overdue' ? 'g-shu' : s.status === 'active' ? 'g-faith' : 'off'}">${icon(s.kind === 'omamori' ? 'heart' : 'calendar', 18)}</span>
        <span class="row-main"><span class="row-title">${s.title}</span>
        <span class="row-meta">${joinText([range(s), s.reminder ? REPEAT.find(([v]) => v === s.reminder.repeat)?.[1].toLowerCase() : '', store.get('places', s.placeId)?.name, byId(REMINDER_KINDS, s.kind)?.vi], ' / ')}</span></span>
        <span class="row-end">${STATUS[s.status] ? html`<span class="tag ${s.status === 'overdue' ? 'shu' : 'hot'}">${STATUS[s.status]}</span>` : relDays(s.start, now)}</span>
      </button></li>`)}</ul>` : emptyState('Chưa có lịch nhắc nào', 'Thêm đợt goshuin giới hạn, lễ hội hay mùa hoa bạn không muốn bỏ lỡ.')}
      ${past.length ? html`<details class="group"><summary>Đã qua (${past.length})</summary><div class="group-body"><ul class="list">${past.map((r) => html`<li><button type="button" class="row" data-act="open" data-id="${r.id}"><span class="row-main"><span class="row-title">${r.title}</span><span class="row-meta">${fmtDate(r.startDate)}</span></span></button></li>`)}</ul></div></details>` : ''}
      ${reminders.length || charms.some((c) => c.returnBy && !c.returned) ? html`<button type="button" class="btn btn-block" data-act="ics">${icon('calendar', 18)}<span>Xuất ra lịch của điện thoại (.ics)</span></button>` : ''}
      <p class="hint">App chạy hoàn toàn trên máy nên không tự gửi thông báo đẩy. Lịch nhắc hiện ở Trang chủ khi đến hạn; muốn điện thoại báo chuông, hãy xuất tệp .ics rồi mở bằng ứng dụng Lịch.</p>
    </div>
    <button type="button" class="fab" data-act="add">${icon('plus')}<span>Lịch nhắc</span></button>`,
    actions: {
      add: () => openReminderForm(),
      open: (el) => {
        const id = el.dataset.id;
        if (id.startsWith('charm:')) location.hash = '#/temple/charms';
        else openReminderForm(store.get('reminders', id));
      },
      ics: async () => {
        const ics = toICS(reminders, charms, (pid) => store.get('places', pid)?.name || '');
        await saveFile(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'tabicho-lich-nhac.ics', { share: true });
      },
    },
  };
}
