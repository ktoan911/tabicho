// Form địa điểm và form lượt ghé.

import { html, icon, $, attr } from '../dom.js';
import { THEMES } from '../lib/seasons.js';
import { parseDayMonth, showDayMonth } from '../lib/daymonth.js';
import { isFaith, category } from '../models.js';
import { today, isYmd, fmtDate } from '../lib/dates.js';
import { validLatLng } from '../lib/geo.js';
import { placePrompt, placeResult } from '../lib/ai-prompts.js';
import * as store from '../store.js';
import { openSheet, closeSheet, field, readForm, formError, toast, busy, confirmDialog } from './core.js';
import { categoryOptions, prefOptions, pickLocation, posText, createPhotoPicker } from './widgets.js';
import { aiButton, needAi, askJson } from './ai-ui.js';

const GOSHUIN_AVAIL = [['', 'Chưa rõ'], ['yes', 'Có goshuin'], ['no', 'Không có']];
const GOSHUIN_DIRECT = [['', 'Chưa rõ'], ['yes', 'Có viết trực tiếp'], ['no', 'Chỉ có giấy rời'], ['varies', 'Tuỳ ngày']];

/**
 * Mở form thêm/sửa địa điểm.
 * @param {object|null} place bản ghi đang sửa, hoặc null để tạo mới
 * @param {object} preset giá trị điền sẵn khi tạo mới (name, category, pref, lat, lng, status: 'visited'|'wish', date…)
 * @returns {Promise<object|undefined>} địa điểm đã lưu
 */
export function openPlaceForm(place = null, preset = {}) {
  const isNew = !place;
  const p = { category: 'temple', goshuin: {}, tags: [], ...preset, ...(place || {}) };
  const g = p.goshuin || {};
  const status = preset.status || 'visited';
  let pos = validLatLng(p.lat, p.lng) ? { lat: p.lat, lng: p.lng } : null;

  const body = html`<form class="form" data-submit="save" novalidate>
    ${field({ name: 'name', label: 'Tên địa điểm', value: p.name, required: true, full: true, placeholder: 'Ví dụ: 清水寺', lang: 'ja' })}
    <div class="full btn-row">${aiButton('ai-fill', 'Điền thông tin bằng AI')}</div>
    ${field({ name: 'reading', label: 'Cách đọc (romaji hoặc kana)', value: p.reading, placeholder: 'Kiyomizu-dera' })}
    ${field({ name: 'alias', label: 'Tên bạn hay gọi', value: p.alias, placeholder: 'Chùa Thanh Thuỷ' })}
    ${field({ name: 'category', label: 'Loại', type: 'select', value: p.category, options: categoryOptions() })}
    ${field({ name: 'pref', label: 'Tỉnh', type: 'select', value: p.pref ?? '', options: prefOptions(), numeric: true })}
    ${field({ name: 'city', label: 'Thành phố, địa chỉ', value: p.city, full: true })}
    <div class="field full">
      <span class="label">Vị trí trên bản đồ</span>
      <div class="loc-line">
        <button type="button" class="btn btn-sm" data-act="locate">${icon('pin', 18)}<span>Đặt vị trí</span></button>
        <output data-pos>${posText(pos)}</output>
        <button type="button" class="linklike small" data-act="clear-pos"${attr('hidden', !pos)}>Xoá vị trí</button>
      </div>
    </div>
    ${isNew ? html`<fieldset class="full">
      <legend class="label">Trạng thái</legend>
      <label class="check"><input type="radio" name="status" value="visited"${attr('checked', status === 'visited')} data-change="status"><span>Đã đến</span></label>
      <label class="check"><input type="radio" name="status" value="wish"${attr('checked', status === 'wish')} data-change="status"><span>Muốn đi</span></label>
    </fieldset>
    <div class="full" data-visit-date${attr('hidden', status !== 'visited')}>${field({ name: 'visitDate', label: 'Ngày đến', type: 'date', value: preset.date || today(), max: today() })}</div>`
      : field({ name: 'wish', label: 'Muốn đi (lại)', type: 'checkbox', value: p.wish, full: true, hint: 'Hiện trong danh sách muốn đi và phần gợi ý gần đây.' })}
    ${field({ name: 'rating', label: 'Đánh giá của bạn', type: 'rating', value: p.rating, full: true })}
    ${field({ name: 'tags', label: 'Thẻ', type: 'tags', value: p.tags, full: true, placeholder: 'lá đỏ, đi với gia đình', hint: 'Thẻ “hoàng hôn”, “bình minh”, “cảnh đêm” dùng được với bộ lọc cảnh ở danh sách địa điểm.' })}
    ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: p.notes, full: true, rows: 3 })}
    ${field({ name: 'url', label: 'Trang web', type: 'url', value: p.url, full: true, placeholder: 'https://' })}
    ${field({ name: 'stayMin', label: 'Thời gian tham quan dự kiến', type: 'number', value: p.stayMin, suffix: 'phút', min: 0, step: 5, inputmode: 'numeric', hint: 'Dùng khi xếp lộ trình.' })}
    <details class="group"${attr('open', !!(p.fee != null && p.fee !== '') || !!p.openFrom || !!(p.seasons || []).length || !!p.bestFrom)}>
      <summary>Giá vé, giờ mở cửa, mùa đẹp</summary>
      <div class="form">
        ${field({ name: 'fee', label: 'Vé vào cửa', type: 'number', value: p.fee, suffix: 'yên', min: 0, step: 50, inputmode: 'numeric', hint: 'Nhập 0 nếu miễn phí.' })}
        ${field({ name: 'closedDays', label: 'Ngày nghỉ', value: p.closedDays, placeholder: 'thứ hai' })}
        ${field({ name: 'openFrom', label: 'Mở cửa từ', type: 'time', value: p.openFrom })}
        ${field({ name: 'openTo', label: 'Đóng cửa lúc', type: 'time', value: p.openTo, hint: 'Lịch trình chuyến đi cảnh báo nếu tới muộn hơn.' })}
        <fieldset class="full"><legend class="label">Nơi này đẹp vào mùa</legend>
          <div class="chips">${THEMES.map((t) => html`<label class="chip"><input type="checkbox" name="season_${t.id}" data-kind="bool"${attr('checked', (p.seasons || []).includes(t.id))}><span>${t.vi}</span></label>`)}</div>
        </fieldset>
        ${field({ name: 'bestFrom', label: 'Đẹp nhất từ (ngày/tháng)', value: showDayMonth(p.bestFrom), placeholder: '20/11' })}
        ${field({ name: 'bestTo', label: 'Đến (ngày/tháng)', value: showDayMonth(p.bestTo), placeholder: '5/12' })}
        ${field({ name: 'bestNote', label: 'Đẹp vì gì', value: p.bestNote, full: true, placeholder: 'Lá đỏ thắp đèn buổi tối' })}
      </div>
    </details>
    <details class="group" data-faith${attr('open', isFaith(p.category))}>
      <summary>Chùa, đền và goshuin</summary>
      <div class="form">
        ${field({ name: 'sect', label: 'Tông phái (宗派)', value: p.sect, lang: 'ja' })}
        ${field({ name: 'deity', label: 'Vị được thờ (御本尊 / 御祭神)', value: p.deity, lang: 'ja' })}
        ${field({ name: 'benefits', label: 'Thường cầu về (ご利益)', value: p.benefits, full: true })}
        ${field({ name: 'g_avail', label: 'Goshuin', type: 'select', value: g.avail || '', options: GOSHUIN_AVAIL })}
        ${field({ name: 'g_direct', label: 'Cách viết', type: 'select', value: g.direct || '', options: GOSHUIN_DIRECT })}
        ${field({ name: 'g_open', label: 'Bắt đầu nhận từ', type: 'time', value: g.open })}
        ${field({ name: 'g_close', label: 'Nhận đến', type: 'time', value: g.close, hint: 'Lộ trình sẽ cảnh báo nếu đến sau giờ này.' })}
        ${field({ name: 'g_fee', label: 'Phí goshuin', type: 'number', value: g.fee, suffix: 'yên', min: 0, step: 50, inputmode: 'numeric' })}
        ${field({ name: 'g_closed', label: 'Ngày nghỉ', value: g.closedDays, placeholder: 'Thứ hai, ngày lễ lớn…' })}
        ${field({ name: 'g_cash', label: 'Chỉ nhận tiền mặt', type: 'checkbox', value: g.cashOnly, full: true })}
      </div>
    </details>
    <div class="btn-row end">
      ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
      <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
      <button type="submit" class="btn btn-primary">Lưu địa điểm</button>
    </div>
  </form>`;

  return openSheet({
    title: isNew ? 'Thêm địa điểm' : 'Sửa địa điểm',
    tall: true,
    body,
    actions: {
      status: (el) => {
        $('[data-visit-date]', el.closest('form')).hidden = el.value !== 'visited';
      },
      locate: async (el) => {
        const form = el.closest('form');
        const res = await pickLocation({ ...(pos || {}), query: form.elements.name.value.trim(), category: form.elements.category.value });
        if (!res) return;
        pos = { lat: res.lat, lng: res.lng };
        $('[data-pos]', form).textContent = posText(pos);
        $('[data-act=clear-pos]', form).hidden = false;
        if (res.pref && !form.elements.pref.value) form.elements.pref.value = String(res.pref);
        if (res.city && !form.elements.city.value) form.elements.city.value = res.city;
        if (res.name && !form.elements.name.value.trim()) form.elements.name.value = res.name;
        form.dataset.dirty = '1';
      },
      'clear-pos': (el) => {
        pos = null;
        const form = el.closest('form');
        $('[data-pos]', form).textContent = posText(null);
        el.hidden = true;
        form.dataset.dirty = '1';
      },
      'ai-fill': async (el) => {
        const form = el.closest('form');
        const name = form.elements.name.value.trim();
        if (!name) {
          formError(form, 'Gõ tên địa điểm trước, rồi AI sẽ điền phần còn lại.');
          return;
        }
        if (!needAi()) return;
        await busy(el, async () => {
          const r = placeResult(await askJson(placePrompt({ name, hint: [form.elements.city.value, form.elements.reading.value].filter(Boolean).join(' ') })));
          if (!r.known) {
            toast('AI không nhận ra địa điểm này. Bạn hãy tự điền nhé.');
            return;
          }
          const fill = (key, value) => {
            const input = form.elements[key];
            if (value != null && value !== '' && input && !String(input.value).trim()) input.value = value;
          };
          fill('reading', r.reading);
          fill('city', r.city);
          fill('sect', r.sect);
          fill('deity', r.deity);
          fill('benefits', r.benefits);
          fill('notes', r.description);
          fill('tags', r.tags.join(', '));
          if (r.pref && !form.elements.pref.value) form.elements.pref.value = String(r.pref);
          if (r.category && isNew) form.elements.category.value = r.category;
          if (isFaith(form.elements.category.value)) $('[data-faith]', form).open = true;
          form.dataset.dirty = '1';
          toast(r.confidence < 0.5 ? 'AI đã điền nhưng không chắc lắm. Hãy kiểm tra kỹ trước khi lưu.' : 'AI đã điền các ô còn trống. Hãy xem lại trước khi lưu.', { ms: 5000 });
        });
      },
      delete: async () => {
        const visits = store.all('visits').filter((v) => v.placeId === place.id).length;
        const ok = await confirmDialog(
          `Xoá “${place.name}”${visits ? ` cùng ${visits} lượt ghé` : ''}? Goshuin và vật sưu tầm của nơi này vẫn được giữ lại.`,
          { ok: 'Xoá', danger: true },
        );
        if (!ok) return;
        await store.remove('places', place.id);
        closeSheet({ deleted: true });
        toast('Đã xoá địa điểm.');
      },
      save: async (form) => {
        const v = readForm(form);
        if (!v.name) {
          formError(form, 'Cần có tên địa điểm.');
          form.elements.name.focus();
          return;
        }
        if (isNew && v.status === 'visited' && !isYmd(v.visitDate)) {
          formError(form, 'Chọn ngày đến, hoặc đổi trạng thái sang “Muốn đi”.');
          return;
        }
        if (isNew && v.status === 'visited' && v.visitDate > today()) {
          formError(form, 'Ngày đến không thể ở tương lai. Nếu chưa đi, chọn “Muốn đi”.');
          return;
        }
        if (v.url && !/^https?:\/\//i.test(v.url)) v.url = `https://${v.url}`;
        const record = {
          ...(place || {}),
          name: v.name, reading: v.reading, alias: v.alias, category: category(v.category).id, pref: v.pref || null, city: v.city,
          lat: pos?.lat ?? null, lng: pos?.lng ?? null,
          wish: isNew ? v.status === 'wish' : !!v.wish,
          rating: v.rating || null, tags: v.tags, notes: v.notes, url: v.url, stayMin: v.stayMin || null,
          fee: v.fee, closedDays: v.closedDays, openFrom: v.openFrom, openTo: v.openTo,
          seasons: THEMES.filter((t) => v[`season_${t.id}`]).map((t) => t.id),
          bestFrom: parseDayMonth(v.bestFrom), bestTo: parseDayMonth(v.bestTo) || parseDayMonth(v.bestFrom), bestNote: v.bestNote,
          sect: v.sect, deity: v.deity, benefits: v.benefits,
          goshuin: { avail: v.g_avail, direct: v.g_direct, open: v.g_open, close: v.g_close, fee: v.g_fee, closedDays: v.g_closed, cashOnly: !!v.g_cash },
        };
        const saved = await store.save('places', record);
        if (isNew && v.status === 'visited') await store.save('visits', { placeId: saved.id, date: v.visitDate, photoIds: [], ...(preset.visit || {}) });
        form.dataset.dirty = '';
        closeSheet(saved);
        toast(isNew ? 'Đã thêm địa điểm.' : 'Đã lưu thay đổi.');
      },
    },
  });
}

/** Tạo nhanh một địa điểm chỉ từ tên (dùng trong bộ chọn địa điểm của các form khác). */
export function quickCreatePlace(name, preset = {}) {
  return openPlaceForm(null, { name, status: 'visited', ...preset }).then((p) => (p && !p.deleted ? p : null));
}

/**
 * Form lượt ghé.
 * @param {string} placeId
 * @param {object|null} visit bản ghi đang sửa hoặc null
 * @param {object} preset {date, photoIds, tripId}
 */
export function openVisitForm(placeId, visit = null, preset = {}) {
  const place = store.get('places', placeId);
  if (!place) return Promise.resolve(undefined);
  const isNew = !visit;
  const v = { date: today(), photoIds: [], ...preset, ...(visit || {}) };
  const trips = store.all('trips').slice().sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  let picker = null;
  let saved = false;
  let dateTouched = !!preset.date || !isNew;

  return openSheet({
    title: isNew ? `Ghi lượt ghé: ${place.name}` : `Sửa lượt ghé: ${place.name}`,
    tall: true,
    body: html`<form class="form" data-submit="save" novalidate>
      ${field({ name: 'date', label: 'Ngày', type: 'date', value: v.date, required: true, max: today() })}
      ${field({ name: 'time', label: 'Giờ đến', type: 'time', value: v.time })}
      ${field({ name: 'companions', label: 'Đi cùng', value: v.companions, placeholder: 'Lan, Minh', full: true })}
      ${field({ name: 'cost', label: 'Chi phí tại đây', type: 'number', value: v.cost, suffix: 'yên', min: 0, step: 50, inputmode: 'numeric', hint: 'Vé vào cửa, gửi xe…' })}
      ${field({ name: 'tripId', label: 'Thuộc chuyến đi', type: 'select', value: v.tripId || '', options: [['', 'Không thuộc chuyến nào'], ...trips.map((t) => [t.id, t.name])] })}
      ${field({ name: 'notes', label: 'Ghi chú', type: 'textarea', value: v.notes, full: true, rows: 4 })}
      <div class="field full"><span class="label">Ảnh</span><div data-photos></div></div>
      <div class="btn-row end">
        ${isNew ? '' : html`<button type="button" class="btn btn-danger" data-act="delete">${icon('trash', 18)}<span>Xoá</span></button><span class="grow"></span>`}
        <button type="button" class="btn" data-act="close-sheet">Huỷ</button>
        <button type="submit" class="btn btn-primary">Lưu lượt ghé</button>
      </div>
    </form>`,
    onMount: (el) => {
      const form = $('form', el);
      form.elements.date.addEventListener('input', () => { dateTouched = true; });
      picker = createPhotoPicker($('[data-photos]', el), v.photoIds, {
        onMeta: (meta) => {
          // Ảnh có ngày chụp: lấy làm ngày ghé nếu người dùng chưa tự chọn ngày.
          if (isNew && !dateTouched && meta.takenAt && meta.takenAt <= today() && meta.takenAt !== form.elements.date.value) {
            form.elements.date.value = meta.takenAt;
            if (meta.takenTime && !form.elements.time.value) form.elements.time.value = meta.takenTime;
            toast(`Đã lấy ngày chụp ${fmtDate(meta.takenAt)} từ ảnh.`);
          }
        },
      });
      return () => {
        if (!saved) picker.rollback().catch(() => {});
      };
    },
    actions: {
      delete: async () => {
        if (!(await confirmDialog('Xoá lượt ghé này cùng ảnh của nó?', { ok: 'Xoá', danger: true }))) return;
        saved = true;
        await store.remove('visits', visit.id);
        closeSheet({ deleted: true });
        toast('Đã xoá lượt ghé.');
      },
      save: async (form) => {
        const f = readForm(form);
        if (!isYmd(f.date)) {
          formError(form, 'Chọn ngày ghé.');
          return;
        }
        if (f.date > today()) {
          formError(form, 'Ngày ghé không thể ở tương lai.');
          return;
        }
        const record = { ...(visit || {}), placeId, date: f.date, time: f.time, companions: f.companions, cost: f.cost, tripId: f.tripId || null, notes: f.notes, photoIds: picker.ids() };
        const out = isNew ? await store.addVisit(placeId, record) : await store.save('visits', record);
        await picker.commit();
        saved = true;
        form.dataset.dirty = '';
        closeSheet(out);
        toast(isNew ? 'Đã ghi lượt ghé.' : 'Đã lưu lượt ghé.');
      },
    },
  });
}

/** "Đã đến hôm nay": ghi ngay một lượt ghé, có nút hoàn tác. */
export async function quickVisit(placeId) {
  const visit = await store.addVisit(placeId, { date: today() });
  const place = store.get('places', placeId);
  toast(`Đã ghi: đến ${place.name} hôm nay.`, {
    action: { label: 'Hoàn tác', run: () => store.remove('visits', visit.id) },
  });
  return visit;
}

