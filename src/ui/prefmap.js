// Bản đồ 47 tỉnh dạng ô: mỗi tỉnh một ô, tô đậm dần theo số địa điểm đã đến.

import { html, raw, esc, icon } from '../dom.js';
import { PREFS, GRID, pref } from '../data/prefectures.js';
import { byPrefecture, prefLevel, PREF_LEVELS, buildIndex } from '../lib/stats.js';
import * as store from '../store.js';
import { openSheet, closeSheet, toast } from './core.js';
import { placeRow } from './widgets.js';
import { romajiName } from '../lib/text.js';

/** Tên tỉnh trong ô, tên dài thì ngắt làm hai dòng. */
const tileText = (p) => {
  const lines = p.tile.split('/');
  return lines.map((t, i) => `<text x="${p.x + 0.5}" y="${p.y + 0.52 + (i - (lines.length - 1) / 2) * 0.3}">${esc(t)}</text>`).join('');
};

/** SVG bản đồ ô. Mỗi ô là một nút bấm được (data-act="pref" data-code). */
export function tileMapSvg(db, { interactive = true } = {}) {
  const stats = byPrefecture(db);
  const marks = new Set((db.meta?.prefMarks || []).map(Number));
  const tiles = PREFS.map((p) => {
    const n = stats.get(p.code)?.places || 0;
    const lv = prefLevel(n, marks.has(p.code));
    const label = `${p.romaji}: ${n ? `${n} địa điểm đã đến` : marks.has(p.code) ? 'đã đặt chân' : 'chưa đến'}`;
    const a = interactive ? ` class="tile lv${lv}" data-act="pref" data-code="${p.code}" tabindex="0" role="button" aria-label="${esc(label)}"` : ` class="lv${lv}"`;
    return `<g${a}><title>${esc(label)}</title><rect x="${p.x + 0.03}" y="${p.y + 0.03}" width="0.94" height="0.94" rx="0.1"/>${tileText(p)}</g>`;
  }).join('');
  return raw(`<svg class="tilemap" viewBox="0 0 ${GRID.cols} ${GRID.rows}" role="group" aria-label="Bản đồ 47 tỉnh của Nhật Bản">${tiles}</svg>`);
}

export function tileLegend() {
  return html`<div class="scale" aria-hidden="true">${PREF_LEVELS.map((l, i) => html`<span><i class="sw${i}"></i>${l}</span>`)}</div>`;
}

/** Mở bảng thông tin một tỉnh: địa điểm đã đến, muốn đi, nút đánh dấu "đã đặt chân". */
export function openPref(code) {
  const p = pref(code);
  if (!p) return Promise.resolve();
  const db = store.snapshot();
  const idx = buildIndex(db);
  const inPref = db.places.filter((x) => x.pref === p.code);
  const visited = inPref.filter((x) => idx.visited(x.id)).sort((a, b) => (idx.lastVisit(b.id) || '').localeCompare(idx.lastVisit(a.id) || ''));
  const wish = inPref.filter((x) => !idx.visited(x.id));
  const marks = new Set((db.meta?.prefMarks || []).map(Number));
  const marked = marks.has(p.code);
  const row = byPrefecture(db).get(p.code);
  // Thành phố hoặc quận lấy từ phần đầu của ô "Thành phố, địa chỉ" (ví dụ "Kyoto, Higashiyama" → Kyoto); chỉ nêu tên viết bằng chữ Latinh.
  const cities = [...new Set(visited.map((x) => String(x.city || '').trim().split(/[\s,、]+/)[0]).filter((c) => romajiName({ name: c })))];

  return openSheet({
    title: p.romaji,
    tall: true,
    body: html`<div class="stack">
      <p class="lede">${row
        ? `Đã đến ${row.places} địa điểm với ${row.visits} lượt ghé${row.goshuin ? `, nhận ${row.goshuin} goshuin` : ''}.`
        : marked ? 'Bạn đã đánh dấu là từng đặt chân tới tỉnh này.' : 'Bạn chưa ghi địa điểm nào ở tỉnh này.'}</p>
      ${cities.length ? html`<p class="small">Đã ghé ${cities.length} thành phố, quận: ${cities.join(', ')}.</p>` : ''}
      ${visited.length ? html`<div><div class="section-head"><h2>Đã đến</h2></div><ul class="list">${visited.map((x) => placeRow(x, idx, { title: romajiName(x) || x.name }))}</ul></div>` : ''}
      ${wish.length ? html`<div><div class="section-head"><h2>Muốn đi</h2></div><ul class="list">${wish.map((x) => placeRow(x, idx, { title: romajiName(x) || x.name }))}</ul></div>` : ''}
      ${!row ? html`<button type="button" class="btn btn-block" data-act="mark">${marked ? 'Bỏ đánh dấu đã đặt chân' : 'Đánh dấu đã từng đặt chân tới đây'}</button>` : ''}
      <a class="btn btn-primary btn-block" href="#/places?pref=${p.code}" data-act="go">${icon('list', 18)}<span>Mở danh sách địa điểm của tỉnh</span></a>
    </div>`,
    actions: {
      mark: async () => {
        if (marked) marks.delete(p.code);
        else marks.add(p.code);
        await store.setMeta('prefMarks', [...marks].sort((a, b) => a - b));
        closeSheet();
        toast(marked ? 'Đã bỏ đánh dấu.' : `Đã đánh dấu ${p.romaji}.`);
      },
      go: (el) => {
        closeSheet();
        location.hash = el.getAttribute('href');
      },
    },
  });
}

/** Phím Enter/Space trên ô bản đồ hoạt động như bấm chuột. */
export function wireTileKeys(root) {
  const onKey = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.tile')) {
      e.preventDefault();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  };
  root.addEventListener('keydown', onKey);
  return () => root.removeEventListener('keydown', onKey);
}
