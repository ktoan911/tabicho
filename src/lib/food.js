// Nhật ký ẩm thực: loại món, đặc sản gợi ý của 47 tỉnh, thống kê.

export const FOOD_KINDS = [
  { id: 'ramen', vi: 'Ramen', glyph: '麺' },
  { id: 'noodle', vi: 'Udon, soba', glyph: '蕎' },
  { id: 'sushi', vi: 'Sushi, hải sản', glyph: '鮨' },
  { id: 'rice', vi: 'Cơm, donburi', glyph: '丼' },
  { id: 'grill', vi: 'Đồ nướng, chiên', glyph: '焼' },
  { id: 'nabe', vi: 'Lẩu, món hầm', glyph: '鍋' },
  { id: 'street', vi: 'Món đường phố', glyph: '屋' },
  { id: 'sweets', vi: 'Đồ ngọt', glyph: '菓' },
  { id: 'drink', vi: 'Đồ uống', glyph: '茶' },
  { id: 'omiyage', vi: 'Quà đặc sản (お土産)', glyph: '土' },
  { id: 'other', vi: 'Khác', glyph: '他' },
];

export const foodKind = (id) => FOOD_KINDS.find((k) => k.id === id) || FOOD_KINDS[FOOD_KINDS.length - 1];

/** Hai món tiêu biểu của mỗi tỉnh, làm gợi ý. mã tỉnh | món 1 (ja~romaji~loại) | món 2 */
const RAW = `
1|ジンギスカン~Jingisukan~grill|札幌ラーメン~Sapporo ramen~ramen
2|せんべい汁~Senbei-jiru~nabe|りんご~Táo Aomori~sweets
3|わんこそば~Wanko soba~noodle|盛岡冷麺~Morioka reimen~noodle
4|牛タン~Gyūtan~grill|ずんだ餅~Zunda mochi~sweets
5|きりたんぽ鍋~Kiritanpo nabe~nabe|稲庭うどん~Inaniwa udon~noodle
6|芋煮~Imoni~nabe|さくらんぼ~Anh đào Yamagata~sweets
7|喜多方ラーメン~Kitakata ramen~ramen|こづゆ~Kozuyu~nabe
8|納豆~Nattō~other|あんこう鍋~Ankō nabe~nabe
9|宇都宮餃子~Utsunomiya gyōza~grill|佐野ラーメン~Sano ramen~ramen
10|水沢うどん~Mizusawa udon~noodle|焼きまんじゅう~Yaki manjū~sweets
11|冷汁うどん~Hiyajiru udon~noodle|草加せんべい~Sōka senbei~omiyage
12|なめろう~Namerō~sushi|落花生~Đậu phộng Chiba~omiyage
13|もんじゃ焼き~Monjayaki~grill|深川めし~Fukagawa-meshi~rice
14|しらす丼~Shirasu-don~rice|よこすか海軍カレー~Cà ri hải quân Yokosuka~rice
15|へぎそば~Hegi soba~noodle|笹団子~Sasa dango~sweets
16|富山ブラック~Toyama black ramen~ramen|ます寿司~Masu-zushi~sushi
17|治部煮~Jibuni~nabe|金沢カレー~Cà ri Kanazawa~rice
18|越前おろしそば~Echizen oroshi soba~noodle|ソースカツ丼~Sauce katsudon~rice
19|ほうとう~Hōtō~noodle|信玄餅~Shingen mochi~omiyage
20|信州そば~Shinshū soba~noodle|おやき~Oyaki~street
21|朴葉味噌~Hōba miso~grill|飛騨牛~Bò Hida~grill
22|富士宮やきそば~Fujinomiya yakisoba~street|うなぎ~Lươn Hamamatsu~rice
23|ひつまぶし~Hitsumabushi~rice|味噌カツ~Miso katsu~grill
24|伊勢うどん~Ise udon~noodle|松阪牛~Bò Matsusaka~grill
25|鮒ずし~Funazushi~sushi|近江牛~Bò Ōmi~grill
26|湯豆腐~Yudōfu~nabe|八ツ橋~Yatsuhashi~omiyage
27|たこ焼き~Takoyaki~street|お好み焼き~Okonomiyaki~grill
28|明石焼き~Akashiyaki~street|神戸牛~Bò Kobe~grill
29|柿の葉寿司~Kakinoha-zushi~sushi|三輪そうめん~Miwa sōmen~noodle
30|和歌山ラーメン~Wakayama ramen~ramen|めはり寿司~Mehari-zushi~sushi
31|松葉がに~Cua Matsuba~sushi|牛骨ラーメン~Gyūkotsu ramen~ramen
32|出雲そば~Izumo soba~noodle|しじみ汁~Canh hến Shijimi~nabe
33|デミカツ丼~Demi-katsudon~rice|きびだんご~Kibi dango~omiyage
34|広島風お好み焼き~Okonomiyaki kiểu Hiroshima~grill|もみじ饅頭~Momiji manjū~omiyage
35|ふぐ料理~Cá nóc Shimonoseki~sushi|瓦そば~Kawara soba~noodle
36|徳島ラーメン~Tokushima ramen~ramen|祖谷そば~Iya soba~noodle
37|讃岐うどん~Sanuki udon~noodle|骨付鳥~Honetsuki-dori~grill
38|鯛めし~Tai-meshi~rice|じゃこ天~Jakoten~street
39|かつおのたたき~Katsuo no tataki~sushi|皿鉢料理~Sawachi ryōri~sushi
40|博多ラーメン~Hakata ramen~ramen|もつ鍋~Motsunabe~nabe
41|呼子のイカ~Mực Yobuko~sushi|佐賀牛~Bò Saga~grill
42|ちゃんぽん~Champon~ramen|カステラ~Castella~omiyage
43|馬刺し~Basashi~other|熊本ラーメン~Kumamoto ramen~ramen
44|とり天~Toriten~grill|だんご汁~Dango-jiru~nabe
45|チキン南蛮~Chicken nanban~grill|冷や汁~Hiyajiru~rice
46|黒豚しゃぶしゃぶ~Shabu-shabu heo đen~nabe|白くま~Đá bào Shirokuma~sweets
47|沖縄そば~Okinawa soba~noodle|ゴーヤーチャンプルー~Gōyā chanpurū~grill
`;

/** @type {Map<number, Array<{ja: string, name: string, kind: string}>>} */
export const SPECIALTIES = new Map(RAW.trim().split('\n').map((line) => {
  const [code, ...dishes] = line.split('|');
  return [Number(code), dishes.map((d) => {
    const [ja, name, kind] = d.split('~');
    return { ja, name, kind };
  })];
}));

const key = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');

/** Món gợi ý của một tỉnh kèm trạng thái đã thử / muốn thử theo nhật ký. */
export function specialtiesOf(prefCode, foods = []) {
  const mine = foods.filter((f) => Number(f.pref) === Number(prefCode));
  return (SPECIALTIES.get(Number(prefCode)) || []).map((d) => {
    const hit = mine.find((f) => key(f.name).includes(key(d.ja)) || key(d.ja).includes(key(f.name)) || key(f.name) === key(d.name));
    return { ...d, tried: !!hit && !hit.wish, wish: !!hit && !!hit.wish, foodId: hit?.id || null };
  });
}

/** Điểm chung của một món: trung bình các điểm đã chấm (vị, giá, phục vụ). */
export function overall(f) {
  const list = [f.taste, f.value, f.service].map(Number).filter((n) => n > 0);
  return list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : 0;
}

/**
 * Tỉnh nào đã có món đặc sản được thử.
 * @returns {Map<number, number>} mã tỉnh → số món đặc sản đã thử
 */
export function specialtyPrefs(foods = []) {
  const out = new Map();
  for (const f of foods) if (!f.wish && f.specialty && f.pref) out.set(Number(f.pref), (out.get(Number(f.pref)) || 0) + 1);
  return out;
}

export function foodStats(foods = []) {
  const tried = foods.filter((f) => !f.wish);
  const byKind = FOOD_KINDS.map((k) => ({ ...k, count: tried.filter((f) => (f.kind || 'other') === k.id).length })).filter((k) => k.count);
  const rated = tried.map((f) => ({ f, score: overall(f) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || (b.f.date || '').localeCompare(a.f.date || ''));
  return {
    tried: tried.length,
    wish: foods.length - tried.length,
    byKind,
    prefs: specialtyPrefs(foods).size,
    best: tried.filter((f) => f.best),
    top: rated.slice(0, 5).map((x) => x.f),
    spent: tried.reduce((n, f) => n + (Number(f.price) || 0), 0),
  };
}
