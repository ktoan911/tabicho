// Dịch vụ dùng chung cho các màn hình và trợ lý: tìm web, vé tháng, giá vé, thời tiết, tìm toạ độ.

import { html } from '../dom.js';
import { searchConfig, searchReady, searchWeb } from '../lib/search.js';
import { fareQuestion, fareQueries, farePrompt, fareResult, tripFare, bestExits, passStationsPrompt, passStationsResult } from '../lib/fares.js';
import { stationKey } from '../lib/rail.js';
import { findRoutes, passOptions } from '../lib/navitime.js';
import { fetchForecast, fetchClimate, forecastLine, climateLine, FORECAST_DAYS } from '../lib/weather.js';
import { searchPlaces } from '../lib/geocode.js';
import { hasPos, sortByDistance } from '../lib/geo.js';
import { today, addDays, diffDays, fmtDate, isYmd } from '../lib/dates.js';
import { buildIndex, periodReview } from '../lib/stats.js';
import { duplicatePairs } from '../lib/duplicates.js';
import { PREF_POS } from '../data/pref-geo.js';
import { pref } from '../data/prefectures.js';
import * as store from '../store.js';
import { currentPosition } from './core.js';
import { aiOn, askJson } from './ai-ui.js';

// ---------- Tìm web ----------

const searchCfg = () => searchConfig(store.getMeta('ai', {}));
export const searchOn = () => searchReady(searchCfg());
export const webSearch = (question, opts) => searchWeb(searchCfg(), question, opts);

/** Nguồn của một lần tìm. Khối gợi ý tìm kiếm do Google soạn, đặt trong khung cách ly. */
export function sourcesBlock(found) {
  if (!found) return '';
  return html`<div class="sources stack">
    ${found.sources.length ? html`<details class="group"><summary>Nguồn tìm được trên web (${found.sources.length})</summary>
      <ul class="bullets">${found.sources.map((s) => html`<li><a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.title}</a></li>`)}</ul></details>` : ''}
    ${found.suggestions ? html`<iframe class="g-suggest" title="Gợi ý tìm kiếm của Google" sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc="${found.suggestions}"></iframe>` : ''}
  </div>`;
}

export const NO_SEARCH = html`<p class="notice">Chưa có key tìm web nên app chưa tra được thông tin mới. <a href="#/settings"><strong>Nhập trong Cài đặt</strong></a></p>`;

// ---------- Tìm toạ độ ----------

const nameKey = (s) => String(s || '').normalize('NFKC').replace(/\s/g, '');

/** Toạ độ của một nơi theo tên; chỉ nhận kết quả trùng tên và không mơ hồ giữa các tỉnh. */
export async function geocodePlace(p) {
  const hits = (await searchPlaces([p.name, p.city].filter(Boolean).join(' '), { limit: 8 })).filter((h) => nameKey(h.name) === nameKey(p.name) && (!p.pref || h.pref === p.pref));
  return hits.length && new Set(hits.map((h) => h.pref)).size === 1 ? hits[0] : null;
}

/** Đặt vị trí cho các địa điểm chưa có. Trả về {located, missed}. */
export async function locatePlaces(ids) {
  const entries = [];
  let missed = 0;
  for (const id of ids) {
    const p = store.get('places', id);
    if (!p || hasPos(p)) continue;
    const hit = await geocodePlace(p).catch(() => null);
    if (hit) entries.push(['places', { ...store.get('places', id), lat: hit.lat, lng: hit.lng, pref: p.pref || hit.pref, city: p.city || hit.city }]);
    else missed++;
  }
  if (entries.length) await store.saveMany(entries);
  return { located: entries.length, missed };
}

async function locateStation(name) {
  const hits = await searchPlaces(`${String(name).replace(/駅$/, '').trim()}駅`, { limit: 5 });
  return hits.find((h) => /station|railway|stop|halt/.test(h.kind)) || null;
}

/** Tên ga hoặc tên nơi → điểm có toạ độ: tìm trong sổ trước, không có mới hỏi OpenStreetMap. */
async function resolvePoint(name) {
  const st = store.all('stations').find((s) => stationKey(s.name) === stationKey(name) && hasPos(s));
  if (st) return st;
  const place = store.findPlaceByName(name);
  if (hasPos(place)) return place;
  const hit = await locateStation(name).catch(() => null) || (await searchPlaces(name, { limit: 1 }).catch(() => []))[0];
  return hit ? { name, lat: hit.lat, lng: hit.lng } : null;
}

// ---------- Vé tháng ----------

/** {from, to, via, expires, stations: [tên ga]} hoặc null. */
export function getPass() {
  const t = store.getMeta('teiki', null);
  return t?.from && t?.to ? { ...t, stations: t.stations?.length ? t.stations : [t.from, t.to] } : null;
}

/** Các ga trên vé tháng đã có toạ độ, theo thứ tự trên vé. */
export function passStops() {
  const byKey = new Map(store.all('stations').map((s) => [stationKey(s.name), s]));
  return (getPass()?.stations || []).map((n) => byKey.get(stationKey(n))).filter(hasPos);
}

export const passMissing = () => {
  const have = new Set(passStops().map((s) => stationKey(s.name)));
  return (getPass()?.stations || []).filter((n) => !have.has(stationKey(n)));
};

export const askPassStations = async (p) => passStationsResult(await askJson(passStationsPrompt(p)));

/** Tìm vị trí cho các ga trên vé tháng còn thiếu. onStep(đã xong, tổng) */
export async function locatePass(onStep = () => {}) {
  const names = passMissing();
  const entries = [];
  let missed = 0;
  for (const [i, name] of names.entries()) {
    onStep(i, names.length);
    const hit = await locateStation(name).catch(() => null);
    if (!hit) {
      missed++;
      continue;
    }
    const old = store.all('stations').find((s) => stationKey(s.name) === stationKey(name));
    entries.push(['stations', { ...(old || { name }), lat: hit.lat, lng: hit.lng, teiki: true }]);
  }
  if (entries.length) await store.saveMany(entries);
  return { located: entries.length, missed };
}

// ---------- Giá vé ----------

export const navitimeKey = () => String(store.getMeta('ai', {})?.navitimeKey || '').trim();

/** Các tuyến có thể là vé tháng của người dùng, theo NAVITIME. */
export async function findPassOptions({ from, to }) {
  const [a, b] = await Promise.all([resolvePoint(from), resolvePoint(to)]);
  if (!a || !b) throw new Error('Không tìm thấy vị trí của ga đầu hoặc ga cuối. Thử gõ tên bằng tiếng Nhật.');
  return passOptions(navitimeKey(), { from: a, to: b, date: today() });
}

async function navitimeFare({ from, to, date, time }, a, b, pass, stops, signal) {
  const ask = { date: date || today(), time };
  const key = navitimeKey();
  const links = pass?.links || [];
  const main = await findRoutes(key, { ...ask, from: a, to: b, pass: links }, { signal });
  if (!pass || main.passApplied) return { ...main, note: '' };
  // NAVITIME chưa trừ vé tháng cho lần tra này: tự ghép "đi vé tháng tới ga X" với giá từ ga X tới nơi.
  const onPass = pass.stations.some((n) => stationKey(n) === stationKey(from));
  const exits = onPass ? bestExits(stops, b, 2).filter((x) => stationKey(x.station.name) !== stationKey(from)) : [];
  const more = await Promise.all(exits.map(async (x) => {
    const covered = { line: 'Vé tháng', from, to: x.station.name, fare: 0, minutes: null, covered: true };
    if (stationKey(x.station.name) === stationKey(to)) return [{ title: '', legs: [covered], total: main.routes[0]?.total ?? null, pay: 0, minutes: null, note: '', covered: true }];
    const r = await findRoutes(key, { ...ask, from: x.station, to: b }, { signal }).catch(() => null);
    return (r?.routes || []).slice(0, 2).map((y) => ({ ...y, legs: [covered, ...y.legs], total: main.routes[0]?.total ?? null, minutes: null, covered: true, note: 'Số phút chưa tính đoạn vé tháng, vì ghép từ hai lần tra.' }));
  }));
  const routes = [...more.flat(), ...main.routes].sort((x, y) => (x.pay ?? 1e9) - (y.pay ?? 1e9)).slice(0, 5);
  const note = links.length ? 'NAVITIME không trả phần vé tháng cho lần tra này, nên app ghép giá từ ga trên vé tới nơi đến.' : 'Bấm “Chọn đúng tuyến trên vé” ở phần vé tháng để NAVITIME tự trừ vé tháng chính xác.';
  return { routes, note };
}

/**
 * Tra giá vé. Có key NAVITIME thì lấy giá của NAVITIME; không thì tìm web rồi nhờ AI đọc giá; không nữa thì ước tính theo quãng đường.
 * @returns {Promise<{source: 'navitime'|'web'|'estimate', found: object|null, routes: object[], advice: string, estimate: object|null, exits: object[]}>}
 */
export async function lookupFare({ from, to, date = '', time = '' }, { signal } = {}) {
  const pass = getPass();
  const stops = passStops();
  const exact = !!navitimeKey();
  const live = searchOn() && aiOn();
  const [a, b] = !exact && live && !stops.length ? [null, null] : await Promise.all([live && !exact ? null : resolvePoint(from), resolvePoint(to)]);
  const out = { source: 'estimate', found: null, routes: [], advice: '', estimate: a && b ? tripFare(a, b, stops) : null, exits: b ? bestExits(stops, b).filter((x) => x.km <= 60) : [] };
  if (exact && a && b) {
    try {
      const r = await navitimeFare({ from, to, date, time }, a, b, pass, stops, signal);
      if (r.routes.length) return { ...out, source: 'navitime', routes: r.routes, advice: r.note };
    } catch (err) {
      if (err.code === 'aborted') throw err;
      out.warning = err.message;
    }
  }
  if (live) {
    out.source = 'web';
    out.found = await webSearch({ question: fareQuestion({ from, to, date, time, pass }), queries: fareQueries({ from, to, pass }) }, { signal });
    Object.assign(out, fareResult(await askJson({ ...farePrompt({ from, to, pass, research: out.found.text }), signal }), pass));
  } else if (!out.estimate) throw new Error(out.warning || 'Không tìm thấy vị trí của ga đi hoặc ga đến. Thử gõ tên bằng tiếng Nhật.');
  return out;
}

// ---------- Thời tiết ----------

const cache = new Map(); // "lat,lng" → {at, list}

export async function forecastFor(spot) {
  const key = `${spot.lat.toFixed(3)},${spot.lng.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60000) return hit.list;
  const list = await fetchForecast(spot.lat, spot.lng, { days: FORECAST_DAYS });
  cache.set(key, { at: Date.now(), list });
  return list;
}

/** Thời tiết một nơi trong khoảng ngày: dự báo cho 16 ngày tới, ngày xa hơn lấy số liệu các năm trước. */
export async function weatherFor(spot, from, to) {
  const lastDay = addDays(today(), FORECAST_DAYS - 1);
  const list = from <= lastDay && to >= today() ? (await forecastFor(spot)).filter((f) => f.date >= from && f.date <= to) : [];
  const farFrom = from > lastDay ? from : addDays(lastDay, 1);
  // Số liệu một hai ngày thì quá ít để nói gì, nên lấy rộng ra ba ngày mỗi bên.
  const climate = to > lastDay ? await fetchClimate(spot.lat, spot.lng, addDays(farFrom, -3), addDays(to, 3), { thisYear: Number(today().slice(0, 4)) }) : null;
  return { list, climate };
}

export function weatherLines(label, { list, climate }) {
  return [...list.map((f) => `${label} ${f.date}: ${forecastLine(f)}`), climate ? `${label}, ${climateLine(climate)}` : ''].filter(Boolean);
}

export const prefSpot = (code) => (PREF_POS.has(Number(code)) ? { ...PREF_POS.get(Number(code)), label: pref(code).romaji } : null);
export const placeSpot = (p) => (hasPos(p) ? { lat: p.lat, lng: p.lng, label: p.name } : prefSpot(p?.pref));

// ---------- Đi tiếp gần đó ----------

/** Nơi chưa đi hoặc muốn đi lại, gần `center` nhất trước. */
export function nearbyPlaces(center, km) {
  const idx = buildIndex(store.snapshot());
  return sortByDistance(store.all('places').filter((p) => p.wish || !idx.visited(p.id)), center).filter((x) => x.km <= km);
}

/** Nơi có toạ độ mà bạn ghé gần đây nhất. */
export function lastVisitedPlace() {
  const visits = store.all('visits').slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  for (const v of visits) {
    const p = store.get('places', v.placeId);
    if (hasPos(p)) return { place: p, date: v.date };
  }
  return null;
}

// ---------- Công cụ cho trợ lý AI ----------

const placeBy = (v, ctx) => {
  const r = ctx.refs.get(v);
  return (r?.store === 'places' && store.get('places', r.id)) || store.findPlaceByName(v);
};

const TOOLS = {
  async search({ q }, ctx) {
    if (!searchOn()) return { loi: 'Người dùng chưa nhập key tìm web (Tavily hoặc Gemini) trong Cài đặt nên chưa tìm web được.' };
    const r = await webSearch(String(q || '').slice(0, 1500), { signal: ctx.signal });
    ctx.found.push(r);
    return { ket_qua: r.text.slice(0, 9000), nguon: r.sources.map((s) => s.title) };
  },
  async fare(t, ctx) {
    const r = await lookupFare({ from: String(t.from || ''), to: String(t.to || ''), date: isYmd(t.date) ? t.date : '', time: t.time || '' }, { signal: ctx.signal });
    if (r.found) ctx.found.push(r.found);
    return { nguon_gia: { navitime: 'NAVITIME, giá thật', web: 'AI đọc từ kết quả tìm web, có thể sai', estimate: 'ước tính theo quãng đường' }[r.source], cach_di: r.routes, loi_khuyen: r.advice, uoc_tinh_yen: r.estimate ? { phai_tra: r.estimate.yen, khong_ve_thang: r.estimate.direct } : undefined, ga_nen_xuong_tren_ve_thang: r.exits.map((x) => ({ ga: x.station.name, cach_dich_km: Math.round(x.km * 10) / 10 })), ghi_chu: r.found ? 'giá tìm trên Google, cần kiểm tra lại' : 'chỉ là ước tính theo quãng đường' };
  },
  async weather(t, ctx) {
    const place = placeBy(t.place, ctx);
    const spot = place ? placeSpot(place) : prefSpot(t.pref);
    if (!spot) return { loi: 'Không rõ nơi cần xem thời tiết. Cần id địa điểm có vị trí hoặc mã tỉnh.' };
    const from = isYmd(t.from) && t.from >= today() ? t.from : today();
    const to = isYmd(t.to) && t.to >= from ? (diffDays(from, t.to) > 20 ? addDays(from, 20) : t.to) : from;
    return { thoi_tiet: weatherLines(spot.label, await weatherFor(spot, from, to)) };
  },
  async nearby(t, ctx) {
    const p = placeBy(t.place, ctx);
    const center = hasPos(p) ? p : await currentPosition();
    return { gan_do: nearbyPlaces(center, Math.min(200, Number(t.km) || 10)).slice(0, 40).map(({ item, km }) => ({ id: ctx.refs.of('places', item.id), ten: item.name, cach_km: Math.round(km * 10) / 10, loai: item.category })) };
  },
  async summary(t, ctx) {
    const period = /^\d{4}(-\d{2})?$/.test(t.period) ? t.period : today().slice(0, 7);
    const db = store.snapshot();
    const r = periodReview(db, period);
    const id = (p) => ctx.refs.of('places', p.id);
    return {
      thoi_gian: r.label, luot_ghe: r.visits, so_noi: r.places, goshuin: r.goshuin, chi_tieu_yen: r.spend, so_tinh: r.prefs.length,
      da_di: r.visitList.slice(0, 80).map((x) => `${fmtDate(x.visit.date)} ${x.place.name}`), noi_moi: r.newPlaces.map((p) => p.name),
      di_nhieu_lan: r.repeated.map((x) => ({ id: id(x.place), ten: x.place.name, lan: x.count })),
      nghi_nhap_trung: duplicatePairs(db.places, db.meta?.notDuplicates || []).slice(0, 20).map((x) => ({ a: id(x.a), ten_a: x.a.name, b: id(x.b), ten_b: x.b.name, vi: x.why })),
    };
  },
};

export const TOOL_STATUS = { search: 'Đang tìm trên web…', fare: 'Đang tra giá vé…', weather: 'Đang xem thời tiết…', nearby: 'Đang tìm nơi ở gần…', summary: 'Đang tổng kết…' };

/** Chạy một công cụ trợ lý yêu cầu. Lỗi được trả về dạng chữ để trợ lý tự giải thích. */
export async function runTool(spec, ctx) {
  const tool = Object.hasOwn(TOOLS, spec?.name) ? TOOLS[spec.name] : null;
  if (!tool) return { name: spec?.name, loi: 'không có công cụ này' };
  try {
    return { name: spec.name, ...(await tool(spec, ctx)) };
  } catch (err) {
    if (err?.code === 'aborted') throw err;
    return { name: spec.name, loi: err?.message || 'lỗi không rõ' };
  }
}
