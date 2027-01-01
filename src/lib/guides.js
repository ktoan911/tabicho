// Hướng dẫn cho từng mục. Khoá là mẫu đường dẫn trong ROUTES (src/main.js).
// Chữ trong ngoặc kép “…” là tên nút hoặc nhãn có thật trên màn hình; tests/guides.test.js kiểm tra điều đó.
//
// what:  mục này để làm gì (một câu, cũng hiện ở đầu màn hình trong lần mở đầu tiên)
// steps: làm lần lượt thế nào
// tips:  điều dễ nhầm hoặc hay bị bỏ qua
// see:   mục liên quan

export const GUIDES = {
  home: {
    title: 'Đã đến',
    what: 'Ghi lại nơi vừa đến kèm ảnh và goshuin, rồi xem gần đó còn nơi nào để đi tiếp.',
    steps: [
      'Đang đứng ở đó: bấm “Tôi đang ở đây”.',
      'Đã chụp ảnh: bấm “Từ ảnh”, app lấy ngày và vị trí có sẵn trong ảnh.',
      'Nơi đã đi từ lâu hoặc muốn đi: bấm “Nhập tên”.',
      'Vừa nhận dấu: mở mục Goshuin rồi bấm nút “Goshuin” ở góc dưới.',
    ],
    tips: ['Phần “Đi tiếp gần đó” lấy nơi bạn ghé gần đây nhất làm tâm. Bấm “Tìm thêm” để đổi tâm hoặc bán kính.', 'Bấm “Bản đồ” để xem mọi nơi đã đến và muốn đi trên bản đồ.', 'Nút “Hỏi AI” to ở giữa thanh dưới: gõ lệnh hoặc gửi ảnh, app tự ghi giúp.'],
    see: ['places', 'goshuin', 'map', 'nearby', 'ai'],
  },
  places: {
    title: 'Địa điểm',
    what: 'Danh sách mọi nơi bạn đã đến và muốn đến.',
    steps: ['Bấm nút “Địa điểm” ở góc dưới, nhập tên rồi lưu. Các ô còn lại để trống cũng được.', 'Chọn “Đã đến” hoặc “Muốn đi” để lọc danh sách. Lọc theo loại, tỉnh, năm thì bấm hình cái phễu cạnh ô tìm.'],
    tips: ['Mỗi nơi chỉ cần tạo một lần. Lần sau quay lại thì mở nơi đó và ghi thêm lượt ghé.', 'Lỡ nhập trùng thì vào Nhật ký, mở Tổng kết, bấm “Gộp làm một”.'],
    see: ['places/:id', 'map', 'summary'],
  },
  'places/:id': {
    title: 'Chi tiết một địa điểm',
    what: 'Mọi thứ về một nơi: thông tin, các lần ghé, ảnh, goshuin, món đã ăn và nơi gần đó.',
    steps: [
      'Bấm “Đã đến hôm nay” để ghi ngay một lượt ghé, hoặc “Ngày khác” nếu bạn đi hôm khác.',
      'Trong lượt ghé, thêm ảnh, chi phí, người đi cùng và ghi chú.',
      'Bấm “Thứ tự đi” để đưa nơi này vào kế hoạch trong ngày.',
      'Bấm hình bút chì ở góc trên để sửa thông tin hoặc xoá địa điểm.',
    ],
    see: ['places', 'nearby', 'planner'],
  },
  goshuin: {
    title: 'Goshuin',
    what: 'Album các dấu bạn đã nhận, và danh sách chùa, đền đã đến hoặc muốn đến.',
    steps: ['Bấm nút “Goshuin” ở góc dưới và thêm ảnh.', 'Bấm “Đọc goshuin từ ảnh bằng AI” để app điền tên chùa và ngày.', 'So lại với ảnh rồi lưu.'],
    tips: ['Có nhiều dấu cùng lúc thì gửi hết ảnh cho trợ lý AI và gõ “thêm các chùa này”.', 'Khi lưu, app ghi luôn một lượt ghé vào ngày đó.', 'Mở “Chùa và đền” rồi chọn “Đã đến, chưa có goshuin” để xem nơi nào còn thiếu dấu.'],
    see: ['ai', 'home'],
  },
  nearby: {
    title: 'Đi tiếp gần đó',
    what: 'Tìm nơi chưa đi quanh một điểm, từ danh sách của bạn hoặc từ web.',
    steps: ['Chọn tâm: “Vị trí hiện tại” hoặc “Địa điểm khác”.', 'Chọn bán kính.', 'Bấm nút “Đi” bên cạnh nơi muốn ghé để đưa vào thứ tự đi.', 'Muốn tìm nơi chưa có trong sổ thì bấm “Tìm web và nhờ AI gợi ý”.'],
    tips: ['Chưa bật tìm web thì nút cuối là “Nhờ AI gợi ý”, không tìm web.'],
    see: ['planner', 'settings'],
  },
  trips: {
    title: 'Kế hoạch',
    what: 'Lên kế hoạch đi chơi: nhờ AI lên tour, sắp thứ tự đi, tra giá vé tàu và xem thời tiết.',
    steps: ['Chưa biết đi đâu: mở “Gợi ý tour”.', 'Đã biết các nơi cần ghé trong ngày: mở “Thứ tự đi”.', 'Muốn tự lên lịch: bấm nút “Chuyến đi” ở góc dưới.'],
    tips: ['Chuyến đi khác với lượt ghé: lượt ghé là một lần đến một nơi, chuyến đi gom nhiều lượt ghé lại.'],
    see: ['tour', 'planner', 'rail', 'weather'],
  },
  'trips/:id': {
    title: 'Trong một chuyến đi',
    what: 'Lịch trình, nơi đã ghé, chi phí và nhật ký của một chuyến.',
    steps: [
      '“Lịch trình”: các mục theo giờ, có bản đồ và thời tiết. Đang đi mà trễ thì app dời giúp các mục sau.',
      '“Đã ghé”: những nơi thực sự đã đến, nối thành đường trên bản đồ.',
      '“Chi phí”: ghi khoản chi và so với ngân sách. Hoá đơn thì chụp cho AI đọc.',
      '“Nhật ký”: tổng kết, album và nhật ký chuyến đi do AI viết giúp.',
    ],
    tips: ['Bấm dấu tích ở một mục tham quan là app tự ghi lượt ghé.', 'Bấm “Sắp thứ tự đi” để app xếp lại các nơi trong ngày cho gần nhất hoặc rẻ nhất.'],
    see: ['trips', 'planner', 'diary'],
  },
  tour: {
    title: 'Gợi ý tour',
    what: 'AI lên lịch từng ngày cho chuyến một đến bảy ngày, dựa vào kết quả tìm web và thời tiết.',
    steps: ['Chọn ngày đi, số ngày, nơi xuất phát. Nơi đến bỏ trống thì AI chọn.', 'Ghi điều bạn thích và ngân sách.', 'Bấm “Lên tour” rồi chờ, thường mất một hai phút.', 'Ưng thì bấm “Lưu thành chuyến đi”.'],
    tips: ['Muốn tìm web thật thì thêm key Tavily hoặc Gemini trên Vercel.', 'Giờ tàu và giờ mở cửa là ước lượng, hãy kiểm tra lại trước khi đi.'],
    see: ['trips', 'weather', 'settings'],
  },
  planner: {
    title: 'Thứ tự đi',
    what: 'Đưa vào những nơi định ghé trong ngày, app tính nên đi nơi nào trước để nhanh nhất hoặc tốn ít tiền nhất.',
    steps: ['Bấm “Thêm điểm” cho từng nơi định ghé.', 'Chọn nơi xuất phát, giờ đi, và ưu tiên “Nhanh nhất” hay “Tốn ít tiền tàu nhất”.', 'Bấm “Sắp thứ tự tốt nhất”. Đường đi hiện trên bản đồ.', 'Bấm “Mở chỉ đường Google Maps” khi lên đường.'],
    tips: ['Đã khai báo vé tháng thì đoạn nằm trên vé tính 0 yên.', 'Thời gian và tiền tàu ở đây là ước tính theo quãng đường.'],
    see: ['rail', 'nearby', 'map'],
  },
  rail: {
    title: 'Tàu và vé tháng',
    what: 'Tra giá vé tàu và tìm cách đi trùng đoạn vé tháng để trả ít tiền nhất.',
    steps: ['Thêm key NAVITIME trên Vercel để có giá thật.', 'Bấm “Khai báo vé tháng”, nhập ga đầu và ga cuối.', 'Bấm “Chọn đúng tuyến trên vé”, app tự ghi tuyến và các ga.', 'Nhập nơi đi, nơi đến rồi bấm “Tìm cách đi rẻ nhất”.'],
    tips: ['Chưa bật NAVITIME thì giá do AI đọc từ kết quả tìm web nên có thể sai. Bấm “Xem giá trên Yahoo!乗換案内” để đối chiếu.', 'Bấm “Ghi vào chuyến đi” để đưa cách đi vào lịch trình.'],
    see: ['planner', 'trips', 'settings'],
  },
  weather: {
    title: 'Thời tiết',
    what: 'Xem các vùng định đi có mưa, có tuyết hay không.',
    steps: ['Chuyến sắp tới và tỉnh có nơi bạn muốn đi tự hiện ở đây.', 'Bấm “Thêm vùng” để xem tỉnh khác hoặc ngày khác.'],
    tips: ['Dự báo có cho 16 ngày tới. Ngày xa hơn thì app cho xem thời tiết cùng dịp ba năm trước.'],
    see: ['trips', 'tour'],
  },
  map: {
    title: 'Bản đồ',
    what: 'Mọi nơi đã đến và muốn đi trên bản đồ, kèm thứ tự đi đang xếp và bản đồ 47 tỉnh.',
    steps: ['Chọn “Đã đến” hoặc “Muốn đi” để lọc ghim.', 'Chạm một ghim để mở địa điểm.', 'Chạm một ô tỉnh ở phần dưới để xem bạn đã đi những đâu trong tỉnh.'],
    tips: ['Nơi chưa đặt vị trí thì không có ghim. Mở địa điểm, bấm sửa rồi “Đặt vị trí”.', 'Bản đồ chỉ dùng chữ Latinh. Nơi mới có tên chữ Hán thì bấm “Nhờ AI ghi romaji”.'],
    see: ['places', 'planner'],
  },
  diary: {
    title: 'Nhật ký',
    what: 'Viết nhật ký từng ngày và lưu món ngon, có AI viết và điền giúp.',
    steps: ['Bấm nút “Nhật ký” ở góc dưới, gõ vài ý.', 'Bấm “AI viết từ ghi chép ngày này” để app viết từ những nơi và món bạn đã ghi hôm đó, hoặc “Kể bằng giọng nói”.', 'Mở thẻ “Món ăn”, bấm nút “Món ăn”, chụp món rồi bấm “AI nhận ra món từ ảnh”.'],
    tips: ['Nhật ký của từng chuyến đi cũng hiện ở đây.', 'Bấm “Tổng kết” ở đầu trang để xem lại cả tháng hoặc cả năm.', 'Nghe nói có món ngon thì thêm món rồi đánh dấu “Mới chỉ muốn thử”.'],
    see: ['trips/:id', 'summary'],
  },
  summary: {
    title: 'Tổng kết',
    what: 'Xem lại một tháng hoặc một năm: đi những đâu, nơi nào đi nhiều lần, chi bao nhiêu.',
    steps: ['Chọn “Theo tháng” hoặc “Theo năm”.', 'Bấm “Nhờ AI viết lời tổng kết” nếu muốn có một đoạn văn để giữ lại.', 'Nếu có mục “Có vẻ bị nhập trùng” thì bấm “Gộp làm một”, hoặc “Là hai nơi khác nhau” để app không hỏi lại.'],
    tips: ['“Nơi đi nhiều lần” là bạn đã đến nhiều lần, khác với “Có vẻ bị nhập trùng” là một nơi bị ghi thành hai mục.', 'Gộp nhầm thì bấm “Hoàn tác” ngay sau đó.'],
    see: ['places', 'diary'],
  },
  ai: {
    title: 'Hỏi AI',
    what: 'Ra lệnh bằng lời thường hoặc gửi ảnh, trợ lý đọc dữ liệu của bạn và tự làm giúp.',
    steps: [
      'Lần đầu dùng, vào Cài đặt đăng nhập.',
      'Gõ yêu cầu, ví dụ ghi nơi đã đến, lên tour, sắp thứ tự đi, viết nhật ký.',
      'Bấm hình máy ảnh để gửi một hoặc nhiều ảnh goshuin, rồi gõ “thêm các chùa này”.',
      'Xem danh sách việc trợ lý đã làm. Sai thì bấm “Hoàn tác”.',
    ],
    tips: ['Muốn trợ lý tìm web thì thêm key Tavily hoặc Gemini trên Vercel.', 'Trợ lý có thể đọc sai chữ trong ảnh, nên xem lại tên chùa và ngày.'],
    see: ['settings', 'home'],
  },
  settings: {
    title: 'Cài đặt',
    what: 'Đăng nhập, xem dịch vụ nào đã có key, đặt vị trí nhà, đổi giao diện.',
    steps: ['Làm theo “Cách thêm key trên Vercel” để đặt mật khẩu và các key.', 'Nhập mật khẩu rồi bấm “Đăng nhập”.', 'Bấm “Thử” ở từng dịch vụ để chắc là key dùng được.', 'Đặt vị trí nhà để app tính khoảng cách và thứ tự đi từ nhà.'],
    tips: ['Key chỉ nằm trên Vercel, không lưu trên máy và không gửi về trình duyệt.'],
    see: ['ai', 'data'],
  },
  data: {
    title: 'Dữ liệu',
    what: 'Lưu mọi thứ trên Turso, sao lưu, khôi phục hoặc xoá dữ liệu của app.',
    steps: ['Có biến của Turso trên Vercel và đã đăng nhập thì mọi thứ tự lên Turso.', 'Máy thứ hai: đăng nhập là có đủ dữ liệu.', 'Muốn có thêm một bản riêng: bấm “Tạo bản sao lưu” và cất tệp ở nơi khác, như Drive hoặc iCloud.', 'Có tệp sao lưu thì bấm “Khôi phục từ tệp” để lấy lại dữ liệu.'],
    tips: ['Chưa bật Turso thì dữ liệu chỉ nằm trong trình duyệt của máy này, xoá dữ liệu trình duyệt là mất.', 'Mất mạng vẫn dùng được, có mạng lại thì app tự gửi lên Turso.', 'Ghi chép từ các mục đã bỏ (omikuji, omamori, sổ goshuincho, hành hương…) vẫn nằm trong bản sao lưu.'],
    see: ['settings'],
  },
};

/** Các mục trên trang Hướng dẫn, gom theo các thẻ của app. */
export const GUIDE_GROUPS = [
  { title: 'Đã đến', keys: ['home', 'places', 'places/:id', 'nearby', 'map'] },
  { title: 'Goshuin', keys: ['goshuin'] },
  { title: 'Kế hoạch', keys: ['trips', 'trips/:id', 'tour', 'planner', 'rail', 'weather'] },
  { title: 'Nhật ký', keys: ['diary', 'summary'] },
  { title: 'AI và ứng dụng', keys: ['ai', 'settings', 'data'] },
];

export const guideKey = (pattern) => (GUIDES[pattern] ? pattern : null);
