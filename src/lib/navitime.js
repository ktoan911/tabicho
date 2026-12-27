// Tìm đường và giá vé thật bằng NAVITIME Route(totalnavi) qua api/navitime.js, có trừ đoạn vé tháng (定期券).
// Tài liệu: https://api-sdk.navitime.co.jp/api/specs/api_guide/route_transit.html

import { apiFetch, gateError } from './api.js';

export class NavitimeError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'NavitimeError';
    this.code = code;
  }
}

const point = (p) => p.nodeId || `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

async function request(params, { signal, fetchImpl = apiFetch, timeoutMs = 40000 } = {}) {
  const stop = AbortSignal.timeout(timeoutMs);
  let res;
  let json = null;
  try {
    res = await fetchImpl(`api/navitime?${new URLSearchParams(params)}`, {
      signal: signal ? AbortSignal.any([signal, stop]) : stop,
    });
    json = await res.json().catch(() => null);
  } catch {
    throw signal?.aborted ? new NavitimeError('Đã huỷ yêu cầu.', 'aborted') : new NavitimeError('Không kết nối được tới NAVITIME. Kiểm tra mạng rồi thử lại.', 'network');
  }
  if (res.ok && Array.isArray(json?.items)) return json.items;
  const gate = gateError(res.status);
  if (gate) throw new NavitimeError(gate.message, gate.code);
  const detail = String(json?.message || json?.status_message || '').slice(0, 160);
  if (res.status === 401 || res.status === 403) throw new NavitimeError(`Key RapidAPI chưa dùng được NAVITIME. Hãy đăng ký (Subscribe) gói của NAVITIME Route(totalnavi) rồi thử lại.${detail ? ` (${detail})` : ''}`, 'auth');
  if (res.status === 429) throw new NavitimeError('Đã hết lượt NAVITIME của tháng này, hoặc vừa gọi quá nhanh.', 'rate');
  if (res.status === 400) throw new NavitimeError(`NAVITIME không hiểu yêu cầu.${detail ? ` (${detail})` : ''}`, 'request');
  throw new NavitimeError(`NAVITIME đang lỗi (HTTP ${res.status}).`, 'server');
}

const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const first = (...vals) => vals.map(num).find((v) => v != null) ?? null;
/** Giá thường: ưu tiên giá thẻ IC. */
const normalFare = (f) => first(f?.unit_48, f?.unit_0);
/** Giá khi có vé tháng: IC ngoài đoạn vé, vé giấy ngoài đoạn vé, rồi tới trong đoạn vé (0 yên). */
const passFare = (f) => first(f?.unit_114, f?.unit_112, f?.unit_113);
const counted = (t, unit) => t?.fare_break?.[unit] !== false; // false: tiền được tính dồn sang chặng sau

function extraOf(t) {
  return (Array.isArray(t?.fare_detail) ? t.fare_detail : []).filter((d) => d?.default_extra_fare === true).reduce((n, d) => n + (num(d.fare) || 0), 0);
}

/** Chuỗi [điểm, chặng, điểm, …] của NAVITIME → các chặng tàu, xe (bỏ đi bộ). */
function rides(list) {
  const out = [];
  for (const [i, s] of (list || []).entries()) {
    if (s?.type !== 'move' || !s.transport) continue;
    const from = list.slice(0, i).reverse().find((x) => x?.type === 'point');
    const to = list.slice(i + 1).find((x) => x?.type === 'point');
    out.push({ move: s, transport: s.transport, from, to });
  }
  return out;
}

const lineName = (m) => String(m.transport.self_name || m.move.line_name || m.transport.name || '').trim();

/** Một lộ trình của NAVITIME → {legs, total, pay, minutes, covered} như lib/fares.js. */
export function parseItem(item) {
  const sum = item?.summary?.move || {};
  const withPass = Array.isArray(item?.fares) && item.fares.length > 0;
  const moves = rides(withPass ? item.fares : item?.sections);
  const plain = rides(item?.sections);
  const extra = plain.reduce((n, m) => n + extraOf(m.transport), 0);
  const base = normalFare(sum.fare);
  const legs = moves.map((m) => {
    const f = m.transport.fare || {};
    // Cờ use_commuter_pass bật cho cả chuyến tàu đi quá ga cuối của vé, nên phần có giá "ngoài vé" (114, 112) vẫn phải trả tiền.
    const outsidePass = num(f.unit_114) != null || num(f.unit_112) != null;
    const covered = withPass && !outsidePass && (m.move.use_commuter_pass === true || num(f.unit_113) != null);
    const unit = ['unit_114', 'unit_112', 'unit_113', 'unit_48', 'unit_0'].find((u) => num(f[u]) != null);
    const joined = !covered && !!unit && !counted(m.transport, unit);
    const fare = covered ? 0 : unit && !joined ? num(f[unit]) : null;
    return { line: lineName(m), from: m.from?.name || '', to: m.to?.name || '', fare, extra: extraOf(m.transport), minutes: num(m.move.time), covered, joined };
  });
  let pay = base;
  const covered = legs.some((l) => l.covered);
  if (covered) {
    const outside = legs.filter((l) => !l.covered);
    const rest = first(passFare(sum.fare), outside.reduce((n, l) => n + (l.fare || 0), 0));
    pay = base == null ? rest : Math.min(base, rest); // cổng soát vé tự tính cách rẻ hơn
  }
  return {
    title: '', legs, covered: covered && (base == null || pay < base), minutes: num(sum.time), note: extra ? `Đã gồm phụ phí tàu nhanh ${extra.toLocaleString('vi-VN')} yên.` : '',
    total: base == null ? null : base + extra, pay: pay == null ? null : pay + extra, withPass,
  };
}

const startTime = (date, time) => `${date}T${/^\d{2}:\d{2}$/.test(time || '') ? time : '09:00'}:00`;

/**
 * Các cách đi, rẻ nhất trước. `pass` là các đoạn [{link, start, goal, direction}] lấy từ passOptions.
 * @returns {Promise<{routes: object[], passApplied: boolean}>}
 */
export async function findRoutes({ from, to, date, time, pass = [] }, opts) {
  const params = { start: point(from), goal: point(to), start_time: startTime(date, time), limit: '8', order: pass.length ? 'commuter_pass_price' : 'fare' };
  if (pass.length) params.commuter_pass = JSON.stringify(pass);
  const items = await request(params, opts);
  const routes = items.map(parseItem).filter((r) => r.legs.length);
  routes.sort((a, b) => (a.pay ?? 1e9) - (b.pay ?? 1e9) || (a.minutes ?? 1e9) - (b.minutes ?? 1e9));
  const seen = new Set();
  const unique = routes.filter((r) => {
    const id = JSON.stringify([r.pay, r.legs.map((l) => [l.line, l.from, l.to])]);
    return !seen.has(id) && seen.add(id);
  });
  return { routes: unique.slice(0, 5), passApplied: routes.some((r) => r.withPass) };
}

/** Các tuyến có thể là vé tháng giữa hai ga, để người dùng chọn đúng tuyến ghi trên vé. */
export async function passOptions({ from, to, date }, opts) {
  const items = await request({ start: point(from), goal: point(to), start_time: startTime(date, '10:00'), limit: '8', order: 'transit', options: 'railway_calling_at' }, opts);
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const list = rides(item.sections);
    const links = list.flatMap((m) => {
      const own = Array.isArray(m.transport.links) ? m.transport.links : [];
      return own.map((l) => ({
        link: String(l.id || ''), start: String(l.from?.id || l.from?.node_id || m.from?.node_id || ''), goal: String(l.to?.id || l.to?.node_id || m.to?.node_id || ''),
        ...(l.direction === 'up' || l.direction === 'down' ? { direction: l.direction } : {}),
      }));
    });
    const bus = list.some((m) => /bus/.test(m.move.move || ''));
    const id = JSON.stringify(links);
    if (!links.length || links.length > 10 || bus || links.some((l) => !l.link || !l.start || !l.goal) || seen.has(id)) continue;
    seen.add(id);
    const stops = list.flatMap((m) => [m.from, ...(Array.isArray(m.transport.calling_at) ? m.transport.calling_at : []), m.to])
      .filter((s) => s?.name).map((s) => ({ name: s.name, lat: num(s.coord?.lat), lng: num(s.coord?.lon) }));
    const byName = new Map();
    for (const s of stops) if (!byName.get(s.name)?.lat) byName.set(s.name, s);
    out.push({ links, lines: [...new Set(list.map(lineName).filter(Boolean))], changes: list.slice(1).map((m) => m.from?.name).filter(Boolean), stations: [...byName.values()], minutes: num(item.summary?.move?.time) });
  }
  return out;
}
