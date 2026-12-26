// Ghi và đọc tệp ZIP tối giản, không phụ thuộc thư viện ngoài.
// - Ghi: lưu thẳng (stored) cho ảnh JPEG, nén deflate cho văn bản (qua CompressionStream).
// - Đọc: stored (0) và deflate (8). Không hỗ trợ ZIP64 hay mã hoá.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (typeof data === 'string') return enc.encode(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (data && typeof data.arrayBuffer === 'function') return new Uint8Array(await data.arrayBuffer());
  throw new TypeError('zip: kiểu dữ liệu không hỗ trợ');
}

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function dosDateTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/**
 * Tạo tệp ZIP.
 * @param {Array<{name: string, data: Uint8Array|string|Blob|ArrayBuffer, deflate?: boolean}>} entries
 * @returns {Promise<Blob>}
 */
export async function createZip(entries, now = new Date()) {
  if (entries.length > 65535) throw new Error('zip: quá nhiều tệp (tối đa 65.535)');
  const { time, date } = dosDateTime(now);
  const parts = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const raw = await toBytes(entry.data);
    const nameBytes = enc.encode(entry.name);
    const crc = crc32(raw);
    let body = raw;
    let method = 0;
    if (entry.deflate && raw.length > 64 && typeof CompressionStream === 'function') {
      const packed = await pipe(raw, new CompressionStream('deflate-raw'));
      if (packed.length < raw.length) {
        body = packed;
        method = 8;
      }
    }
    if (offset + body.length > 0xfffffff0) throw new Error('zip: tệp sao lưu vượt quá 4 GB');

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // tên tệp UTF-8
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    // Dữ liệu lưu thẳng từ một Blob: đưa chính Blob đó vào tệp kết quả để không phải giữ bytes trong bộ nhớ.
    const isBlob = typeof Blob !== 'undefined' && entry.data instanceof Blob;
    parts.push(new Uint8Array(local.buffer), nameBytes, method === 0 && isBlob ? entry.data : body);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, method, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, body.length, true);
    cen.setUint32(24, raw.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);

    offset += 30 + nameBytes.length + body.length;
  }

  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/**
 * Đọc tệp ZIP. Với Blob/File, chỉ đọc từng đoạn cần thiết (mục lục, rồi từng tệp khi được gọi)
 * nên không phải nạp cả tệp sao lưu vào bộ nhớ.
 * @param {Blob|ArrayBuffer|Uint8Array} input
 * @returns {Promise<Map<string, {size: number, bytes: () => Promise<Uint8Array>, text: () => Promise<string>}>>}
 */
export async function readZip(input) {
  const isBlob = typeof Blob !== 'undefined' && input instanceof Blob;
  const whole = isBlob ? null : await toBytes(input);
  const total = isBlob ? input.size : whole.length;
  const read = async (from, to) => {
    const a = Math.max(0, from);
    const b = Math.min(total, to);
    if (b <= a) return new Uint8Array(0);
    return isBlob ? new Uint8Array(await input.slice(a, b).arrayBuffer()) : whole.subarray(a, b);
  };
  const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Tìm bản ghi "end of central directory" ở cuối tệp (có thể kèm chú thích tới 64 KB).
  const tailStart = Math.max(0, total - 22 - 65535);
  const tail = await read(tailStart, total);
  const tv = viewOf(tail);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Đây không phải tệp ZIP hợp lệ');
  const count = tv.getUint16(eocd + 10, true);
  const cdSize = tv.getUint32(eocd + 12, true);
  const cdStart = tv.getUint32(eocd + 16, true);
  if (cdStart + cdSize > total) throw new Error('Tệp ZIP bị hỏng');
  const cd = await read(cdStart, cdStart + cdSize);
  const view = viewOf(cd);
  let pos = 0;
  const files = new Map();

  for (let i = 0; i < count; i++) {
    if (pos + 46 > cd.length || view.getUint32(pos, true) !== 0x02014b50) throw new Error('Tệp ZIP bị hỏng');
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compSize = view.getUint32(pos + 20, true);
    const size = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localPos = view.getUint32(pos + 42, true);
    const name = dec.decode(cd.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue; // thư mục
    if (flags & 1) throw new Error('Tệp ZIP có mật khẩu không được hỗ trợ');

    const bytes = async () => {
      const head = await read(localPos, localPos + 30);
      if (head.length < 30 || viewOf(head).getUint32(0, true) !== 0x04034b50) throw new Error('Tệp ZIP bị hỏng');
      const hv = viewOf(head);
      const dataStart = localPos + 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
      if (dataStart + compSize > total) throw new Error('Tệp ZIP bị cắt cụt');
      const packed = await read(dataStart, dataStart + compSize);
      let out;
      if (method === 0) out = packed;
      else if (method === 8) {
        if (typeof DecompressionStream !== 'function') throw new Error('Trình duyệt này không giải nén được tệp ZIP');
        out = await pipe(packed, new DecompressionStream('deflate-raw'));
      } else throw new Error(`Kiểu nén ZIP ${method} không được hỗ trợ`);
      if (out.length !== size || crc32(out) !== crc) throw new Error(`Tệp "${name}" trong ZIP bị lỗi (sai CRC)`);
      return out;
    };
    files.set(name, { size, bytes, text: async () => dec.decode(await bytes()) });
  }
  return files;
}
