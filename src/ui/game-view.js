// Hành trình khám phá: cấp độ và EXP, chuỗi tuần, nhiệm vụ tuần, danh hiệu, bingo, passport 47 tỉnh, thẻ địa danh.

import { html, icon, joinText } from '../dom.js';
import { today, fmtDate, fmtDayMonth } from '../lib/dates.js';
import { fmtNumber } from '../lib/text.js';
import { levelOf, expBreakdown, weekStreak, weeklyQuests, bingo, titles, TIER_NAMES, EXP, expForLevel, RANKS } from '../lib/gamify.js';
import { REGIONS, PREFS, prefShortJa } from '../data/prefectures.js';
import { category } from '../models.js';
import * as store from '../store.js';
import { progressBar, photoImg, emptyState } from './core.js';

/** Thẻ nhỏ cho trang chủ: cấp độ và nhiệm vụ tuần. */
export function levelCard(db, now = today()) {
  const xp = expBreakdown(db, now);
  const lv = levelOf(xp.total);
  const q = weeklyQuests(db, now);
  const streak = weekStreak(db, now);
  return html`<a class="plate pad level-card" href="#/journey">
    <span class="badge lg"><span>${lv.level}</span><small>cấp</small></span>
    <span class="row-main">
      <span class="row-title">${lv.rank.vi} <span class="reading">${lv.rank.ja}</span></span>
      <span class="progress-line">${progressBar(lv.into, lv.need, 'EXP tới cấp sau')}<span class="num">${fmtNumber(lv.into)}/${fmtNumber(lv.need)}</span></span>
      <span class="row-meta">${joinText([`Nhiệm vụ tuần ${q.done}/3`, streak.current ? `chuỗi ${streak.current} tuần` : ''], ' / ')}</span>
    </span>
    ${icon('next', 18)}
  </a>`;
}

function firstVisits(db) {
  const placeById = new Map(db.places.map((p) => [p.id, p]));
  const pref = new Map();
  const place = new Map();
  for (const v of db.visits) {
    const p = placeById.get(v.placeId);
    if (!p || !v.date) continue;
    const cur = place.get(p.id) || { place: p, first: v.date, count: 0, photo: null };
    cur.count++;
    if (v.date < cur.first) cur.first = v.date;
    if (!cur.photo && v.photoIds?.[0]) cur.photo = v.photoIds[0];
    place.set(p.id, cur);
    if (p.pref && (!pref.has(p.pref) || v.date < pref.get(p.pref))) pref.set(p.pref, v.date);
  }
  return { pref, place };
}

export function view(params, query = {}) {
  const db = store.snapshot();
  const now = today();
  const tab = ['level', 'bingo', 'passport', 'cards'].includes(query.t) ? query.t : 'level';
  const xp = expBreakdown(db, now);
  const lv = levelOf(xp.total);

  const levelTab = () => {
    const q = weeklyQuests(db, now);
    const streak = weekStreak(db, now);
    const ts = titles(db);
    const nextRank = RANKS.find((r) => r.from > lv.level);
    return html`<div class="stack-lg">
      <section class="plate pad stack">
        <div class="progress-line">${progressBar(lv.into, lv.need, 'EXP tới cấp sau')}<span class="num">${fmtNumber(lv.into)}/${fmtNumber(lv.need)} EXP</span></div>
        <p class="small">Còn ${fmtNumber(lv.next - lv.exp)} EXP nữa lên cấp ${lv.level + 1}.${nextRank ? ` Tới cấp ${nextRank.from} bạn lên hạng ${nextRank.vi} (${nextRank.ja}), cần tổng ${fmtNumber(expForLevel(nextRank.from))} EXP.` : ''}</p>
        <p class="small">${streak.current ? html`Chuỗi <strong>${streak.current} tuần</strong> liên tiếp có đi chơi${streak.thisWeek ? '' : ', tuần này chưa đi'}.` : 'Chưa có chuỗi tuần nào đang chạy.'} Kỷ lục: ${streak.best} tuần.</p>
      </section>

      <section>
        <div class="section-head"><h2>Nhiệm vụ tuần này</h2><span class="num small">${fmtDayMonth(q.start)} – ${fmtDayMonth(q.end)}</span></div>
        <ul class="list">${q.quests.map((x) => html`<li class="row">
          <span class="badge sm${x.done ? ' done' : ' off'}">${x.done ? icon('check', 16) : ''}</span>
          <span class="row-main"><span class="row-title${x.done ? ' struck' : ''}">${x.text}</span><span class="row-meta">${x.value}/${x.target}</span></span>
          <span class="row-end small muted">+${EXP.quest} EXP</span>
        </li>`)}</ul>
        <p class="lede small">Nhiệm vụ tự đánh dấu khi bạn ghi lượt ghé, ảnh, món ăn, chuyến tàu trong tuần. Mỗi thứ hai có bộ mới.</p>
      </section>

      <section>
        <div class="section-head"><h2>Danh hiệu</h2></div>
        <div class="medals">${ts.map((t) => html`<div class="medal${t.tier ? '' : ' locked'}">
          <span class="badge lg">${t.glyph}</span>
          <strong>${t.name}</strong>
          <p>${t.desc}: ${t.value}${t.next ? `/${t.next}` : ''}</p>
          <span class="pips" aria-label="Bậc: ${TIER_NAMES[t.tier]}">${[1, 2, 3].map((n) => html`<i${t.tier >= n ? html` class="on"` : ''}></i>`)}</span>
          <p>${TIER_NAMES[t.tier]}</p>
        </div>`)}</div>
        <p class="lede small" style="margin-top:10px"><a href="#/badges">Xem thêm huy hiệu thành tích</a></p>
      </section>

      <section>
        <div class="section-head"><h2>Điểm đến từ đâu</h2><span class="num">${fmtNumber(xp.total)} EXP</span></div>
        ${xp.rows.length ? html`<dl class="kv plate">${xp.rows.map((r) => html`<dt>${r.label}</dt><dd>${r.count} lần, <strong>${fmtNumber(r.exp)} EXP</strong></dd>`)}</dl>` : html`<p class="lede small">Ghi lượt ghé đầu tiên để nhận EXP.</p>`}
        <p class="lede small">Lượt ghé ${EXP.visit}, nơi mới thêm ${EXP.newPlace}, tỉnh mới thêm ${EXP.newPref}, goshuin và con dấu ${EXP.item}, chuyến đi hoàn thành ${EXP.trip}. Điểm tính lại từ ghi chép nên sửa hay xoá ghi chép thì điểm đổi theo.</p>
      </section>
    </div>`;
  };

  const bingoTab = () => {
    const b = bingo(db, store.getMeta('checks', {}));
    return html`<div class="stack">
      <p>${b.lines ? html`<strong>BINGO × ${b.lines}</strong>, đã mở ${b.done}/25 ô.` : `Đã mở ${b.done}/25 ô. Kín một hàng ngang, dọc hoặc chéo là được một bingo.`}</p>
      <div class="bingo" role="list">${b.cells.map((c) => html`<div class="cell${c.done ? ' on' : ''}" role="listitem" aria-label="${c.text}${c.done ? ', đã xong' : ''}">${c.done ? icon('check', 16) : ''}<span>${c.text}</span></div>`)}</div>
      <p class="lede small">Các ô tự mở theo ghi chép. Ô “đúng mùa” cần địa điểm có gắn mùa hoa anh đào hoặc lá đỏ và một lượt ghé trong mùa đó.</p>
    </div>`;
  };

  const passportTab = () => {
    const f = firstVisits(db);
    return html`<div class="stack">
      <p>Hộ chiếu của bạn có <strong class="num">${f.pref.size}</strong>/47 con dấu.</p>
      ${REGIONS.map((r) => html`<section class="plate pad">
        <h3 class="passport-region">${r.vi} <span class="reading">${r.ja}</span></h3>
        <div class="passport">${PREFS.filter((p) => p.region === r.id).map((p) => {
          const date = f.pref.get(p.code);
          return html`<div class="visa${date ? ' on' : ''}" aria-label="${p.romaji}${date ? `, lần đầu ${fmtDate(date)}` : ', chưa đến'}">
            <span class="seal-ring"><span>${prefShortJa(p.code)}</span></span>
            <small>${date ? `${date.slice(5, 7)}/${date.slice(0, 4)}` : p.romaji}</small>
          </div>`;
        })}</div>
      </section>`)}
    </div>`;
  };

  const cardsTab = () => {
    const cards = [...firstVisits(db).place.values()].sort((a, b) => b.first.localeCompare(a.first));
    if (!cards.length) return emptyState('Chưa có thẻ nào', 'Mỗi nơi bạn ghé trở thành một thẻ địa danh. Thêm ảnh vào lượt ghé để thẻ có hình.');
    return html`<div class="stack">
      <p>${cards.length} thẻ địa danh.</p>
      <div class="cards">${cards.map((c) => {
        const cat = category(c.place.category);
        return html`<a class="card g-${cat.group}" href="#/places/${c.place.id}">
          <span class="card-art photo">${c.photo ? photoImg(c.photo, 'thumb', c.place.name) : html`<span class="glyph">${cat.glyph}</span>`}</span>
          <span class="card-body"><strong>${c.place.name}</strong>
          <small>${joinText([c.place.pref ? prefShortJa(c.place.pref) : '', cat.vi], ' / ')}</small>
          <small>${joinText([`từ ${fmtDate(c.first)}`, c.count > 1 ? `${c.count} lượt` : ''], ' / ')}</small></span>
        </a>`;
      })}</div>
    </div>`;
  };

  const TABS = [['level', 'Cấp độ'], ['bingo', 'Bingo'], ['passport', 'Passport'], ['cards', 'Thẻ địa danh']];
  const body = html`<div class="stack-lg">
    <div class="sign g-culture">
      <div class="sign-main">
        <p class="sign-reading">${lv.rank.ja}</p>
        <h2 class="sign-name">Cấp ${lv.level}</h2>
        <p class="sign-sub">${lv.rank.vi}, tổng ${fmtNumber(lv.exp)} EXP</p>
      </div>
      <div class="sign-band"></div>
      <div class="sign-adj"><span>${lv.level > 1 ? html`<span>Cấp ${lv.level - 1}</span>` : ''}</span><span class="here">Đang ở đây</span><span class="to-next"><span>Cấp ${lv.level + 1}</span></span></div>
    </div>
    <nav class="tabs" aria-label="Hành trình khám phá">${TABS.map(([t, label]) => html`<a href="#/journey${t === 'level' ? '' : `?t=${t}`}"${t === tab ? html` aria-current="true"` : ''}>${label}</a>`)}</nav>
    ${tab === 'bingo' ? bingoTab() : tab === 'passport' ? passportTab() : tab === 'cards' ? cardsTab() : levelTab()}
  </div>`;

  return { title: 'Hành trình khám phá', tab: 'more', back: '#/more', body };
}
