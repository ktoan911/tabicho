// 47 tỉnh của Nhật theo mã JIS X 0401 (1–47).
// x, y là vị trí trên "bản đồ ô" (tile grid) — mỗi tỉnh một ô, xếp gần đúng theo địa lý.

export const REGIONS = [
  { id: 'hokkaido', vi: 'Hokkaido', ja: '北海道' },
  { id: 'tohoku', vi: 'Tohoku', ja: '東北' },
  { id: 'kanto', vi: 'Kanto', ja: '関東' },
  { id: 'chubu', vi: 'Chubu', ja: '中部' },
  { id: 'kinki', vi: 'Kansai', ja: '近畿' },
  { id: 'chugoku', vi: 'Chugoku', ja: '中国' },
  { id: 'shikoku', vi: 'Shikoku', ja: '四国' },
  { id: 'kyushu', vi: 'Kyushu & Okinawa', ja: '九州・沖縄' },
];

// code | ja | short (2 ký tự cho ô bản đồ) | romaji | region | x | y
const RAW = `
1|北海道|北海|Hokkaido|hokkaido|13|0
2|青森県|青森|Aomori|tohoku|12|1
3|岩手県|岩手|Iwate|tohoku|12|2
4|宮城県|宮城|Miyagi|tohoku|12|3
5|秋田県|秋田|Akita|tohoku|11|2
6|山形県|山形|Yamagata|tohoku|11|3
7|福島県|福島|Fukushima|tohoku|12|4
8|茨城県|茨城|Ibaraki|kanto|12|6
9|栃木県|栃木|Tochigi|kanto|12|5
10|群馬県|群馬|Gunma|kanto|11|5
11|埼玉県|埼玉|Saitama|kanto|11|6
12|千葉県|千葉|Chiba|kanto|12|7
13|東京都|東京|Tokyo|kanto|11|7
14|神奈川県|神奈|Kanagawa|kanto|10|7
15|新潟県|新潟|Niigata|chubu|11|4
16|富山県|富山|Toyama|chubu|10|4
17|石川県|石川|Ishikawa|chubu|9|4
18|福井県|福井|Fukui|chubu|8|5
19|山梨県|山梨|Yamanashi|chubu|10|6
20|長野県|長野|Nagano|chubu|10|5
21|岐阜県|岐阜|Gifu|chubu|9|5
22|静岡県|静岡|Shizuoka|chubu|9|7
23|愛知県|愛知|Aichi|chubu|9|6
24|三重県|三重|Mie|kinki|8|7
25|滋賀県|滋賀|Shiga|kinki|8|6
26|京都府|京都|Kyoto|kinki|7|6
27|大阪府|大阪|Osaka|kinki|6|7
28|兵庫県|兵庫|Hyogo|kinki|6|6
29|奈良県|奈良|Nara|kinki|7|7
30|和歌山県|和歌|Wakayama|kinki|6|8
31|鳥取県|鳥取|Tottori|chugoku|5|6
32|島根県|島根|Shimane|chugoku|4|6
33|岡山県|岡山|Okayama|chugoku|5|7
34|広島県|広島|Hiroshima|chugoku|4|7
35|山口県|山口|Yamaguchi|chugoku|3|7
36|徳島県|徳島|Tokushima|shikoku|5|10
37|香川県|香川|Kagawa|shikoku|5|9
38|愛媛県|愛媛|Ehime|shikoku|4|9
39|高知県|高知|Kochi|shikoku|4|10
40|福岡県|福岡|Fukuoka|kyushu|2|7
41|佐賀県|佐賀|Saga|kyushu|1|7
42|長崎県|長崎|Nagasaki|kyushu|0|7
43|熊本県|熊本|Kumamoto|kyushu|1|8
44|大分県|大分|Oita|kyushu|2|8
45|宮崎県|宮崎|Miyazaki|kyushu|2|9
46|鹿児島県|鹿児|Kagoshima|kyushu|1|9
47|沖縄県|沖縄|Okinawa|kyushu|0|11
`;

export const PREFS = RAW.trim().split('\n').map((line) => {
  const [code, ja, short, romaji, region, x, y] = line.split('|');
  return { code: Number(code), ja, short, romaji, region, x: Number(x), y: Number(y) };
});

export const GRID = { cols: 14, rows: 12 };

const BY_CODE = new Map(PREFS.map((p) => [p.code, p]));

export function pref(code) {
  return BY_CODE.get(Number(code)) || null;
}

/** "Kyoto (京都府)" — dùng trong danh sách chọn và nhãn. */
export function prefLabel(code) {
  const p = pref(code);
  return p ? `${p.romaji} (${p.ja})` : '';
}

/** Tên ngắn không kèm 県/府/都: "京都", "北海道". */
export function prefShortJa(code) {
  const p = pref(code);
  if (!p) return '';
  return p.code === 1 ? p.ja : p.ja.replace(/[都府県]$/, '');
}

/**
 * Tìm mã tỉnh từ kết quả Nominatim (address) hoặc một chuỗi địa chỉ bất kỳ.
 * Ưu tiên mã ISO 3166-2 ("JP-26"), sau đó so khớp tên tiếng Nhật / romaji.
 */
export function prefFromAddress(address, displayName = '') {
  if (address && typeof address === 'object') {
    for (const k of Object.keys(address)) {
      if (/^ISO3166-2/.test(k)) {
        const m = /^JP-(\d{2})$/.exec(String(address[k]));
        if (m && BY_CODE.has(Number(m[1]))) return Number(m[1]);
      }
    }
  }
  const hay = [
    address && typeof address === 'object' ? [address.province, address.state, address.region, address.city].filter(Boolean).join(' ') : '',
    typeof address === 'string' ? address : '',
    displayName,
  ].join(' ');
  if (!hay.trim()) return null;
  for (const p of PREFS) {
    if (hay.includes(p.ja)) return p.code;
  }
  const lower = hay.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const p of PREFS) {
    const re = new RegExp(`\\b${p.romaji.toLowerCase()}\\b`);
    if (re.test(lower)) return p.code;
  }
  // Tên ngắn tiếng Nhật ("京都", "東京") — xét sau cùng vì dễ trùng tên thành phố.
  for (const p of PREFS) {
    const short = p.code === 1 ? p.ja : p.ja.replace(/[都府県]$/, '');
    if (hay.includes(short)) return p.code;
  }
  return null;
}
