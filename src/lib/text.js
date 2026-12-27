// Chuẩn hoá văn bản để tìm kiếm: gõ "kiyomizu", "きよみず" hay "清水" đều ra 清水寺,
// gõ "chua" ra "chùa".

const DIGRAPHS = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo', しゃ: 'sha', しゅ: 'shu', しょ: 'sho', ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo', ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo', みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo', ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo', じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo', ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo', ぢゃ: 'ja', ぢゅ: 'ju', ぢょ: 'jo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo', てぃ: 'ti', でぃ: 'di', うぃ: 'wi', うぇ: 'we', しぇ: 'she', じぇ: 'je', ちぇ: 'che',
};

const KANA = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko', が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to', だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho', ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', ゐ: 'i', ゑ: 'e', を: 'o', ん: 'n',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゔ: 'vu',
};

/** Katakana → hiragana (giữ nguyên các ký tự khác). */
export function toHiragana(str) {
  return String(str || '').replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/** Kana → romaji Hepburn (không dấu trường âm). Ký tự không phải kana được giữ nguyên. */
export function kanaToRomaji(input) {
  const s = toHiragana(input);
  let out = '';
  let geminate = false;
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    const ch = s[i];
    let r = null;
    if (DIGRAPHS[two]) {
      r = DIGRAPHS[two];
      i++;
    } else if (ch === 'っ') {
      geminate = true;
      continue;
    } else if (ch === 'ー') {
      const last = out[out.length - 1];
      if (last && 'aiueo'.includes(last)) out += last;
      continue;
    } else if (KANA[ch]) {
      r = KANA[ch];
    }
    if (r == null) {
      out += ch;
      geminate = false;
      continue;
    }
    if (geminate) {
      out += r.startsWith('ch') ? 't' : r[0];
      geminate = false;
    }
    out += r;
  }
  return out;
}

const JAPANESE = /[\u3005\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const HAN = /[\u3005\u3400-\u9fff\uf900-\ufaff]/;
const titleCase = (s) => s.replace(/(^|\s)([a-z])/g, (m, sp, c) => sp + c.toUpperCase());

/** Tên địa điểm bằng chữ Latinh, lấy từ cách đọc, tên hoặc tên hay gọi. Rỗng nếu chỉ có chữ Hán. */
export function romajiName(place) {
  for (const raw of [place?.reading, place?.name, place?.alias]) {
    const v = String(raw || '').normalize('NFKC').trim();
    if (!v || HAN.test(v)) continue;
    const latin = JAPANESE.test(v) ? titleCase(kanaToRomaji(v)) : v;
    if (/[a-z]/i.test(latin) && !JAPANESE.test(latin)) return latin;
  }
  return '';
}

/**
 * Chuẩn hoá một chuỗi thành khoá so khớp:
 * NFKC → chữ thường → kana thành romaji → bỏ dấu (tiếng Việt, trường âm ō/ū) →
 * gộp nguyên âm dài (ou/oo → o, uu → u) → bỏ khoảng trắng và dấu nối.
 */
export function normalize(str) {
  let s = String(str || '').normalize('NFKC').toLowerCase();
  s = kanaToRomaji(s);
  s = s.replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/ou/g, 'o').replace(/oo/g, 'o').replace(/uu/g, 'u');
  s = s.replace(/[\s\-‐‑–—'’`.,、。・()（）[\]「」/]/g, '');
  return s;
}

/**
 * Trả về true nếu mọi từ trong `query` đều xuất hiện trong ít nhất một trường của `fields`.
 * `fields` là mảng chuỗi (tên, cách đọc, tên riêng, thẻ, ghi chú…).
 */
export function matches(query, fields) {
  const q = String(query || '').trim();
  if (!q) return true;
  const hay = fields.filter(Boolean).map(normalize).join('\u0001');
  return q.split(/\s+/).every((word) => {
    const w = normalize(word);
    return !w || hay.includes(w);
  });
}

/** Tách chuỗi thẻ "sakura, lá đỏ ,  đêm" → ['sakura', 'lá đỏ', 'đêm'] (bỏ trùng, giữ thứ tự). */
export function parseTags(str) {
  const seen = new Set();
  const out = [];
  for (const raw of String(str || '').split(/[,，、\n]/)) {
    const t = raw.trim().replace(/^#/, '');
    const key = t.toLowerCase();
    if (t && !seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

/** 12345 → "12.345" (kiểu Việt Nam). */
export function fmtNumber(n) {
  if (n == null || Number.isNaN(Number(n))) return '';
  return Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1500 → "¥1.500" */
export function fmtYen(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '';
  return `¥${fmtNumber(n)}`;
}

/** Cắt chuỗi dài kèm dấu ba chấm. */
export function truncate(str, max = 80) {
  const s = String(str || '');
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/**
 * Tên tệp an toàn để tải xuống: bỏ dấu tiếng Việt (một số hệ thống đổi tên tệp có dấu thành "download"),
 * giữ chữ Nhật, thay khoảng trắng bằng gạch nối.
 */
export function fileSlug(str, fallback = 'tabicho') {
  const s = String(str || '').replace(/[đĐ]/g, (c) => (c === 'đ' ? 'd' : 'D')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60);
  return s || fallback;
}

// Chữ Hán giản thể hoặc phồn thể mà AI hay viết lẫn vào tên Nhật. Chỉ gồm chữ không dùng trong tên nơi ở Nhật.
const JA_CHARS = new Map([...'德徳阁閣阴陰阳陽东東观観龙龍圆円宫宮严厳灵霊莲蓮华華门門长長马馬鸟鳥鹤鶴岛島桥橋师師济済广広乐楽药薬云雲净浄'].reduce((rows, ch, i, all) => (i % 2 ? rows : [...rows, [ch, all[i + 1]]]), []));
/** Đưa tên do AI viết về chữ Hán kiểu Nhật: 高德院 → 高徳院. */
export const jaName = (name) => [...String(name || '')].map((ch) => JA_CHARS.get(ch) || ch).join('');
