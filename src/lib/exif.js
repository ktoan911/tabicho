// Đọc EXIF tối giản từ ảnh JPEG: ngày chụp, toạ độ GPS, hướng xoay.
// Chỉ đọc đúng những thẻ cần dùng và kiểm tra biên ở mọi bước — ảnh hỏng thì trả về {}.

const TAG_ORIENTATION = 0x0112;
const TAG_DATETIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATETIME_ORIGINAL = 0x9003;
const TAG_DATETIME_DIGITIZED = 0x9004;

/**
 * @param {ArrayBuffer|Uint8Array} input nội dung tệp ảnh (chỉ cần ~128 KB đầu)
 * @returns {{date?: string, time?: string, lat?: number, lng?: number, orientation?: number}}
 */
export function readExif(input) {
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return {};
    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break; // bắt đầu dữ liệu ảnh / hết tệp
      const size = view.getUint16(offset + 2);
      if (size < 2) break;
      if (marker === 0xe1 && offset + 10 <= view.byteLength && view.getUint32(offset + 4) === 0x45786966 /* "Exif" */) {
        const start = offset + 10;
        const end = Math.min(view.byteLength, offset + 2 + size);
        return parseTiff(view, start, end);
      }
      offset += 2 + size;
    }
    return {};
  } catch {
    return {};
  }
}

function parseTiff(view, start, end) {
  if (start + 8 > end) return {};
  const bo = view.getUint16(start);
  if (bo !== 0x4949 && bo !== 0x4d4d) return {};
  const le = bo === 0x4949;
  if (view.getUint16(start + 2, le) !== 42) return {};

  const readIfd = (rel) => {
    const tags = new Map();
    const pos = start + rel;
    if (rel <= 0 || pos + 2 > end) return tags;
    const count = view.getUint16(pos, le);
    for (let i = 0; i < count; i++) {
      const e = pos + 2 + i * 12;
      if (e + 12 > end) break;
      tags.set(view.getUint16(e, le), {
        type: view.getUint16(e + 2, le),
        count: view.getUint32(e + 4, le),
        valuePos: e + 8,
      });
    }
    return tags;
  };

  const dataPos = (entry, bytesPer) => {
    const total = entry.count * bytesPer;
    if (total <= 4) return entry.valuePos;
    const p = start + view.getUint32(entry.valuePos, le);
    return p + total <= end ? p : -1;
  };

  const ascii = (entry) => {
    if (!entry || entry.type !== 2) return '';
    const p = dataPos(entry, 1);
    if (p < 0) return '';
    let s = '';
    for (let i = 0; i < entry.count; i++) {
      const c = view.getUint8(p + i);
      if (c === 0) break;
      s += String.fromCharCode(c);
    }
    return s.trim();
  };

  const short = (entry) => {
    if (!entry) return undefined;
    if (entry.type === 3) return view.getUint16(entry.valuePos, le);
    if (entry.type === 4) return view.getUint32(entry.valuePos, le);
    return undefined;
  };

  const rationals = (entry) => {
    if (!entry || (entry.type !== 5 && entry.type !== 10)) return null;
    const p = dataPos(entry, 8);
    if (p < 0) return null;
    const out = [];
    for (let i = 0; i < entry.count; i++) {
      const num = entry.type === 5 ? view.getUint32(p + i * 8, le) : view.getInt32(p + i * 8, le);
      const den = entry.type === 5 ? view.getUint32(p + i * 8 + 4, le) : view.getInt32(p + i * 8 + 4, le);
      out.push(den ? num / den : 0);
    }
    return out;
  };

  const ifd0 = readIfd(view.getUint32(start + 4, le));
  const out = {};

  const orientation = short(ifd0.get(TAG_ORIENTATION));
  if (orientation >= 1 && orientation <= 8) out.orientation = orientation;

  let stamp = '';
  const exifPtr = ifd0.get(TAG_EXIF_IFD);
  if (exifPtr) {
    const exif = readIfd(view.getUint32(exifPtr.valuePos, le));
    stamp = ascii(exif.get(TAG_DATETIME_ORIGINAL)) || ascii(exif.get(TAG_DATETIME_DIGITIZED));
  }
  if (!stamp) stamp = ascii(ifd0.get(TAG_DATETIME));
  const m = /^(\d{4})[:\-/](\d{2})[:\-/](\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(stamp);
  if (m && m[1] !== '0000') {
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      out.date = `${m[1]}-${m[2]}-${m[3]}`;
      if (m[4]) out.time = `${m[4]}:${m[5]}`;
    }
  }

  const gpsPtr = ifd0.get(TAG_GPS_IFD);
  if (gpsPtr) {
    const gps = readIfd(view.getUint32(gpsPtr.valuePos, le));
    const lat = dms(rationals(gps.get(2)), ascii(gps.get(1)));
    const lng = dms(rationals(gps.get(4)), ascii(gps.get(3)));
    if (lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
      out.lat = Math.round(lat * 1e6) / 1e6;
      out.lng = Math.round(lng * 1e6) / 1e6;
    }
  }
  return out;
}

function dms(parts, ref) {
  if (!parts || parts.length < 3) return null;
  const v = parts[0] + parts[1] / 60 + parts[2] / 3600;
  if (!Number.isFinite(v)) return null;
  return ref === 'S' || ref === 'W' ? -v : v;
}
