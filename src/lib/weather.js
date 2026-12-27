// Dự báo thời tiết từ Open-Meteo (miễn phí cho mục đích phi thương mại, không cần API key).
// Chỉ gọi khi người dùng bấm xem thời tiết.

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

/** Mã thời tiết WMO → nhãn tiếng Việt và một chữ kanji cho huy hiệu. */
const CODES = [
  [[0], 'Trời quang', '晴'],
  [[1], 'Ít mây', '晴'],
  [[2], 'Có mây', '曇'],
  [[3], 'Nhiều mây', '曇'],
  [[45, 48], 'Sương mù', '霧'],
  [[51, 53, 55, 56, 57], 'Mưa phùn', '雨'],
  [[61, 63, 80, 81], 'Mưa', '雨'],
  [[65, 82], 'Mưa to', '雨'],
  [[66, 67], 'Mưa băng', '雨'],
  [[71, 73, 75, 77, 85, 86], 'Tuyết', '雪'],
  [[95, 96, 99], 'Dông', '雷'],
];

export function describeCode(code) {
  const hit = CODES.find(([list]) => list.includes(Number(code)));
  return hit ? { label: hit[1], glyph: hit[2] } : { label: 'Chưa rõ', glyph: '？' };
}

const WET = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]);

export function forecastUrl(lat, lng, days = 7) {
  const q = new URLSearchParams({
    latitude: Number(lat).toFixed(3),
    longitude: Number(lng).toFixed(3),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,sunrise,sunset',
    timezone: 'Asia/Tokyo',
    forecast_days: String(Math.max(1, Math.min(16, days))),
  });
  return `${ENDPOINT}?${q}`;
}

/**
 * @returns {Array<{date: string, code: number, label: string, glyph: string, tmax: number|null, tmin: number|null, pop: number|null, sunrise: string, sunset: string, wet: boolean}>}
 */
export function parseForecast(json) {
  const d = json?.daily;
  if (!d || !Array.isArray(d.time)) return [];
  const at = (key, i) => (Array.isArray(d[key]) && d[key][i] != null ? d[key][i] : null);
  const numOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return d.time.filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t))).map((date, i) => {
    const code = Number(at('weather_code', i));
    const pop = numOrNull(at('precipitation_probability_max', i));
    return {
      date,
      code,
      ...describeCode(code),
      tmax: numOrNull(at('temperature_2m_max', i)),
      tmin: numOrNull(at('temperature_2m_min', i)),
      pop,
      rain: numOrNull(at('precipitation_sum', i)),
      snow: numOrNull(at('snowfall_sum', i)) || 0,
      sunrise: String(at('sunrise', i) || '').slice(11, 16),
      sunset: String(at('sunset', i) || '').slice(11, 16),
      wet: WET.has(code) || (pop != null && pop >= 60),
    };
  });
}

const BUSY = 'Mạng này đã hết lượt hỏi thời tiết miễn phí. Thử lại sau, hoặc đổi sang mạng khác.';

export async function fetchForecast(lat, lng, { days = 7, fetchImpl = globalThis.fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(forecastUrl(lat, lng, days));
  } catch {
    throw new Error('Không tải được dự báo thời tiết. Kiểm tra kết nối mạng rồi thử lại.');
  }
  if (res.status === 429) throw new Error(BUSY);
  if (!res.ok) throw new Error(`Dịch vụ thời tiết trả về lỗi ${res.status}. Thử lại sau ít phút.`);
  const list = parseForecast(await res.json());
  if (!list.length) throw new Error('Dịch vụ thời tiết không trả về dữ liệu cho vị trí này.');
  return list;
}

/** Một dòng tóm tắt để đưa vào lời nhắc cho AI. */
export function forecastLine(f) {
  if (!f) return '';
  const temp = f.tmax != null && f.tmin != null ? `, ${Math.round(f.tmin)}–${Math.round(f.tmax)}°C` : '';
  const pop = f.pop != null ? `, khả năng mưa ${Math.round(f.pop)}%` : '';
  const snow = f.snow > 0 ? `, tuyết ${fmtCm(f.snow)}` : '';
  return `${f.label}${temp}${pop}${snow}`;
}

export const fmtCm = (cm) => `${cm < 10 ? String(Math.round(cm * 10) / 10).replace('.', ',') : Math.round(cm)} cm`;

// ---------- Ngoài tầm dự báo: thời tiết cùng dịp những năm trước ----------

export const FORECAST_DAYS = 16;
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const shiftYear = (date, y) => `${y}${date.slice(4) === '-02-29' ? '-02-28' : date.slice(4)}`;

export function archiveUrl(lat, lng, from, to) {
  const q = new URLSearchParams({
    latitude: Number(lat).toFixed(3), longitude: Number(lng).toFixed(3), start_date: from, end_date: to,
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum', timezone: 'Asia/Tokyo',
  });
  return `${ARCHIVE}?${q}`;
}

/** Gộp số liệu nhiều năm: nhiệt độ trung bình, tỉ lệ ngày mưa và ngày có tuyết. */
export function summarizeClimate(list) {
  const days = list.flatMap((json) => {
    const d = json?.daily;
    return Array.isArray(d?.time) ? d.time.map((_, i) => ({ max: d.temperature_2m_max?.[i], min: d.temperature_2m_min?.[i], rain: d.precipitation_sum?.[i], snow: d.snowfall_sum?.[i] })) : [];
  }).filter((x) => Number.isFinite(x.max) && Number.isFinite(x.min));
  if (!days.length) return null;
  const avg = (k) => Math.round(days.reduce((n, x) => n + x[k], 0) / days.length);
  const pct = (f) => Math.round((days.filter(f).length / days.length) * 100);
  return { days: days.length, tmax: avg('max'), tmin: avg('min'), rainPct: pct((x) => x.rain >= 1), snowPct: pct((x) => x.snow >= 0.5), snowMax: Math.max(0, ...days.map((x) => x.snow || 0)) };
}

/** Thời tiết cùng dịp trong ba năm gần nhất. */
export async function fetchClimate(lat, lng, from, to, { thisYear = Number(from.slice(0, 4)), years = 3, fetchImpl = globalThis.fetch } = {}) {
  const span = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  let busy = false;
  const jobs = Array.from({ length: years }, (_, i) => thisYear - 1 - span - i).map(async (y) => {
    const res = await fetchImpl(archiveUrl(lat, lng, shiftYear(from, y), shiftYear(to, y + span)));
    if (res.status === 429) busy = true;
    return res.ok ? res.json() : null;
  });
  const got = (await Promise.allSettled(jobs)).filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value);
  const out = summarizeClimate(got);
  if (!out) throw new Error(busy ? BUSY : 'Không tải được thời tiết các năm trước. Kiểm tra mạng rồi thử lại.');
  return { ...out, years: got.length };
}

export function climateLine(c) {
  if (!c) return '';
  const snow = c.snowPct ? `, ${c.snowPct}% số ngày có tuyết (nhiều nhất ${fmtCm(c.snowMax)}/ngày)` : ', không có tuyết';
  return `${c.years} năm trước cùng dịp: ${c.tmin} đến ${c.tmax}°C, ${c.rainPct}% số ngày có mưa hoặc tuyết${snow}`;
}
