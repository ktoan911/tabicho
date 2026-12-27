// Hướng dẫn cho từng mục. Khoá là mẫu đường dẫn trong ROUTES (src/main.js).
// Chữ trong ngoặc kép “…” là tên nút hoặc nhãn có thật trên màn hình; tests/guides.test.js kiểm tra điều đó.
//
// what:  mục này để làm gì (một câu, cũng hiện ở đầu màn hình trong lần mở đầu tiên)
// steps: làm lần lượt thế nào
// tips:  điều dễ nhầm hoặc hay bị bỏ qua
// see:   mục liên quan

export const GUIDES = {
  home: {
    title: 'Trang chủ',
    what: 'Nơi ghi nhanh và xem những gì sắp tới. Các mục chi tiết nằm ở thanh dưới cùng.',
    steps: [
      'Đang đứng ở một nơi: bấm “Tôi đang ở đây” để ghi lượt ghé bằng GPS.',
      'Đã chụp ảnh: bấm “Thêm từ ảnh”, app lấy ngày và vị trí có sẵn trong ảnh.',
      'Vừa nhận dấu ở chùa, đền: bấm “Thêm goshuin”.',
      'Nơi chưa đi hoặc đã đi từ lâu: bấm nút “Địa điểm” ở góc dưới.',
    ],
    tips: ['Bản đồ ô vuông là 47 tỉnh, càng đậm là đi càng nhiều nơi. Chạm một ô để xem tỉnh đó.', 'Thanh trên cùng mở trợ lý AI: gõ lệnh bằng lời thường, app tự ghi giúp.'],
    see: ['guide', 'ai'],
  },
  places: {
    title: 'Địa điểm',
    what: 'Danh sách mọi nơi bạn đã đến và muốn đến, không chỉ chùa đền.',
    steps: [
      'Bấm nút “Địa điểm” ở góc dưới, nhập tên rồi lưu. Các ô còn lại để trống cũng được.',
      'Chọn “Đã đến” hoặc “Muốn đi” để lọc danh sách.',
      'Bấm biểu tượng bản đồ để xem các nơi trên bản đồ thay cho danh sách.',
    ],
    tips: ['Mỗi nơi chỉ cần tạo một lần. Lần sau quay lại thì mở nơi đó và ghi thêm lượt ghé.'],
    see: ['places/:id', 'trips', 'prefectures'],
  },
  'places/:id': {
    title: 'Chi tiết một địa điểm',
    what: 'Mọi thứ về một nơi: thông tin, các lần ghé, ảnh và goshuin.',
    steps: [
      'Bấm “Đã đến hôm nay” để ghi ngay một lượt ghé, hoặc “Ghi ngày khác” nếu bạn đi hôm khác.',
      'Trong lượt ghé, thêm ảnh, chi phí, người đi cùng và ghi chú.',
      'Bấm hình bút chì ở góc trên để sửa thông tin hoặc xoá địa điểm.',
      'Bấm “Dẫn đường” để mở Google Maps.',
    ],
    tips: ['Muốn quay lại nơi đã đi thì đưa vào danh sách muốn đi lại, nơi đó sẽ hiện trong Gợi ý gần đây.'],
    see: ['places', 'nearby', 'temple/goshuin'],
  },
  trips: {
    title: 'Chuyến đi',
    what: 'Gom nhiều nơi đã ghé hoặc sắp ghé vào một chuyến, có lịch trình và chi phí riêng.',
    steps: [
      'Bấm nút “Chuyến đi” ở góc dưới, đặt tên và chọn ngày.',
      'Mở chuyến vừa tạo để lên lịch, chuẩn bị đồ và ghi chi tiêu.',
    ],
    tips: ['Chuyến đi khác với lượt ghé: lượt ghé là một lần đến một nơi, chuyến đi gom nhiều lượt ghé lại.', 'Chỉ đi trong một ngày và muốn biết nên ghé nơi nào trước thì dùng “Xếp lộ trình một ngày”.'],
    see: ['trips/:id', 'planner', 'calendar'],
  },
  'trips/:id': {
    title: 'Trong một chuyến đi',
    what: 'Năm thẻ, mỗi thẻ một việc: nơi đã ghé, lịch trình, chuẩn bị, chi phí, kỷ niệm.',
    steps: [
      '“Lịch trình”: lên kế hoạch theo giờ trước khi đi. Đang đi mà trễ thì app dời giúp các mục sau.',
      '“Chuẩn bị”: danh sách đồ cần mang, vé và chỗ đã đặt.',
      '“Đã ghé”: những nơi thực sự đã đến trong chuyến.',
      '“Chi phí”: ghi khoản chi, so với ngân sách và chia tiền cho nhóm.',
      '“Kỷ niệm”: album, trình chiếu, video và nhật ký sau khi về.',
    ],
    tips: ['Không cần dùng hết. Đi chơi đơn giản thì chỉ cần “Đã ghé” là đủ.', 'Biểu tượng chia sẻ ở góc trên gửi cả chuyến cho bạn bè.'],
    see: ['trips', 'stats'],
  },
  temple: {
    title: 'Chùa đền',
    what: 'Góc riêng cho người đi chùa, đền: goshuin, hành hương, quẻ và bùa.',
    steps: [
      'Goshuin: ảnh từng dấu bạn đã nhận.',
      'Sổ goshuincho: cuốn sổ giấy của bạn, dấu nào nằm ở trang nào.',
      'Hành hương: các tuyến như Shikoku 88, theo dõi đã đi được bao nhiêu điểm.',
      'Omikuji là quẻ đã rút, Omamori là bùa đang giữ, Lịch nhắc là những ngày cần nhớ.',
    ],
    tips: ['Mới bắt đầu thì chỉ cần phần Goshuin. Các phần khác thêm sau cũng được.'],
    see: ['temple/goshuin', 'temple/books', 'temple/routes'],
  },
  'temple/goshuin': {
    title: 'Goshuin',
    what: 'Bộ sưu tập ảnh các dấu goshuin, tìm được theo năm, theo sổ và theo nơi nhận.',
    steps: [
      'Bấm nút “Goshuin” ở góc dưới và chụp hoặc chọn ảnh dấu.',
      'Chọn chùa hoặc đền đã nhận. Chưa có trong danh sách thì tạo mới ngay tại đó.',
      'Điền ngày nhận rồi lưu. Có bật AI thì bấm “Đọc goshuin từ ảnh bằng AI” để app điền hộ.',
    ],
    tips: ['Có nhiều dấu cần nhập thì vào Trợ lý AI, gửi tối đa 12 ảnh một lần và viết “thêm các chùa này”.'],
    see: ['ai', 'temple/books'],
  },
  'temple/books': {
    title: 'Sổ goshuincho',
    what: 'Bản sao của cuốn sổ giấy, để biết dấu nào ở trang nào và còn bao nhiêu trang trống.',
    steps: ['Bấm “Sổ mới”, đặt tên và nhập số trang.', 'Mở sổ, chạm một trang trống để thêm goshuin vào đúng trang đó.'],
    tips: ['Chưa tạo sổ vẫn lưu được goshuin, rồi gắn dấu vào sổ sau.'],
    see: ['temple/goshuin'],
  },
  'temple/books/:id': {
    title: 'Một cuốn sổ',
    what: 'Từng ô là một trang trong sổ giấy của bạn.',
    steps: ['Chạm một trang trống để thêm goshuin vào trang đó.', 'Chạm một trang đã có dấu để xem lại.', 'Bấm hình bút chì để đổi tên sổ hoặc số trang.'],
    see: ['temple/books', 'temple/goshuin'],
  },
  'temple/routes': {
    title: 'Hành hương',
    what: 'Các tuyến hành hương có sẵn. Mỗi tuyến là một danh sách chùa, đền cần ghé đủ.',
    steps: ['Chọn một tuyến để xem các điểm.', 'Đi tới điểm nào thì mở điểm đó và ghi nhận, thanh tiến độ sẽ tăng.', 'Bấm “Tuyến riêng” nếu muốn tự lập danh sách.'],
    tips: ['Không cần đi theo thứ tự hay đi liền một lần.'],
    see: ['temple/routes/:id', 'nearby'],
  },
  'temple/routes/:id': {
    title: 'Một tuyến hành hương',
    what: 'Danh sách các điểm trên tuyến và những điểm bạn đã đi.',
    steps: ['Chạm một điểm rồi bấm “Ghi nhận” khi đã đến.', 'Chọn “Chưa đi” để chỉ xem những điểm còn thiếu.', 'Bấm biểu tượng bản đồ để xem cả tuyến trên bản đồ.'],
    tips: ['Điểm nào ghi “chưa có vị trí” thì mở ra và bấm “Tìm vị trí”.'],
    see: ['temple/routes', 'planner'],
  },
  'temple/fortunes': {
    title: 'Omikuji',
    what: 'Lưu những quẻ đã rút, để xem lại và so với năm trước.',
    steps: ['Bấm “Quẻ mới”, chọn kết quả như đại cát hay tiểu cát, thêm ảnh nếu có.', 'Dán hoặc chụp chữ trên quẻ rồi nhờ AI giải nghĩa sang tiếng Việt (cần bật AI).'],
    see: ['temple'],
  },
  'temple/charms': {
    title: 'Omamori',
    what: 'Bùa hộ mệnh đang giữ và ngày nên mang trả lại chùa, đền.',
    steps: ['Bấm nút “Omamori” ở góc dưới, chọn nơi nhận và ngày nhận.', 'App nhắc khi sắp đến ngày trả. Trả xong thì đánh dấu “Đã trả”.'],
    tips: ['Thông lệ là trả sau khoảng một năm.'],
    see: ['temple/reminders'],
  },
  'temple/reminders': {
    title: 'Lịch nhắc',
    what: 'Những dịp cần nhớ: goshuin bản giới hạn, ngày hội, ngày trả bùa.',
    steps: ['Bấm nút “Lịch nhắc” ở góc dưới, đặt tên và khoảng ngày.', 'Dịp sắp tới sẽ hiện ở Trang chủ.'],
    tips: ['App không gửi được thông báo khi đang đóng. Bấm “Xuất ra lịch của điện thoại (.ics)” để điện thoại nhắc bạn.'],
    see: ['temple/charms', 'seasons'],
  },
  more: {
    title: 'Khác',
    what: 'Các công cụ thêm, xếp theo lúc bạn cần: trước khi đi, đang đi, và sau khi về.',
    steps: ['Chưa quen thì bỏ qua mục này, chỉ dùng bốn mục đầu ở thanh dưới là đủ.', 'Cần gì thì tìm theo nhóm. Mỗi mục đều có nút dấu hỏi ở góc trên để xem cách dùng.'],
    see: ['guide', 'data', 'settings'],
  },
  today: {
    title: 'Hôm nay đi đâu?',
    what: 'AI lập giúp một lịch đi chơi cho hôm nay hoặc ngày bạn chọn.',
    steps: ['Chọn nơi xuất phát, thời gian rảnh và ngân sách.', 'Nhờ AI lập lịch rồi xem kết quả.', 'Thích thì bấm “Lưu thành chuyến đi”.'],
    tips: ['Cần nhập API key trong Cài đặt trước.', 'AI không biết giờ tàu và giờ mở cửa thật. Hãy kiểm tra lại trước khi đi.'],
    see: ['planner', 'nearby', 'settings'],
  },
  nearby: {
    title: 'Gợi ý gần đây',
    what: 'Tìm trong danh sách của bạn những nơi chưa đi ở gần một điểm.',
    steps: ['Chọn tâm: “Vị trí hiện tại” hoặc “Quanh một địa điểm”.', 'Chọn bán kính.', 'Bấm nút “Lộ trình” bên cạnh nơi muốn ghé để đưa vào lộ trình trong ngày.'],
    tips: ['Mục này chỉ tìm nơi bạn đã đánh dấu muốn đi và các điểm hành hương. Muốn gợi ý nơi mới thì bấm “Nhờ AI gợi ý điểm đến”.'],
    see: ['planner', 'places', 'today'],
  },
  planner: {
    title: 'Xếp lộ trình một ngày',
    what: 'Bạn đưa vào những nơi định ghé trong một ngày, app tính nên đi nơi nào trước.',
    steps: ['Bấm “Thêm điểm” cho từng nơi định ghé.', 'Chọn nơi xuất phát, giờ đi và cách di chuyển.', 'Bấm “Sắp thứ tự tốt nhất”.', 'Bấm “Mở chỉ đường Google Maps” khi lên đường.'],
    tips: ['Thời gian di chuyển là ước tính, không phải giờ tàu thật.', 'Đi nhiều ngày thì dùng thẻ Lịch trình trong Chuyến đi.'],
    see: ['nearby', 'trips'],
  },
  calendar: {
    title: 'Lịch và ngày lễ Nhật',
    what: 'Xem ngày lễ, cuối tuần còn trống và tìm kỳ nghỉ dài để đi chơi.',
    steps: ['Chạm một ngày, rồi bấm “Lên chuyến đi từ ngày này” để tạo chuyến.', 'Ở phần “Tìm kỳ nghỉ dài”, chọn số ngày phép muốn dùng, app chỉ ra những đợt nghỉ được nhiều nhất.'],
    see: ['trips', 'seasons'],
  },
  seasons: {
    title: 'Mùa và lễ hội',
    what: 'Biết tháng này vùng nào có hoa, lá đỏ hay lễ hội.',
    steps: ['Chọn vùng ở đầu trang.', 'Bấm kính lúp để tra dự báo năm nay, bấm hình lịch để tạo lịch nhắc.', 'Bấm “Chọn từ lễ hội lớn” để theo dõi lễ hội bạn muốn xem.'],
    tips: ['Khoảng thời gian là mức thường gặp, mỗi năm có thể lệch một hai tuần.'],
    see: ['calendar', 'temple/reminders'],
  },
  tools: {
    title: 'Tiện ích khi đi chơi',
    what: 'Những thứ cần ngay khi đang ở ngoài: thời tiết, nhà vệ sinh, ATM, số khẩn cấp.',
    steps: ['Bấm “Vị trí hiện tại” để xem thời tiết và giờ mặt trời lặn.', 'Ở phần “Tìm quanh đây”, chọn thứ cần tìm.', 'Kéo xuống để xem quy tắc ứng xử và số khẩn cấp.'],
    tips: ['Phần “Vé ngày có lợi không?” tính giúp xem mua vé ngày có rẻ hơn mua lẻ không.'],
    see: ['nearby', 'rail'],
  },
  journey: {
    title: 'Hành trình khám phá',
    what: 'Phần chơi cho vui: đi nhiều thì lên cấp. App tự tính từ những gì bạn đã ghi.',
    steps: ['“Cấp độ”: điểm kinh nghiệm và nhiệm vụ trong tuần.', '“Bingo”: 25 ô thử thách, tự mở khi bạn đi đúng loại nơi.', '“Passport”: con dấu cho từng tỉnh đã đến.', '“Thẻ địa danh”: mỗi nơi đã ghé là một tấm thẻ.'],
    tips: ['Không cần nhập gì ở đây.'],
    see: ['goals', 'badges'],
  },
  goals: {
    title: 'Mục tiêu',
    what: 'Theo dõi những bộ địa danh nổi tiếng và mục tiêu bạn tự đặt.',
    steps: ['Mở một bộ như 100 lâu đài để đánh dấu những nơi đã đến.', 'Bấm “Thêm mục tiêu” để đặt thử thách riêng, ví dụ số ngày đi chơi trong năm.'],
    see: ['journey', 'prefectures'],
  },
  explore: {
    title: 'Bản đồ khám phá',
    what: 'Bốn cách nhìn bản đồ từ những nơi bạn đã đến.',
    steps: ['“Sương mù”: vùng chưa đến bị che, đi tới đâu sáng tới đó.', '“Mật độ”: nơi nào bạn đến nhiều nhất.', '“Tầm với”: từ nhà đi được tới đâu trong 30 đến 120 phút.', '“Ảnh”: ảnh của bạn đặt trên bản đồ.'],
    tips: ['“Tầm với” cần đặt nhà trong Cài đặt trước. Nơi chưa có vị trí sẽ không hiện trên bản đồ.'],
    see: ['prefectures', 'settings'],
  },
  prefectures: {
    title: 'Bản đồ 47 tỉnh',
    what: 'Xem đã đi được bao nhiêu tỉnh và còn thiếu tỉnh nào.',
    steps: ['Chạm một ô để xem những nơi đã đến ở tỉnh đó.', 'Tỉnh từng đến trước khi dùng app thì mở ô đó và tự đánh dấu là đã đến.'],
    see: ['explore', 'stats'],
  },
  food: {
    title: 'Nhật ký ẩm thực',
    what: 'Ghi món đã ăn, món muốn thử và đặc sản từng tỉnh.',
    steps: ['Bấm nút “Món ăn” ở góc dưới, nhập tên món và chấm điểm.', 'Thẻ “Muốn thử” là danh sách để dành cho lần sau.', 'Thẻ “Đặc sản 47 tỉnh” gợi ý món nên thử theo từng tỉnh.'],
    see: ['places', 'prefectures'],
  },
  rail: {
    title: 'Tàu và ga',
    what: 'Dành cho người thích đi tàu: ghi chuyến đã đi và những điều cần nhớ ở từng ga.',
    steps: ['“Chuyến đã đi”: bấm nút “Chuyến tàu” để ghi ga đi và ga đến.', '“Ga của tôi”: ghi chỗ có tủ gửi đồ và giờ chuyến cuối.', '“Mạng lưới”: các đoạn đã đi vẽ trên bản đồ.', '“Vé tháng”: tìm nơi đi chơi không tốn thêm tiền tàu.'],
    tips: ['App không có giờ tàu trực tiếp. Hãy tra bằng Google Maps.'],
    see: ['tools'],
  },
  collections: {
    title: 'Sưu tập khác',
    what: 'Các loại dấu và thẻ không phải goshuin: dấu lâu đài, dấu nhà ga, manhole card.',
    steps: ['Bấm nút “Thêm” ở góc dưới, chọn loại, nơi nhận và ảnh.', 'Không thấy loại cần tìm thì bấm “Loại mới”.'],
    tips: ['Goshuin nằm riêng trong mục Chùa đền.'],
    see: ['temple/goshuin'],
  },
  ai: {
    title: 'Trợ lý AI',
    what: 'Nói bằng lời thường, trợ lý ghi vào sổ giúp bạn.',
    steps: ['Lần đầu: vào Cài đặt và dán API key DeepInfra.', 'Gõ lệnh, ví dụ: hôm qua tôi đi 浅草寺, ghi lại giúp tôi.', 'Hoặc bấm hình máy ảnh, chọn tối đa 12 ảnh goshuin và viết “thêm các chùa này”.', 'Xem lại thẻ kết quả. Sai thì bấm “Hoàn tác”.'],
    tips: ['Trợ lý thêm và sửa ngay không cần hỏi, còn xoá thì luôn hỏi trước.', 'Chữ thư pháp khó đọc nên hãy đối chiếu tên chùa với ảnh.'],
    see: ['ai-tools', 'settings'],
  },
  'ai-tools': {
    title: 'Công cụ AI',
    what: 'Ba việc AI làm riêng: dịch biển, lấy địa điểm từ bài viết và tìm nơi tương tự.',
    steps: ['“Dịch biển giới thiệu”: chụp tấm biển, nhận bản dịch tiếng Việt.', '“Trích địa điểm từ bài viết hoặc đường dẫn”: dán phần chữ của bài viết, app lọc ra tên các nơi.', '“Tìm nơi giống những nơi bạn thích”: gợi ý theo những nơi bạn chấm điểm cao.'],
    tips: ['Cần nhập API key trong Cài đặt trước.'],
    see: ['ai', 'settings'],
  },
  stats: {
    title: 'Thống kê và ngân sách',
    what: 'Con số về các nơi đã đi và số tiền đã chi.',
    steps: ['Chọn năm ở đầu trang để xem riêng từng năm.', 'Đặt ngân sách tháng hoặc năm, app báo ở Trang chủ khi gần hết.'],
    tips: ['Số liệu tự tính từ lượt ghé, goshuin và khoản chi. Không cần nhập gì thêm.'],
    see: ['review', 'trips'],
  },
  review: {
    title: 'Tổng kết năm',
    what: 'Một năm đi chơi gói trong một trang, để xem lại hoặc gửi bạn bè.',
    steps: ['Chọn năm ở góc trên.', 'Bấm “Chép để chia sẻ” để lấy phần chữ.'],
    see: ['stats', 'badges'],
  },
  badges: {
    title: 'Huy hiệu',
    what: 'Phần thưởng nhỏ khi đạt một mốc. App tự trao, bạn không cần làm gì.',
    steps: ['Huy hiệu màu vàng là đã đạt.', 'Huy hiệu xám cho biết còn thiếu bao nhiêu.'],
    see: ['journey', 'goals'],
  },
  data: {
    title: 'Dữ liệu',
    what: 'Sao lưu để không mất dữ liệu, và chuyển sang máy khác.',
    steps: ['Bấm “Tạo bản sao lưu” và cất tệp ZIP vào nơi an toàn như Google Drive hoặc iCloud.', 'Sang máy mới: mở app, vào mục này và khôi phục từ tệp đó.'],
    tips: ['Mọi thứ chỉ nằm trên máy này. Gỡ app hoặc xoá dữ liệu trình duyệt là mất, nên hãy sao lưu mỗi tháng.', 'Muốn xem thử app thì bấm “Nạp dữ liệu mẫu”, sau đó xoá riêng phần mẫu được.'],
    see: ['settings'],
  },
  settings: {
    title: 'Cài đặt',
    what: 'Chỉnh giao diện sáng tối, đặt nhà và bật AI.',
    steps: ['Đặt nhà hoặc điểm xuất phát để app tính khoảng cách.', 'Muốn dùng AI: tạo API key trên trang DeepInfra, dán vào ô API key rồi bấm “Lưu”.', 'Bấm “Kiểm tra kết nối” để chắc là key dùng được.'],
    tips: ['Không dùng AI thì bỏ qua phần đó, các mục khác vẫn chạy bình thường.'],
    see: ['ai', 'data'],
  },
};

/** Thứ tự và cách gom nhóm trên trang Hướng dẫn. */
export const GUIDE_GROUPS = [
  { title: 'Bốn mục chính', keys: ['home', 'places', 'places/:id', 'trips', 'trips/:id', 'temple'] },
  { title: 'Trong mục Chùa đền', keys: ['temple/goshuin', 'temple/books', 'temple/books/:id', 'temple/routes', 'temple/routes/:id', 'temple/fortunes', 'temple/charms', 'temple/reminders'] },
  { title: 'Trước khi đi', keys: ['today', 'nearby', 'planner', 'calendar', 'seasons'] },
  { title: 'Đang đi', keys: ['tools', 'food', 'rail', 'collections'] },
  { title: 'Xem lại và khám phá', keys: ['prefectures', 'explore', 'stats', 'review', 'goals', 'journey', 'badges'] },
  { title: 'AI và ứng dụng', keys: ['ai', 'ai-tools', 'data', 'settings', 'more'] },
];

/** Mẫu đường dẫn của màn hình ứng với một mẫu route, vd. 'review/:year' dùng chung hướng dẫn với 'review'. */
export const guideKey = (pattern) => (GUIDES[pattern] ? pattern : pattern === 'review/:year' ? 'review' : null);
