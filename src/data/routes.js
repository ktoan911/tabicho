// Các tuyến hành hương dựng sẵn.
//
// Nguồn dữ liệu:
// - Tên, thứ tự và toạ độ của Shikoku 88, Saigoku 33, Bandō 33, Chichibu 34 lấy từ các bảng
//   trên Wikipedia tiếng Anh (CC BY-SA 4.0), truy cập tháng 12/2026.
// - Danh sách Ichinomiya theo bảng trên trang "Ichinomiya" của Wikipedia tiếng Anh. Một số tỉnh cũ
//   có nhiều đền cùng được coi là ichinomiya nên danh sách này không phải là duy nhất.
// - Tokyo Jissha, Yanaka và Miyako Shichifukujin: chỉ có tên và khu vực. Những điểm KHÔNG có
//   toạ độ (lat/lng = null) sẽ được người dùng định vị trong app ("Tìm vị trí").
//
// Mỗi dòng: số | tên tiếng Nhật | romaji | mã tỉnh | thành phố | lat | lng | ghi chú

const SHIKOKU = `
1|霊山寺|Ryōzen-ji|36|Naruto|34.159803|134.502592
2|極楽寺|Gokuraku-ji|36|Naruto|34.155556|134.490278
3|金泉寺|Konsen-ji|36|Itano|34.147436|134.468544
4|大日寺|Dainichi-ji|36|Itano|34.151306|134.430889
5|地蔵寺|Jizō-ji|36|Itano|34.137222|134.431944
6|安楽寺|Anraku-ji|36|Kamiita|34.118056|134.388389
7|十楽寺|Jūraku-ji|36|Awa|34.12075|134.377925
8|熊谷寺|Kumadani-ji|36|Awa|34.122778|134.34
9|法輪寺|Hōrin-ji|36|Awa|34.104378|134.333814
10|切幡寺|Kirihata-ji|36|Awa|34.10775|134.304278
11|藤井寺|Fujii-dera|36|Yoshinogawa|34.051667|134.3485
12|焼山寺|Shōsan-ji|36|Kamiyama|33.985028|134.31025
13|大日寺|Dainichi-ji|36|Tokushima|34.038117|134.462683
14|常楽寺|Jōraku-ji|36|Tokushima|34.050333|134.475639
15|国分寺（阿波）|Awa Kokubun-ji|36|Tokushima|34.055611|134.473611
16|観音寺|Kannon-ji|36|Tokushima|34.068472|134.474344
17|井戸寺|Ido-ji|36|Tokushima|34.085167|134.485444
18|恩山寺|Onzan-ji|36|Komatsushima|33.986|134.57825
19|立江寺|Tatsue-ji|36|Komatsushima|33.967861|134.605806
20|鶴林寺|Kakurin-ji|36|Katsuura|33.913861|134.505611
21|太龍寺|Tairyū-ji|36|Anan|33.882528|134.521889
22|平等寺|Byōdō-ji|36|Anan|33.851833|134.582778
23|薬王寺|Yakuō-ji|36|Minami|33.732306|134.527583
24|最御崎寺|Hotsumisaki-ji|39|Muroto|33.249008|134.175739
25|津照寺|Shinshō-ji|39|Muroto|33.287806|134.14825
26|金剛頂寺|Kongōchō-ji|39|Muroto|33.307222|134.122861
27|神峯寺|Kōnomine-ji|39|Yasuda|33.467611|133.974778
28|大日寺|Dainichi-ji|39|Kōnan|33.577583|133.705389
29|国分寺（土佐）|Tosa Kokubun-ji|39|Nankoku|33.598694|133.640417
30|善楽寺|Zenraku-ji|39|Kōchi|33.591917|133.577556
31|竹林寺|Chikurin-ji|39|Kōchi|33.546611|133.577472
32|禅師峰寺|Zenjibu-ji|39|Nankoku|33.526694|133.611389
33|雪蹊寺|Sekkei-ji|39|Kōchi|33.500833|133.543083
34|種間寺|Tanema-ji|39|Kōchi (Haruno)|33.491722|133.487583
35|清瀧寺|Kiyotaki-ji|39|Tosa|33.5125|133.4095
36|青龍寺|Shōryū-ji|39|Tosa|33.426|133.450806
37|岩本寺|Iwamoto-ji|39|Shimanto|33.207972|133.134611
38|金剛福寺|Kongōfuku-ji|39|Tosashimizu|32.726028|133.018556
39|延光寺|Enkō-ji|39|Sukumo|32.961306|132.774056
40|観自在寺|Kanjizai-ji|38|Ainan|32.964667|132.564056
41|龍光寺|Ryūkō-ji|38|Uwajima|33.295194|132.5985
42|佛木寺|Butsumoku-ji|38|Uwajima|33.310583|132.581472
43|明石寺|Meiseki-ji|38|Seiyo|33.369222|132.518972
44|大寶寺|Daihō-ji|38|Kumakōgen|33.660889|132.912083
45|岩屋寺|Iwaya-ji|38|Kumakōgen|33.658667|132.980722
46|浄瑠璃寺|Jōruri-ji|38|Matsuyama|33.753556|132.819111
47|八坂寺|Yasaka-ji|38|Matsuyama|33.757944|132.812861
48|西林寺|Sairin-ji|38|Matsuyama|33.793722|132.813944
49|浄土寺|Jōdo-ji|38|Matsuyama|33.816667|132.808528
50|繁多寺|Hanta-ji|38|Matsuyama|33.828139|132.804556
51|石手寺|Ishite-ji|38|Matsuyama|33.847861|132.796472
52|太山寺|Taisan-ji|38|Matsuyama|33.885083|132.714972
53|圓明寺|Enmyō-ji|38|Matsuyama|33.89175|132.739667
54|延命寺|Enmei-ji|38|Imabari|34.066833|132.964
55|南光坊|Nankōbō|38|Imabari|34.06875|132.99575
56|泰山寺|Taisan-ji|38|Imabari|34.050111|132.974583
57|栄福寺|Eifuku-ji|38|Imabari|34.029472|132.978472
58|仙遊寺|Sen'yū-ji|38|Imabari|34.013194|132.977361
59|国分寺（伊予）|Iyo Kokubun-ji|38|Imabari|34.026167|133.025444
60|横峰寺|Yokomine-ji|38|Saijō|33.837861|133.111139
61|香園寺|Kōon-ji|38|Saijō|33.893528|133.103306
62|宝寿寺|Hōju-ji|38|Saijō|33.897333|133.114944
63|吉祥寺|Kichijō-ji|38|Saijō|33.896056|133.129167
64|前神寺|Maegami-ji|38|Saijō|33.890222|133.160667
65|三角寺|Sankaku-ji|38|Shikokuchūō|33.967639|133.5865
66|雲辺寺|Unpen-ji|36|Miyoshi|34.035222|133.723722
67|大興寺|Daikō-ji|37|Mitoyo|34.102194|133.719167
68|神恵院|Jinne-in|37|Kan'onji|34.133986|133.647333
69|観音寺|Kannon-ji|37|Kan'onji|34.1345|133.647528
70|本山寺|Motoyama-ji|37|Mitoyo|34.139667|133.694056
71|弥谷寺|Iyadani-ji|37|Mitoyo|34.229722|133.724261
72|曼荼羅寺|Mandara-ji|37|Zentsūji|34.223306|133.750219
73|出釈迦寺|Shusshaka-ji|37|Zentsūji|34.219389|133.750278
74|甲山寺|Kōyama-ji|37|Zentsūji|34.233194|133.765764
75|善通寺|Zentsū-ji|37|Zentsūji|34.225111|133.774139
76|金倉寺|Konzō-ji|37|Zentsūji|34.250097|133.781014
77|道隆寺|Dōryū-ji|37|Tadotsu|34.27675|133.762694
78|郷照寺|Gōshō-ji|37|Utazu|34.306694|133.824583
79|天皇寺|Tennō-ji|37|Sakaide|34.311472|133.882861
80|国分寺（讃岐）|Sanuki Kokubun-ji|37|Takamatsu|34.303139|133.944167
81|白峯寺|Shiromine-ji|37|Sakaide|34.333528|133.926764
82|根香寺|Negoro-ji|37|Takamatsu|34.3445|133.960556
83|一宮寺|Ichinomiya-ji|37|Takamatsu|34.286611|134.026583
84|屋島寺|Yashima-ji|37|Takamatsu|34.357917|134.10125
85|八栗寺|Yakuri-ji|37|Takamatsu|34.359889|134.139528
86|志度寺|Shido-ji|37|Sanuki|34.324306|134.179639
87|長尾寺|Nagao-ji|37|Sanuki|34.266706|134.171719
88|大窪寺|Ōkubo-ji|37|Sanuki|34.191408|134.206733
`;

const SAIGOKU = `
1|青岸渡寺|Seiganto-ji|30|Nachikatsuura|33.6692083|135.8898083
2|紀三井寺（金剛宝寺）|Kimii-dera|30|Wakayama|34.185167|135.190025
3|粉河寺|Kokawa-dera|30|Kinokawa|34.280961|135.405908
4|施福寺（槇尾寺）|Sefuku-ji|27|Izumi|34.392908|135.511578
5|葛井寺|Fujii-dera|27|Fujiidera|34.570186|135.596556
6|壺阪寺（南法華寺）|Tsubosaka-dera|29|Takatori|34.426417|135.809861
7|岡寺（龍蓋寺）|Oka-dera|29|Asuka|34.471789|135.828372
8|長谷寺|Hase-dera|29|Sakurai|34.535894|135.906825
9|興福寺 南円堂|Kōfuku-ji Nan'endō|29|Nara|34.6825|135.830278
10|三室戸寺|Mimuroto-ji|26|Uji|34.900478|135.819194
11|醍醐寺（上醍醐 准胝堂）|Daigo-ji|26|Kyōto (Fushimi)|34.950992|135.819586
12|岩間寺（正法寺）|Iwama-dera|25|Ōtsu|34.933|135.878389
13|石山寺|Ishiyama-dera|25|Ōtsu|34.960419|135.905625
14|三井寺（園城寺）|Mii-dera|25|Ōtsu|35.013358|135.85285
15|今熊野観音寺|Imakumano Kannon-ji|26|Kyōto (Higashiyama)|34.979706|135.780842
16|清水寺|Kiyomizu-dera|26|Kyōto (Higashiyama)|34.994831|135.785003
17|六波羅蜜寺|Rokuharamitsu-ji|26|Kyōto (Higashiyama)|34.997103|135.773308
18|六角堂（頂法寺）|Rokkaku-dō|26|Kyōto (Nakagyō)|35.007222|135.760278
19|革堂（行願寺）|Kōdō (Gyōgan-ji)|26|Kyōto (Nakagyō)|35.0163|135.767761
20|善峯寺|Yoshimine-dera|26|Kyōto (Nishikyō)|34.938167|135.644194
21|穴太寺|Anao-ji|26|Kameoka|35.006675|135.549192
22|総持寺|Sōji-ji|27|Ibaraki|34.829103|135.581569
23|勝尾寺|Katsuō-ji|27|Minoh|34.865833|135.491111
24|中山寺|Nakayama-dera|28|Takarazuka|34.821667|135.367667
25|播州清水寺|Banshū Kiyomizu-dera|28|Katō|34.972494|135.081822
26|一乗寺|Ichijō-ji|28|Kasai|34.859308|134.819025
27|圓教寺|Engyō-ji|28|Himeji|34.891139|134.658139
28|成相寺|Nariai-ji|26|Miyazu|35.595439|135.187372
29|松尾寺|Matsunoo-dera|26|Maizuru|35.497428|135.469375
30|宝厳寺|Hōgon-ji|25|Nagahama (Chikubushima)|35.421122|136.143225
31|長命寺|Chōmei-ji|25|Ōmihachiman|35.162683|136.064003
32|観音正寺|Kannonshō-ji|25|Ōmihachiman|35.144667|136.161028
33|華厳寺|Kegon-ji|21|Ibigawa|35.537372|136.607897
`;

const BANDO = `
1|杉本寺|Sugimoto-dera|14|Kamakura|35.322611|139.567444
2|岩殿寺|Ganden-ji|14|Zushi|35.305056|139.572306
3|安養院|An'yō-in|14|Kamakura|35.314167|139.555278
4|長谷寺（長谷観音）|Hase-dera|14|Kamakura|35.3125|139.533056
5|勝福寺（飯泉観音）|Shōfuku-ji|14|Odawara|35.280028|139.164333
6|長谷寺（飯山観音）|Hase-dera (Iiyama Kannon)|14|Atsugi|35.471611|139.303833
7|光明寺（金目観音）|Kōmyō-ji|14|Hiratsuka|35.35875|139.288778
8|星谷寺（星の谷観音）|Shōkoku-ji|14|Zama|35.484889|139.398889
9|慈光寺|Jikō-ji|11|Tokigawa|36.010944|139.229889
10|正法寺（岩殿観音）|Shōbō-ji|11|Higashimatsuyama|36.001389|139.362361
11|安楽寺（吉見観音）|Anraku-ji|11|Yoshimi|36.054333|139.438278
12|慈恩寺|Jion-ji|11|Saitama (Iwatsuki)|35.979444|139.710778
13|浅草寺|Sensō-ji|13|Taitō (Asakusa)|35.714722|139.79675
14|弘明寺|Gumyō-ji|14|Yokohama|35.424167|139.597417
15|長谷寺（白岩観音）|Chōkoku-ji|10|Takasaki|36.385278|138.932639
16|水澤寺（水澤観音）|Mizusawa-dera|10|Shibukawa|36.479333|138.945278
17|満願寺（出流観音）|Mangan-ji|9|Tochigi|36.475528|139.58925
18|中禅寺（立木観音）|Chūzen-ji|9|Nikkō|36.730917|139.491667
19|大谷寺（大谷観音）|Ōya-ji|9|Utsunomiya|36.596222|139.820917
20|西明寺|Saimyō-ji|9|Mashiko|36.452778|140.117361
21|日輪寺（八溝山）|Nichirin-ji|8|Daigo|36.921194|140.273722
22|佐竹寺|Satake-dera|8|Hitachiōta|36.526028|140.504667
23|正福寺（佐白観音）|Shōfuku-ji|8|Kasama|36.386306|140.259611
24|楽法寺（雨引観音）|Rakuhō-ji|8|Sakuragawa|36.330833|140.120833
25|大御堂|Ōmidō|8|Tsukuba|36.212639|140.099417
26|清瀧寺|Kiyotaki-ji|8|Tsuchiura|36.165194|140.167361
27|円福寺（飯沼観音）|Enpuku-ji|12|Chōshi|35.731944|140.840611
28|龍正院（滑河観音）|Ryūshō-in|12|Narita|35.867083|140.341944
29|千葉寺|Chiba-dera|12|Chiba|35.595139|140.131694
30|高蔵寺（高倉観音）|Kōzō-ji|12|Kisarazu|35.338806|139.994444
31|笠森寺（笠森観音）|Kasamori-ji|12|Chōnan|35.399611|140.198917
32|清水寺（清水観音）|Kiyomizu-dera|12|Isumi|35.290139|140.356333
33|那古寺（那古観音）|Nago-ji|12|Tateyama|35.025556|139.857972
`;

const CHICHIBU = `
1|四萬部寺|Shimabu-ji|11|Chichibu|36.027278|139.120694
2|真福寺|Shinpuku-ji|11|Chichibu|36.0145|139.131222
3|常泉寺|Jōsen-ji|11|Chichibu|36.011944|139.106611
4|金昌寺|Kinshō-ji|11|Chichibu|36.006556|139.1135
5|語歌堂|Goka-dō|11|Yokoze|35.998806|139.106
6|卜雲寺|Bokuun-ji|11|Yokoze|35.983694|139.11425
7|法長寺|Hōchō-ji|11|Yokoze|35.983833|139.107889
8|西善寺|Saizen-ji|11|Yokoze|35.973056|139.108694
9|明智寺|Akechi-dera|11|Yokoze|35.984083|139.102806
10|大慈寺|Daiji-ji|11|Yokoze|35.997167|139.095722
11|常楽寺|Jōraku-ji|11|Chichibu|35.993361|139.090778
12|野坂寺|Nosaka-ji|11|Chichibu|35.983417|139.085556
13|慈眼寺|Jigen-ji|11|Chichibu|35.992389|139.082722
14|今宮坊|Imamiya-bō|11|Chichibu|35.995083|139.078639
15|少林寺|Shōrin-ji|11|Chichibu|35.995222|139.08525
16|西光寺|Saikō-ji|11|Chichibu|36.000583|139.077472
17|定林寺|Jōrin-ji|11|Chichibu|36.005722|139.08425
18|神門寺|Gōdo-ji|11|Chichibu|36.009972|139.092389
19|龍石寺|Ryūseki-ji|11|Chichibu|36.0175|139.089167
20|岩之上堂|Iwanoue-dō|11|Chichibu|36.017444|139.084472
21|観音寺|Kannon-ji|11|Chichibu|36.015944|139.077917
22|童子堂|Dōji-dō|11|Chichibu|36.00725|139.073167
23|音楽寺|Ongaku-ji|11|Chichibu|36.006028|139.062083
24|法泉寺|Hōsen-ji|11|Chichibu|35.9875|139.060972
25|久昌寺|Kyūshō-ji|11|Chichibu|35.971583|139.048778
26|円融寺|En'yū-ji|11|Chichibu|35.972472|139.073
27|大渕寺|Daien-ji|11|Chichibu|35.967694|139.066833
28|橋立堂|Hashidate-dō|11|Chichibu|35.9605|139.061028
29|長泉院|Chōsen-in|11|Chichibu|35.960333|139.05
30|法雲寺|Hōun-ji|11|Chichibu|35.951278|138.991417
31|観音院|Kannon-in|11|Ogano|36.041056|138.953861
32|法性寺|Hōshō-ji|11|Ogano|35.996639|139.012944
33|菊水寺|Kikusui-ji|11|Chichibu|36.030889|139.042278
34|水潜寺|Suisen-ji|11|Minano|36.081833|139.053778
`;

const TOKYO_JISSHA = `
1|根津神社|Nezu-jinja|13|文京区|||
2|神田神社（神田明神）|Kanda Myōjin|13|千代田区|||
3|亀戸天神社|Kameido Tenjin-sha|13|江東区|||
4|白山神社|Hakusan-jinja|13|文京区|||
5|王子神社|Ōji-jinja|13|北区|||
6|芝大神宮|Shiba Daijingū|13|港区|||
7|日枝神社|Hie-jinja|13|千代田区|||
8|品川神社|Shinagawa-jinja|13|品川区|||
9|富岡八幡宮|Tomioka Hachimangū|13|江東区|||
10|赤坂氷川神社|Akasaka Hikawa-jinja|13|港区|||
`;

const YANAKA7 = `
1|東覚寺|Tōgaku-ji|13|北区田端|||福禄寿
2|青雲寺|Seiun-ji|13|荒川区西日暮里|||恵比寿
3|修性院|Shushō-in|13|荒川区西日暮里|||布袋尊
4|天王寺|Tennō-ji|13|台東区谷中|||毘沙門天
5|長安寺|Chōan-ji|13|台東区谷中|||寿老人
6|護国院|Gokoku-in|13|台東区上野公園|||大黒天
7|不忍池弁天堂|Shinobazu-no-ike Bentendō|13|台東区上野公園|||弁財天
`;

const MIYAKO7 = `
1|京都ゑびす神社|Kyōto Ebisu-jinja|26|京都市東山区|||恵比寿
2|松ヶ崎大黒天（妙円寺）|Matsugasaki Daikokuten|26|京都市左京区|||大黒天
3|東寺|Tō-ji|26|京都市南区|||毘沙門天
4|六波羅蜜寺|Rokuharamitsu-ji|26|京都市東山区|34.997103|135.773308|弁財天
5|赤山禅院|Sekizan Zen'in|26|京都市左京区|||福禄寿
6|革堂（行願寺）|Kōdō (Gyōgan-ji)|26|京都市中京区|35.0163|135.767761|寿老人
7|萬福寺|Manpuku-ji|26|宇治市|||布袋尊
`;

// tỉnh cũ (旧国) nằm ở cột ghi chú
const ICHINOMIYA = `
1|賀茂別雷神社（上賀茂神社）|Kamigamo-jinja|26|京都市北区|||山城
2|賀茂御祖神社（下鴨神社）|Shimogamo-jinja|26|京都市左京区|||山城
3|大神神社|Ōmiwa-jinja|29|桜井市|||大和
4|枚岡神社|Hiraoka-jinja|27|東大阪市|||河内
5|大鳥大社|Ōtori Taisha|27|堺市|||和泉
6|住吉大社|Sumiyoshi Taisha|27|大阪市住吉区|||摂津
7|敢國神社|Aekuni-jinja|24|伊賀市|||伊賀
8|椿大神社|Tsubaki Ōkamiyashiro|24|鈴鹿市|||伊勢
9|都波岐奈加等神社|Tsubaki Nakato-jinja|24|鈴鹿市|||伊勢
10|伊雑宮|Izawa-no-miya|24|志摩市|||志摩
11|伊射波神社|Isawa-jinja|24|鳥羽市|||志摩
12|真清田神社|Masumida-jinja|23|一宮市|||尾張
13|砥鹿神社|Toga-jinja|23|豊川市|||三河
14|小國神社|Oguni-jinja|22|周智郡森町|||遠江
15|事任八幡宮|Kotonomama Hachimangū|22|掛川市|||遠江
16|富士山本宮浅間大社|Fujisan Hongū Sengen Taisha|22|富士宮市|||駿河
17|三嶋大社|Mishima Taisha|22|三島市|||伊豆
18|浅間神社|Asama-jinja|19|笛吹市|||甲斐
19|一宮浅間神社|Ichinomiya Sengen-jinja|19|市川三郷町|||甲斐
20|寒川神社|Samukawa-jinja|14|高座郡寒川町|||相模
21|氷川神社|Hikawa-jinja|11|さいたま市大宮区|||武蔵
22|小野神社|Ono-jinja|13|多摩市|||武蔵
23|安房神社|Awa-jinja|12|館山市|||安房
24|洲崎神社|Sunosaki-jinja|12|館山市|||安房
25|玉前神社|Tamasaki-jinja|12|長生郡一宮町|||上総
26|香取神宮|Katori Jingū|12|香取市|||下総
27|鹿島神宮|Kashima Jingū|8|鹿嶋市|||常陸
28|建部大社|Takebe Taisha|25|大津市|||近江
29|南宮大社|Nangū Taisha|21|不破郡垂井町|||美濃
30|飛騨一宮水無神社|Minashi-jinja|21|高山市|||飛騨
31|諏訪大社|Suwa Taisha|20|諏訪市・茅野市・下諏訪町|||信濃（上社・下社あわせて四社）
32|一之宮貫前神社|Nukisaki-jinja|10|富岡市|||上野
33|日光二荒山神社|Nikkō Futarasan-jinja|9|日光市|||下野
34|宇都宮二荒山神社|Utsunomiya Futaarayama-jinja|9|宇都宮市|||下野
35|都々古別神社|Tsutsukowake-jinja|7|東白川郡棚倉町|||陸奥（馬場・八槻の二社）
36|鹽竈神社|Shiogama-jinja|4|塩竈市|||陸奥
37|鳥海山大物忌神社|Chōkaisan Ōmonoimi-jinja|6|飽海郡遊佐町|||出羽
38|若狭彦神社|Wakasahiko-jinja|18|小浜市|||若狭
39|氣比神宮|Kehi Jingū|18|敦賀市|||越前
40|白山比咩神社|Shirayama Hime-jinja|17|白山市|||加賀
41|氣多大社|Keta Taisha|17|羽咋市|||能登
42|高瀬神社|Takase-jinja|16|南砺市|||越中
43|氣多神社|Keta-jinja|16|高岡市|||越中
44|雄山神社|Oyama-jinja|16|中新川郡立山町|||越中
45|射水神社|Imizu-jinja|16|高岡市|||越中
46|彌彦神社|Yahiko-jinja|15|西蒲原郡弥彦村|||越後
47|居多神社|Kota-jinja|15|上越市|||越後
48|天津神社|Amatsu-jinja|15|糸魚川市|||越後
49|度津神社|Watatsu-jinja|15|佐渡市|||佐渡
50|出雲大神宮|Izumo Daijingū|26|亀岡市|||丹波
51|籠神社|Kono-jinja|26|宮津市|||丹後
52|出石神社|Izushi-jinja|28|豊岡市|||但馬
53|粟鹿神社|Awaga-jinja|28|朝来市|||但馬
54|宇倍神社|Ube-jinja|31|鳥取市|||因幡
55|倭文神社|Shitori-jinja|31|東伯郡湯梨浜町|||伯耆
56|出雲大社|Izumo Taisha|32|出雲市|||出雲
57|物部神社|Mononobe-jinja|32|大田市|||石見
58|水若酢神社|Mizuwakasu-jinja|32|隠岐郡隠岐の島町|||隠岐
59|由良比女神社|Yurahime-jinja|32|隠岐郡西ノ島町|||隠岐
60|伊和神社|Iwa-jinja|28|宍粟市|||播磨
61|中山神社|Nakayama-jinja|33|津山市|||美作
62|吉備津彦神社|Kibitsuhiko-jinja|33|岡山市|||備前
63|吉備津神社|Kibitsu-jinja|33|岡山市|||備中
64|吉備津神社（備後）|Kibitsu-jinja (Bingo)|34|福山市|||備後
65|厳島神社|Itsukushima-jinja|34|廿日市市|||安芸
66|玉祖神社|Tamanooya-jinja|35|防府市|||周防
67|住吉神社（長門）|Sumiyoshi-jinja|35|下関市|||長門
68|日前神宮・國懸神宮|Hinokuma Jingū / Kunikakasu Jingū|30|和歌山市|||紀伊
69|丹生都比売神社|Niutsuhime-jinja|30|伊都郡かつらぎ町|||紀伊
70|伊太祁曽神社|Itakiso-jinja|30|和歌山市|||紀伊
71|伊弉諾神宮|Izanagi Jingū|28|淡路市|||淡路
72|大麻比古神社|Ōasahiko-jinja|36|鳴門市|||阿波
73|一宮神社|Ichinomiya-jinja|36|徳島市|||阿波
74|田村神社|Tamura-jinja|37|高松市|||讃岐
75|大山祇神社|Ōyamazumi-jinja|38|今治市（大三島）|||伊予
76|土佐神社|Tosa-jinja|39|高知市|||土佐
77|住吉神社（筑前）|Sumiyoshi-jinja|40|福岡市博多区|||筑前
78|筥崎宮|Hakozaki-gū|40|福岡市東区|||筑前
79|高良大社|Kōra Taisha|40|久留米市|||筑後
80|宇佐神宮|Usa Jingū|44|宇佐市|||豊前
81|西寒多神社|Sasamuta-jinja|44|大分市|||豊後
82|柞原八幡宮|Yusuhara Hachimangū|44|大分市|||豊後
83|與止日女神社|Yodohime-jinja|41|佐賀市|||肥前
84|千栗八幡宮|Chiriku Hachimangū|41|三養基郡みやき町|||肥前
85|阿蘇神社|Aso-jinja|43|阿蘇市|||肥後
86|都農神社|Tsuno-jinja|45|児湯郡都農町|||日向
87|鹿児島神宮|Kagoshima Jingū|46|霧島市|||大隅
88|枚聞神社|Hirakiki-jinja|46|指宿市|||薩摩
89|新田神社|Nitta-jinja|46|薩摩川内市|||薩摩
90|天手長男神社|Amenotanagao-jinja|42|壱岐市|||壱岐
91|海神神社|Kaijin-jinja|42|対馬市|||対馬
`;

function parse(raw) {
  return raw.trim().split('\n').map((line) => {
    const [no, name, reading, prefCode, city, lat, lng, note] = line.split('|');
    return {
      no: Number(no),
      name,
      reading,
      pref: Number(prefCode),
      city: city || '',
      lat: lat ? Number(lat) : null,
      lng: lng ? Number(lng) : null,
      note: note || '',
    };
  });
}

/**
 * kind: 'temple' | 'shrine' | 'mixed' — dùng để chọn loại địa điểm khi ghi nhận.
 * numbered: tuyến có số thứ tự chính thức (札所番号) hay không.
 */
export const BUILTIN_ROUTES = [
  {
    id: 'shikoku88', name: 'Shikoku 88', ja: '四国八十八ヶ所', kind: 'temple', numbered: true, color: 'orange',
    desc: '88 ngôi chùa gắn với Kōbō Daishi (Kūkai) quanh đảo Shikoku, khoảng 1.200 km.',
    stations: parse(SHIKOKU),
  },
  {
    id: 'saigoku33', name: 'Saigoku 33', ja: '西国三十三所', kind: 'temple', numbered: true, color: 'orange',
    desc: '33 ngôi chùa thờ Quan Âm ở vùng Kansai, tuyến hành hương lâu đời nhất Nhật Bản.',
    stations: parse(SAIGOKU),
  },
  {
    id: 'bando33', name: 'Bandō 33', ja: '坂東三十三観音', kind: 'temple', numbered: true, color: 'orange',
    desc: '33 ngôi chùa thờ Quan Âm ở vùng Kanto, bắt đầu từ Kamakura.',
    stations: parse(BANDO),
  },
  {
    id: 'chichibu34', name: 'Chichibu 34', ja: '秩父三十四観音', kind: 'temple', numbered: true, color: 'orange',
    desc: '34 ngôi chùa thờ Quan Âm trong thung lũng Chichibu (Saitama). Cùng Saigoku và Bandō tạo thành 100 Quan Âm.',
    stations: parse(CHICHIBU),
  },
  {
    id: 'tokyo10', name: 'Tokyo Jissha', ja: '東京十社', kind: 'shrine', numbered: false, color: 'orange',
    desc: '10 ngôi đền ở Tokyo được Thiên hoàng Minh Trị chọn để cầu an cho thủ đô.',
    stations: parse(TOKYO_JISSHA),
  },
  {
    id: 'yanaka7', name: 'Thất Phúc Thần Yanaka', ja: '谷中七福神', kind: 'temple', numbered: false, color: 'orange',
    desc: 'Tuyến Thất Phúc Thần lâu đời nhất Tokyo, từ Tabata tới Ueno. Dấu thường chỉ nhận được từ 1 đến 10 tháng 1.',
    stations: parse(YANAKA7),
  },
  {
    id: 'miyako7', name: 'Thất Phúc Thần Kyoto', ja: '都七福神', kind: 'mixed', numbered: false, color: 'orange',
    desc: '7 chùa và đền ở Kyoto, được coi là tuyến Thất Phúc Thần lâu đời nhất Nhật Bản.',
    stations: parse(MIYAKO7),
  },
  {
    id: 'ichinomiya', name: 'Ichinomiya', ja: '諸国一宮', kind: 'shrine', numbered: false, color: 'orange',
    desc: 'Ngôi đền đứng đầu của từng tỉnh cũ (旧国). Một số tỉnh có nhiều đền cùng được coi là ichinomiya.',
    stations: parse(ICHINOMIYA),
  },
];

export function builtinRoute(id) {
  return BUILTIN_ROUTES.find((r) => r.id === id) || null;
}
