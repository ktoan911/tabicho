// Bản đồ 47 tỉnh dạng ô: mỗi tỉnh một ô, tô đậm dần theo số địa điểm đã đến.

import { specialtiesOf } from '../lib/food.js';
import { html, raw, esc, icon } from '../dom.js';
import { PREFS, GRID, REGIONS, pref } from '../data/prefectures.js';
import { byPrefecture, prefLevel, PREF_LEVELS, visitedPrefs, regionCoverage, buildIndex } from '../lib/stats.js';
import * as store from '../store.js';
import { openSheet, closeSheet, progressBar, toast } from './core.js';
import { placeRow } from './widgets.js';

/** SVG bản đồ ô. Mỗi ô là một nút bấm được (data-act="pref" data-code). */
export function tileMapSvg(db, { interactive = true } = {}) {
  const stats = byPrefecture(db);
  const marks = new Set((db.meta?.prefMarks || []).map(Number));
  const tiles = PREFS.map((p) => {
    const n = stats.get(p.code)?.places || 0;
    const lv = prefLevel(n, marks.has(p.code));
    const label = `${p.romaji}: ${n ? `${n} địa điểm đã đến` : marks.has(p.code) ? 'đã đặt chân' : 'chưa đến'}`;
    const a = interactive ? ` class="tile lv${lv}" data-act="pref" data-code="${p.code}" tabindex="0" role="button" aria-label="${esc(label)}"` : ` class="lv${lv}"`;
    return `<g${a}><title>${esc(label)}</title><rect x="${p.x + 0.03}" y="${p.y + 0.03}" width="0.94" height="0.94" rx="0.1"/><text x="${p.x + 0.5}" y="${p.y + 0.52}">${esc(p.short)}</text></g>`;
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
  // Thành phố hoặc quận lấy từ phần đầu của ô "Thành phố, địa chỉ" (ví dụ "京都市 東山区" → 京都市).
  const cities = [...new Set(visited.map((x) => String(x.city || '').trim().split(/[\s,、]+/)[0]).filter(Boolean))];
  const dishes = specialtiesOf(p.code, db.foods || []);

  return openSheet({
    title: `${p.romaji} (${p.ja})`,
    tall: true,
    body: html`<div class="stack">
      <p class="lede">${row
        ? `Đã đến ${row.places} địa điểm với ${row.visits} lượt ghé${row.goshuin ? `, nhận ${row.goshuin} goshuin` : ''}.`
        : marked ? 'Bạn đã đánh dấu là từng đặt chân tới tỉnh này.' : 'Bạn chưa ghi địa điểm nào ở tỉnh này.'}</p>
      ${cities.length ? html`<p class="small">Đã ghé ${cities.length} thành phố, quận: ${cities.join('、')}.</p>` : ''}
      ${dishes.length ? html`<p class="small">Đặc sản gợi ý: ${dishes.map((d) => `${d.name}${d.tried ? ' (đã thử)' : ''}`).join(', ')}. <a href="#/food?t=prefs" data-act="go">Nhật ký ẩm thực</a></p>` : ''}
      ${visited.length ? html`<div><div class="section-head"><h2>Đã đến</h2></div><ul class="list">${visited.map((x) => placeRow(x, idx))}</ul></div>` : ''}
      ${wish.length ? html`<div><div class="section-head"><h2>Muốn đi</h2></div><ul class="list">${wish.map((x) => placeRow(x, idx))}</ul></div>` : ''}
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

export function view() {
  const db = store.snapshot();
  const done = visitedPrefs(db);
  const regions = regionCoverage(db);
  const stats = byPrefecture(db);
  const ranked = [...stats.values()].sort((a, b) => b.places - a.places || b.visits - a.visits);

  return {
    title: 'Bản đồ 47 tỉnh',
    tab: 'more',
    back: '#/more',
    body: html`<div class="stack-lg">
      <div class="plate pad stack">
        <p>Bạn đã đặt chân tới <strong>${done.size}</strong> trong 47 tỉnh.${done.size === 47 ? ' Trọn vẹn cả nước Nhật!' : ''}</p>
        ${tileMapSvg(db)}
        ${tileLegend()}
        <p class="hint">Đây là bản đồ ô: mỗi tỉnh một ô, xếp gần đúng theo vị trí địa lý. Chạm vào một ô để xem chi tiết.</p>
      </div>
      <div>
        <div class="section-head"><h2>Theo vùng</h2></div>
        <ul class="list">${regions.map((r) => {
          const reg = REGIONS.find((x) => x.id === r.region);
          return html`<li class="row"><span class="row-main"><span class="row-title">${reg.vi} <span class="reading">${reg.ja}</span></span>
            <span class="progress-line">${progressBar(r.done, r.total, reg.vi)}<span class="num">${r.done}/${r.total} tỉnh</span></span></span></li>`;
        })}</ul>
      </div>
      ${ranked.length ? html`<div>
        <div class="section-head"><h2>Tỉnh đã đến</h2></div>
        <table class="data plate">
          <thead><tr><th>Tỉnh</th><th class="n">Địa điểm</th><th class="n">Lượt ghé</th><th class="n">Goshuin</th></tr></thead>
          <tbody>${ranked.map((r) => html`<tr><td><button type="button" class="linklike" data-act="pref" data-code="${r.code}">${pref(r.code).romaji}</button> <span class="muted">${pref(r.code).ja}</span></td><td class="n">${r.places}</td><td class="n">${r.visits}</td><td class="n">${r.goshuin}</td></tr>`)}</tbody>
        </table>
      </div>` : ''}
    </div>`,
    actions: { pref: (el) => openPref(Number(el.dataset.code)) },
    mount: (root) => wireTileKeys(root),
  };
}
