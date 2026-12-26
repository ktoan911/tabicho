// Dữ liệu cho các mục tiêu dựng sẵn.

/**
 * Di sản thế giới UNESCO ở Nhật: 27 nơi tính đến tháng 12/2026 (22 văn hoá, 5 thiên nhiên).
 * id | tên | tiếng Nhật | mã tỉnh (cách nhau bằng dấu phẩy) | năm ghi danh | c = văn hoá, n = thiên nhiên
 */
const RAW_UNESCO = `
horyuji|Quần thể Phật giáo vùng Hōryū-ji|法隆寺地域の仏教建造物|29|1993|c
himeji|Lâu đài Himeji|姫路城|28|1993|c
yakushima|Yakushima|屋久島|46|1993|n
shirakami|Shirakami-Sanchi|白神山地|2,5|1993|n
kyoto|Di tích cố đô Kyoto (Kyoto, Uji, Ōtsu)|古都京都の文化財|26,25|1994|c
shirakawago|Làng cổ Shirakawa-gō và Gokayama|白川郷・五箇山の合掌造り集落|21,16|1995|c
genbaku|Vòm bom nguyên tử Hiroshima|原爆ドーム|34|1996|c
itsukushima|Đền Itsukushima|厳島神社|34|1996|c
nara|Di tích cố đô Nara|古都奈良の文化財|29|1998|c
nikko|Đền chùa Nikkō|日光の社寺|9|1999|c
ryukyu|Thành Gusuku và di tích vương quốc Ryūkyū|琉球王国のグスク及び関連遺産群|47|2000|c
kii|Thánh địa và đường hành hương vùng núi Kii|紀伊山地の霊場と参詣道|24,29,30|2004|c
shiretoko|Shiretoko|知床|1|2005|n
iwami|Mỏ bạc Iwami Ginzan|石見銀山遺跡とその文化的景観|32|2007|c
hiraizumi|Hiraizumi|平泉|3|2011|c
ogasawara|Quần đảo Ogasawara|小笠原諸島|13|2011|n
fuji|Núi Phú Sĩ|富士山|19,22|2013|c
tomioka|Xưởng tơ Tomioka|富岡製糸場と絹産業遺産群|10|2014|c
meiji|Di sản cách mạng công nghiệp Minh Trị|明治日本の産業革命遺産|40,41,42,43,46,35,3,22|2015|c
corbusier|Bảo tàng Mỹ thuật phương Tây (Le Corbusier)|国立西洋美術館|13|2016|c
okinoshima|Đảo thiêng Okinoshima và vùng Munakata|「神宿る島」宗像・沖ノ島と関連遺産群|40|2017|c
kirishitan|Di tích Kitô hữu ẩn mình vùng Nagasaki|長崎と天草地方の潜伏キリシタン関連遺産|42,43|2018|c
mozu|Quần thể lăng mộ cổ Mozu-Furuichi|百舌鳥・古市古墳群|27|2019|c
amami|Amami-Ōshima, Tokunoshima, bắc Okinawa và Iriomote|奄美大島、徳之島、沖縄島北部及び西表島|46,47|2021|n
jomon|Di chỉ Jōmon miền bắc Nhật Bản|北海道・北東北の縄文遺跡群|1,2,3,5|2021|c
sado|Mỏ vàng đảo Sado|佐渡島の金山|15|2024|c
asuka|Cố đô Asuka và Fujiwara|飛鳥・藤原の宮都|29|2026|c
`;

export const UNESCO = RAW_UNESCO.trim().split('\n').map((line) => {
  const [id, name, ja, prefs, year, type] = line.split('|');
  return { id, name, ja, prefs: prefs.split(',').map(Number), year: Number(year), type: type === 'n' ? 'nature' : 'culture' };
});

/** 23 quận đặc biệt của Tokyo. id | romaji | tiếng Nhật */
const RAW_WARDS = `
chiyoda|Chiyoda|千代田区
chuo|Chūō|中央区
minato|Minato|港区
shinjuku|Shinjuku|新宿区
bunkyo|Bunkyō|文京区
taito|Taitō|台東区
sumida|Sumida|墨田区
koto|Kōtō|江東区
shinagawa|Shinagawa|品川区
meguro|Meguro|目黒区
ota|Ōta|大田区
setagaya|Setagaya|世田谷区
shibuya|Shibuya|渋谷区
nakano|Nakano|中野区
suginami|Suginami|杉並区
toshima|Toshima|豊島区
kita|Kita|北区
arakawa|Arakawa|荒川区
itabashi|Itabashi|板橋区
nerima|Nerima|練馬区
adachi|Adachi|足立区
katsushika|Katsushika|葛飾区
edogawa|Edogawa|江戸川区
`;

export const TOKYO_WARDS = RAW_WARDS.trim().split('\n').map((line) => {
  const [id, name, ja] = line.split('|');
  return { id, name, ja };
});

/** 10 loại suối nước nóng trị liệu (療養泉の泉質) theo phân loại của Bộ Môi trường Nhật. */
export const ONSEN_TYPES = [
  { id: 'simple', name: 'Suối đơn thuần', ja: '単純温泉' },
  { id: 'chloride', name: 'Suối muối clorua', ja: '塩化物泉' },
  { id: 'bicarbonate', name: 'Suối hydro cacbonat', ja: '炭酸水素塩泉' },
  { id: 'sulfate', name: 'Suối sunfat', ja: '硫酸塩泉' },
  { id: 'co2', name: 'Suối có ga CO₂', ja: '二酸化炭素泉' },
  { id: 'iron', name: 'Suối chứa sắt', ja: '含鉄泉' },
  { id: 'acidic', name: 'Suối axit', ja: '酸性泉' },
  { id: 'iodine', name: 'Suối chứa i-ốt', ja: '含よう素泉' },
  { id: 'sulfur', name: 'Suối lưu huỳnh', ja: '硫黄泉' },
  { id: 'radium', name: 'Suối phóng xạ nhẹ', ja: '放射能泉' },
];

/** 5 đảo chính và mã tỉnh nằm trên mỗi đảo. */
export const ISLANDS = [
  { id: 'hokkaido', name: 'Hokkaidō', ja: '北海道', prefs: [1] },
  { id: 'honshu', name: 'Honshū', ja: '本州', prefs: Array.from({ length: 34 }, (_, i) => i + 2) },
  { id: 'shikoku', name: 'Shikoku', ja: '四国', prefs: [36, 37, 38, 39] },
  { id: 'kyushu', name: 'Kyūshū', ja: '九州', prefs: [40, 41, 42, 43, 44, 45, 46] },
  { id: 'okinawa', name: 'Okinawa', ja: '沖縄本島', prefs: [47] },
];
