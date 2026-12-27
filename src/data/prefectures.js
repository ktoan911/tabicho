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

// code | ja | tile (chữ trong ô bản đồ, "/" là chỗ xuống dòng) | romaji | region | x | y
const RAW = `
1|北海道|Hok/kaido|Hokkaido|hokkaido|13|0
2|青森県|Ao/mori|Aomori|tohoku|12|1
3|岩手県|Iwate|Iwate|tohoku|12|2
4|宮城県|Miya/gi|Miyagi|tohoku|12|3
5|秋田県|Akita|Akita|tohoku|11|2
6|山形県|Yama/gata|Yamagata|tohoku|11|3
7|福島県|Fuku/shima|Fukushima|tohoku|12|4
8|茨城県|Iba/raki|Ibaraki|kanto|12|6
9|栃木県|Tochi/gi|Tochigi|kanto|12|5
10|群馬県|Gunma|Gunma|kanto|11|5
11|埼玉県|Sai/tama|Saitama|kanto|11|6
12|千葉県|Chiba|Chiba|kanto|12|7
13|東京都|Tokyo|Tokyo|kanto|11|7
14|神奈川県|Kana/gawa|Kanagawa|kanto|10|7
15|新潟県|Nii/gata|Niigata|chubu|11|4
16|富山県|Toya/ma|Toyama|chubu|10|4
17|石川県|Ishi/kawa|Ishikawa|chubu|9|4
18|福井県|Fukui|Fukui|chubu|8|5
19|山梨県|Yama/nashi|Yamanashi|chubu|10|6
20|長野県|Naga/no|Nagano|chubu|10|5
21|岐阜県|Gifu|Gifu|chubu|9|5
22|静岡県|Shizu/oka|Shizuoka|chubu|9|7
23|愛知県|Aichi|Aichi|chubu|9|6
24|三重県|Mie|Mie|kinki|8|7
25|滋賀県|Shiga|Shiga|kinki|8|6
26|京都府|Kyoto|Kyoto|kinki|7|6
27|大阪府|Osaka|Osaka|kinki|6|7
28|兵庫県|Hyogo|Hyogo|kinki|6|6
29|奈良県|Nara|Nara|kinki|7|7
30|和歌山県|Waka/yama|Wakayama|kinki|6|8
31|鳥取県|Tot/tori|Tottori|chugoku|5|6
32|島根県|Shi/mane|Shimane|chugoku|4|6
33|岡山県|Oka/yama|Okayama|chugoku|5|7
34|広島県|Hiro/shima|Hiroshima|chugoku|4|7
35|山口県|Yama/guchi|Yamaguchi|chugoku|3|7
36|徳島県|Toku/shima|Tokushima|shikoku|5|10
37|香川県|Kaga/wa|Kagawa|shikoku|5|9
38|愛媛県|Ehime|Ehime|shikoku|4|9
39|高知県|Kochi|Kochi|shikoku|4|10
40|福岡県|Fuku/oka|Fukuoka|kyushu|2|7
41|佐賀県|Saga|Saga|kyushu|1|7
42|長崎県|Naga/saki|Nagasaki|kyushu|0|7
43|熊本県|Kuma/moto|Kumamoto|kyushu|1|8
44|大分県|Oita|Oita|kyushu|2|8
45|宮崎県|Miya/zaki|Miyazaki|kyushu|2|9
46|鹿児島県|Kago/shima|Kagoshima|kyushu|1|9
47|沖縄県|Oki/nawa|Okinawa|kyushu|0|11
`;

export const PREFS = RAW.trim().split('\n').map((line) => {
  const [code, ja, tile, romaji, region, x, y] = line.split('|');
  return { code: Number(code), ja, tile, romaji, region, x: Number(x), y: Number(y) };
});

export const GRID = { cols: 14, rows: 12 };

const BY_CODE = new Map(PREFS.map((p) => [p.code, p]));

export function pref(code) {
  return BY_CODE.get(Number(code)) || null;
}

/** Tên tỉnh bằng romaji, rỗng nếu không rõ: "Kyoto". */
export const prefName = (code) => pref(code)?.romaji || '';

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
