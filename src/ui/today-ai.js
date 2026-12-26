// AI Travel Assistant: "Hôm nay đi đâu?", dịch biển giới thiệu, trích địa điểm từ văn bản hoặc đường dẫn bản đồ.

import { html, icon, joinText, attr } from '../dom.js';
import { byId } from '../models.js';
import { today, fmtDateLong, isYmd } from '../lib/dates.js';
import { fmtYen } from '../lib/text.js';
import { TODAY_INTERESTS, todayPrompt, todayResult, signPrompt, signResult, extractPrompt, extractResult, suggestPrompt, suggestResult } from '../lib/ai-prompts.js';
import { ENTRY_TYPES } from '../lib/timeline.js';
import { fetchForecast, forecastLine } from '../lib/weather.js';
import { themesAround } from '../lib/seasons.js';
import { parseMapLink } from '../lib/nearby.js';
import { importImage, toDataUrl } from '../lib/image.js';
import { hasPos } from '../lib/geo.js';
import { buildIndex } from '../lib/stats.js';
import { pref, prefShortJa, prefFromAddress } from '../data/prefectures.js';
import { reverseGeocode } from '../lib/geocode.js';
import * as store from '../store.js';
import { openSheet, toast, busy, rerender, currentPosition, copyText } from './core.js';
import { catBadge } from './widgets.js';
import { needAi, askJson, aiOn, AI_PRIVACY } from './ai-ui.js';
import { openPlaceForm } from './place-form.js';

const HOURS = [[3, '3 giờ'], [6, '6 giờ'], [10, 'Cả ngày'], [-3, 'Sau giờ làm']];
const BUDGETS = [[1000, '¥1.000'], [3000, '¥3.000'], [5000, '¥5.000'], [10000, '¥10.000'], [0, 'Không giới hạn']];

const state = { hours: 6, budget: 3000, interest: 'faith', hidden: false, surprise: false, origin: null, date: '', start: '', result: null, weather: null, error: '' };

const nextHalfHour = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function originOf() {
  if (state.origin) return state.origin;
  const home = store.getMeta('home', null);
  return hasPos(home) ? { label: home.label || 'Nhà', lat: home.lat, lng: home.lng, pref: home.pref || null } : null;
}

/** Thêm một gợi ý của AI vào danh sách muốn đi; trả về địa điểm (có sẵn hoặc vừa tạo). */
async function wishFromIdea(idea, tag = 'AI gợi ý') {
  const existing = store.findPlaceByName(idea.name);
  if (existing) return existing;
  return store.save('places', { name: idea.name, reading: idea.reading || '', category: idea.category || 'other', pref: idea.pref || null, city: idea.city || '', wish: true, notes: idea.note || idea.what || idea.why || '', tags: [tag], goshuin: {}, lat: idea.lat ?? null, lng: idea.lng ?? null });
}

function gmapsRouteUrl(origin, stops) {
  const names = stops.filter((s) => s.type !== 'move').map((s) => s.name);
  if (!names.length) return '';
  const q = new URLSearchParams({ api: '1', travelmode: 'transit', destination: names[names.length - 1] });
  if (hasPos(origin)) q.set('origin', `${origin.lat},${origin.lng}`);
  if (names.length > 1) q.set('waypoints', names.slice(0, -1).slice(0, 8).join('|'));
  return `https://www.google.com/maps/dir/?${q}`;
}

function resultBlock(r, origin) {
  const total = r.total ?? r.stops.reduce((n, s) => n + (s.cost || 0), 0);
  const map = gmapsRouteUrl(origin, r.stops);
  return html`<section class="stack" data-plan>
    <div class="section-head"><h2>${r.title || 'Gợi ý cho hôm nay'}</h2>${total ? html`<span class="num">khoảng ${fmtYen(total)}</span>` : ''}</div>
    ${r.summary ? html`<p>${r.summary}</p>` : ''}
    ${state.weather ? html`<p class="lede small">Thời tiết: ${forecastLine(state.weather)}.</p>` : ''}
    <div class="list strip g-culture">${r.stops.map((s) => html`<div class="row strip-item" style="--c:var(--g-culture)">
      <span class="badge">${(byId(ENTRY_TYPES, s.type) || ENTRY_TYPES[1]).glyph}</span>
      <span class="row-main vstack">
        <span class="row-title">${s.name}${s.start ? html`<span class="reading">${joinText([s.start, s.end], '–')}</span>` : ''}</span>
        <span class="row-meta">${joinText([s.reading, s.pref ? prefShortJa(s.pref) : '', s.city, s.cost ? `khoảng ${fmtYen(s.cost)}` : '', s.fromWishlist ? 'trong danh sách muốn đi' : ''], ' / ')}</span>
        ${s.what ? html`<span class="small">${s.what}</span>` : ''}
      </span>
    </div>`)}</div>
    ${r.rainPlan ? html`<p class="notice">Nếu trời mưa: ${r.rainPlan}</p>` : ''}
    <div class="btn-row">
      <button type="button" class="btn btn-primary grow" data-act="save-plan">${icon('bag', 18)}<span>Lưu thành chuyến đi</span></button>
      ${map ? html`<a class="btn grow" href="${map}" target="_blank" rel="noopener">${icon('nav', 18)}<span>Mở Google Maps</span></a>` : ''}
    </div>
    <p class="ai-note">AI gợi ý từ kiến thức chung, không tra cứu giờ tàu hay giờ mở cửa. Giờ giấc và chi phí là ước lượng: hãy kiểm tra lại trước khi đi.</p>
  </section>`;
}

export function todayView() {
  const origin = originOf();
  const date = state.date || today();
  const start = state.start || (date === today() ? nextHalfHour() : '09:00');
  const chips = (name, options, value) => html`<div class="chips" role="radiogroup">${options.map(([v, label]) => html`<label class="chip"><input type="radio" name="${name}" value="${v}"${attr('checked', String(v) === String(value))}><span>${label}</span></label>`)}</div>`;

  const body = html`<div class="stack-lg">
    <form class="stack" data-submit="go" novalidate>
      <div class="plate pad stack">
        <fieldset><legend class="label">Thời gian rảnh</legend>${chips('hours', HOURS, state.hours)}</fieldset>
        <fieldset><legend class="label">Ngân sách</legend>${chips('budget', BUDGETS, state.budget)}</fieldset>
        <fieldset><legend class="label">Sở thích hôm nay</legend>${chips('interest', TODAY_INTERESTS.map((i) => [i.id, i.vi]), state.interest)}</fieldset>
        <label class="check"><input type="checkbox" name="hidden"${attr('checked', state.hidden)}><span>Ưu tiên chỗ ít khách du lịch biết</span></label>
        <label class="check"><input type="checkbox" name="surprise"${attr('checked', state.surprise)}><span>Chuyến đi bất ngờ<small>Để AI tự chọn một hướng bạn ít nghĩ tới.</small></span></label>
        <div class="form">
          <div class="field"><label class="label" for="td-date">Ngày</label><input id="td-date" type="date" name="date" value="${date}"></div>
          <div class="field"><label class="label" for="td-start">Xuất phát lúc</label><input id="td-start" type="time" name="start" value="${start}"></div>
        </div>
        <div class="field">
          <span class="label">Xuất phát từ</span>
          <div class="loc-line">
            <output>${origin ? `${origin.label}${origin.pref ? ` (${prefShortJa(origin.pref)})` : ''}` : 'Chưa có điểm xuất phát'}</output>
            <button type="button" class="btn btn-sm" data-act="here">${icon('locate', 18)}<span>Dùng vị trí hiện tại</span></button>
          </div>
          ${origin ? '' : html`<small class="hint">Bấm nút trên, hoặc đặt nhà trong Cài đặt để AI biết bạn đi từ đâu.</small>`}
        </div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">${icon('spark', 18)}<span>${state.result ? 'Tạo lịch trình khác' : 'Tạo lịch trình AI'}</span></button>
      ${aiOn() ? '' : html`<p class="notice">Tính năng này cần API key DeepInfra. <a href="#/settings"><strong>Mở Cài đặt</strong></a></p>`}
    </form>
    ${state.error ? html`<p class="form-error" role="alert">${state.error}</p>` : ''}
    ${state.result ? resultBlock(state.result, origin) : html`<p class="lede small">${AI_PRIVACY} Ở đây AI nhận tên những nơi bạn đã đi, danh sách muốn đi, những nơi bạn chấm điểm cao và vị trí xuất phát.</p>`}
  </div>`;

  return {
    title: 'Hôm nay đi đâu?',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      here: async (el) => {
        await busy(el, async () => {
          const pos = await currentPosition();
          let prefCode = null;
          let label = 'Vị trí hiện tại';
          try {
            const r = await reverseGeocode(pos.lat, pos.lng);
            prefCode = r?.pref || prefFromAddress(r?.address, r?.displayName) || null;
            if (r?.city) label = r.city;
          } catch { /* không có mạng: vẫn dùng toạ độ */ }
          state.origin = { label, lat: pos.lat, lng: pos.lng, pref: prefCode };
        });
        rerender();
      },
      go: async (form) => {
        const el = form.elements;
        Object.assign(state, {
          hours: Number(el.hours.value) || 6, budget: Number(el.budget.value) || 0, interest: el.interest.value || 'random',
          hidden: el.hidden.checked, surprise: el.surprise.checked, date: isYmd(el.date.value) ? el.date.value : today(), start: el.start.value || '09:00', error: '',
        });
        if (!needAi()) return;
        const o = originOf();
        if (!o) {
          state.error = 'Cần biết bạn xuất phát từ đâu. Bấm “Dùng vị trí hiện tại” hoặc đặt nhà trong Cài đặt.';
          rerender();
          return;
        }
        const db = store.snapshot();
        const idx = buildIndex(db);
        await busy(form.querySelector('button[type=submit]'), async () => {
          state.weather = null;
          try {
            const list = await fetchForecast(o.lat, o.lng, { days: 7 });
            state.weather = list.find((f) => f.date === state.date) || null;
          } catch { /* không có dự báo thì vẫn lập lịch trình */ }
          const region = pref(o.pref)?.region;
          const season = region ? themesAround(state.date, region, 0).map((x) => x.theme.vi).join(', ') : '';
          try {
            const raw = await askJson(todayPrompt({
              hours: Math.abs(state.hours), afterWork: state.hours < 0, budget: state.budget || null, interest: state.interest, hidden: state.hidden, surprise: state.surprise,
              date: state.date, startTime: state.start,
              origin: `${o.label}${o.pref ? `, ${pref(o.pref).romaji}` : ''} (${o.lat.toFixed(3)}, ${o.lng.toFixed(3)})`,
              weather: state.weather ? forecastLine(state.weather) : '', season,
              liked: db.places.filter((p) => p.rating >= 4).map((p) => p.name),
              visited: db.places.filter((p) => idx.visited(p.id)).map((p) => p.name),
              wishlist: db.places.filter((p) => !idx.visited(p.id)).map((p) => ({ name: p.name, where: joinText([p.pref ? pref(p.pref).romaji : '', p.city]) })),
            }));
            const r = todayResult(raw);
            if (!r.stops.length) state.error = 'AI không lập được lịch trình. Thử nới ngân sách hoặc thời gian.';
            else state.result = r;
          } catch (err) {
            state.error = err?.message || 'Không gọi được AI.';
          }
        });
        rerender();
        requestAnimationFrame(() => document.querySelector('[data-plan], .form-error')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      'save-plan': async (el) => {
        const r = state.result;
        if (!r) return;
        await busy(el, async () => {
          const timeline = [];
          for (const s of r.stops) {
            const place = s.type === 'move' ? null : await wishFromIdea(s);
            timeline.push({ id: store.uid(), date: state.date, type: s.type, title: s.name, placeId: place?.id || null, start: s.start, end: s.end, note: s.what, cost: s.cost, status: 'plan', alt: '' });
          }
          const trip = await store.save('trips', { name: r.title || `Đi chơi ${fmtDateLong(state.date)}`, startDate: state.date, endDate: state.date, budget: state.budget || null, notes: joinText([r.summary, r.rainPlan ? `Nếu mưa: ${r.rainPlan}` : ''], '\n'), timeline });
          state.result = null;
          toast('Đã lưu thành chuyến đi. Các điểm mới nằm trong danh sách muốn đi.');
          location.hash = `#/trips/${trip.id}?tab=plan`;
        });
      },
    },
  };
}

// ---------- Dịch biển giới thiệu ----------

function openSignResult(r, dataUrl) {
  const text = joinText([r.title, r.translation, r.summary ? `Tóm tắt: ${r.summary}` : ''], '\n\n');
  return openSheet({
    title: r.title || 'Bản dịch biển giới thiệu',
    tall: true,
    body: html`<div class="stack">
      <figure class="photo-full"><img src="${dataUrl}" alt="Ảnh biển giới thiệu bạn vừa chọn"></figure>
      ${r.summary ? html`<p class="notice">${r.summary}</p>` : ''}
      <div class="ai-box">${r.translation}</div>
      ${r.terms.length ? html`<dl class="kv plate">${r.terms.map((t) => html`<dt>${t.ja}${t.reading ? html`<br><small>${t.reading}</small>` : ''}</dt><dd>${t.meaning}</dd>`)}</dl>` : ''}
      <div class="btn-row"><button type="button" class="btn grow" data-act="copy">${icon('share', 18)}<span>Chép bản dịch</span></button></div>
      <p class="ai-note">Bản dịch do AI đọc từ ảnh, có thể sai tên riêng và năm tháng. Ảnh không được lưu lại trong app.</p>
    </div>`,
    actions: { copy: async () => toast((await copyText(text)) ? 'Đã chép bản dịch.' : 'Không chép được.') },
  });
}

// ---------- Trích địa điểm ----------

function openExtractResult(places, note = '') {
  return openSheet({
    title: `Tìm thấy ${places.length} địa điểm`,
    tall: true,
    body: html`<div class="stack">
      ${note ? html`<p class="lede small">${note}</p>` : ''}
      <ul class="list">${places.map((p, i) => {
        const have = store.findPlaceByName(p.name);
        return html`<li class="row">
          ${catBadge(p.category, { visited: false })}
          <span class="row-main"><span class="row-title">${p.name}${p.reading ? html`<span class="reading">${p.reading}</span>` : ''}</span>
          <span class="row-meta">${joinText([p.pref ? prefShortJa(p.pref) : '', p.city, hasPos(p) ? 'có toạ độ' : ''], ' / ')}</span>
          ${p.note ? html`<span class="small">${p.note}</span>` : ''}</span>
          <span class="row-end"><button type="button" class="btn btn-sm" data-act="wish" data-i="${i}"${attr('disabled', !!have)}>${have ? 'Đã có' : 'Muốn đi'}</button></span>
        </li>`;
      })}</ul>
      <div class="btn-row end"><button type="button" class="btn" data-act="all">Thêm tất cả vào muốn đi</button></div>
    </div>`,
    actions: {
      wish: async (el) => {
        await wishFromIdea(places[Number(el.dataset.i)], 'từ bài viết');
        el.disabled = true;
        el.textContent = 'Đã thêm';
      },
      all: async (el) => {
        let n = 0;
        for (const p of places) {
          if (!store.findPlaceByName(p.name)) {
            await wishFromIdea(p, 'từ bài viết');
            n++;
          }
        }
        el.disabled = true;
        toast(n ? `Đã thêm ${n} nơi vào danh sách muốn đi.` : 'Các nơi này đã có trong sổ.');
        for (const b of el.closest('.sheet').querySelectorAll('[data-act=wish]')) {
          b.disabled = true;
          b.textContent = 'Đã có';
        }
      },
    },
  });
}

export function toolsView() {
  const body = html`<div class="stack-lg">
    <section class="plate pad stack">
      <div class="section-head"><h2>Dịch biển giới thiệu</h2></div>
      <p class="lede small">Chụp tấm biển tiếng Nhật ở chùa, đền, lâu đài hay di tích. AI dịch sang tiếng Việt và giải thích các tên riêng.</p>
      <label class="btn btn-primary">${icon('camera', 18)}<span>Chụp hoặc chọn ảnh biển</span><input type="file" accept="image/*" class="sr" data-change="sign"></label>
    </section>

    <section class="plate pad stack">
      <div class="section-head"><h2>Trích địa điểm từ bài viết hoặc đường dẫn</h2></div>
      <p class="lede small">Dán nội dung một bài blog, chú thích Instagram, TikTok, hoặc một đường dẫn Google Maps. App tìm các địa điểm được nhắc tới để bạn đưa vào danh sách muốn đi.</p>
      <form class="stack" data-submit="extract" novalidate>
        <textarea name="text" rows="6" placeholder="Dán văn bản hoặc đường dẫn vào đây" aria-label="Văn bản hoặc đường dẫn"></textarea>
        <button type="submit" class="btn btn-primary">${icon('search', 18)}<span>Tìm địa điểm</span></button>
      </form>
      <p class="lede small">App không tự mở được trang Instagram hay TikTok, nên hãy dán phần chữ của bài. Đường dẫn Google Maps đầy đủ được đọc ngay trên máy, không cần AI; đường dẫn rút gọn (maps.app.goo.gl) thì cần mở ra rồi chép đường dẫn đầy đủ.</p>
    </section>

    <section class="plate pad stack">
      <div class="section-head"><h2>Tìm nơi giống những nơi bạn thích</h2></div>
      <p class="lede small">AI dựa vào những nơi bạn chấm từ 4 sao để gợi ý nơi có không khí tương tự.</p>
      <div class="btn-row"><button type="button" class="btn" data-act="similar">${icon('spark', 18)}<span>Gợi ý nơi tương tự</span></button></div>
    </section>
    <p class="lede small">${AI_PRIVACY}</p>
  </div>`;

  return {
    title: 'Công cụ AI',
    tab: 'more',
    back: '#/more',
    body,
    actions: {
      sign: async (input) => {
        const file = input.files?.[0];
        input.value = '';
        if (!file || !needAi()) return;
        const label = input.closest('label');
        label.classList.add('is-busy');
        try {
          const img = await importImage(file);
          const dataUrl = await toDataUrl(img.blob, 1600, 0.82);
          const r = signResult(await askJson(signPrompt(dataUrl)));
          if (!r.readable) toast('AI không đọc được chữ Nhật nào trong ảnh. Thử chụp gần và thẳng hơn.');
          else openSignResult(r, dataUrl);
        } finally {
          label.classList.remove('is-busy');
        }
      },
      extract: async (form) => {
        const text = form.elements.text.value.trim();
        if (!text) {
          toast('Dán văn bản hoặc đường dẫn trước đã.');
          return;
        }
        const link = parseMapLink(text);
        if (link?.short) {
          toast('Đây là đường dẫn rút gọn. Mở nó trong Google Maps rồi chép đường dẫn đầy đủ trên thanh địa chỉ.', { ms: 7000 });
          return;
        }
        if (link && (link.name || hasPos(link)) && text.length < 600) {
          const p = await openPlaceForm(null, { name: link.name, lat: link.lat, lng: link.lng, status: 'wish' });
          if (p && !p.deleted) location.hash = `#/places/${p.id}`;
          return;
        }
        if (!needAi()) return;
        await busy(form.querySelector('button'), async () => {
          const places = extractResult(await askJson(extractPrompt(text)));
          if (!places.length) toast('Không thấy địa điểm nào được nêu tên trong đoạn này.');
          else openExtractResult(places, 'AI chỉ liệt kê những nơi có tên trong đoạn văn. Hãy kiểm tra lại tên trước khi thêm.');
        });
      },
      similar: async (el) => {
        const db = store.snapshot();
        const liked = db.places.filter((p) => p.rating >= 4).map((p) => p.name);
        if (liked.length < 2) {
          toast('Hãy chấm 4 hoặc 5 sao cho ít nhất hai địa điểm để AI hiểu gu của bạn.');
          return;
        }
        if (!needAi()) return;
        await busy(el, async () => {
          const idx = buildIndex(db);
          const ideas = suggestResult(await askJson(suggestPrompt({
            request: 'Gợi ý những nơi có không khí tương tự các nơi tôi chấm điểm cao. Ưu tiên nơi ít khách du lịch biết.',
            liked, visited: db.places.filter((p) => idx.visited(p.id)).map((p) => p.name), wishlist: db.places.filter((p) => !idx.visited(p.id)).map((p) => p.name),
          })));
          if (!ideas.length) toast('AI chưa đưa ra được gợi ý nào.');
          else openExtractResult(ideas.map((i) => ({ ...i, note: i.why })), 'AI gợi ý từ kiến thức chung, hãy tự kiểm tra trước khi đi.');
        });
      },
    },
  };
}
