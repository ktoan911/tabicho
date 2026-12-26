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
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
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
      sunrise: String(at('sunrise', i) || '').slice(11, 16),
      sunset: String(at('sunset', i) || '').slice(11, 16),
      wet: WET.has(code) || (pop != null && pop >= 60),
    };
  });
}

export async function fetchForecast(lat, lng, { days = 7, fetchImpl = globalThis.fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(forecastUrl(lat, lng, days));
  } catch {
    throw new Error('Không tải được dự báo thời tiết. Kiểm tra kết nối mạng rồi thử lại.');
  }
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
  return `${f.label}${temp}${pop}`;
}
