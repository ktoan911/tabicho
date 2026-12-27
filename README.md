# Tabichō 旅帳

Sổ tay du lịch Nhật Bản cá nhân: ghi lại nơi đã ghé, lên kế hoạch chuyến đi theo giờ, theo dõi chi phí và mục tiêu, và một khu riêng cho chùa, đền và goshuin.

Ứng dụng chạy hoàn toàn trong trình duyệt (PWA), không cần máy chủ, không cần tài khoản. Dữ liệu và ảnh nằm trên chính thiết bị của bạn.

## Dùng thử

1. Vào **Settings → Pages** của repo này, chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, rồi lưu.
2. Sau khoảng một phút, mở `https://<tên-tài-khoản>.github.io/tabicho/`.
3. Trên điện thoại: mở bằng Safari (iOS) hoặc Chrome (Android) rồi chọn **Thêm vào màn hình chính** để dùng như một ứng dụng và dùng được khi không có mạng.

GitHub Pages miễn phí chỉ áp dụng cho repo công khai. Repo công khai không làm lộ dữ liệu của bạn: mã nguồn không chứa dữ liệu cá nhân nào.

Chạy trên máy tính:

```bash
npm run serve        # http://localhost:8765
```

Lần đầu mở, vào **Khác → Dữ liệu → Nạp dữ liệu mẫu** để xem ứng dụng với vài địa điểm và chuyến đi mẫu (xoá được bằng một nút).

## Có gì trong ứng dụng

| Mục | Nội dung |
| --- | --- |
| Hướng dẫn | Nút dấu hỏi ở mọi màn hình mở cách dùng của mục đó; **Khác → Hướng dẫn sử dụng** gom tất cả |
| Trang chủ | Bản đồ 47 tỉnh, "Tôi đang ở đây", thêm từ ảnh, cấp độ và nhiệm vụ tuần, dịp sắp tới, cảnh báo ngân sách, ngày này năm xưa |
| Địa điểm | Danh sách và bản đồ, 14 loại, danh sách muốn đi, nhiều lượt ghé, ảnh, đánh giá, giá vé, giờ mở cửa, mùa đẹp, lọc theo miễn phí / đang mùa / hoàng hôn / cảnh đêm, so ảnh cùng một nơi qua các mùa, postcard |
| Chuyến đi | Năm tab cho mỗi chuyến: **Đã ghé**, **Lịch trình** theo giờ (giờ dự kiến và thực tế, cảnh báo đóng cửa và chuyến tàu cuối, phương án dự phòng, dời lịch khi trễ, thời tiết từng ngày), **Chuẩn bị** (checklist theo mẫu, vé và đặt chỗ kèm lịch nhắc), **Chi phí** (ngân sách, dự kiến và thực tế, chia tiền, so sánh cách di chuyển), **Kỷ niệm** (tổng kết, album, bản đồ hành trình, trình chiếu, video, postcard, nhật ký, kể bằng giọng nói) |
| Lịch | Ngày lễ Nhật, chuyến đi trên lịch, cuối tuần còn trống, tìm kỳ nghỉ dài theo số ngày phép, theo dõi ngày phép, thêm vào Google Calendar |
| Chùa đền | Goshuin, sổ goshuincho theo trang, omikuji, omamori, các tuyến hành hương, sách ảnh để in hoặc lưu PDF |
| Khám phá | Mục tiêu (47 tỉnh, 23 quận Tokyo, 27 di sản UNESCO, 100 lâu đài, 10 loại suối onsen, 5 đảo chính, thử thách tự đặt), cấp độ và EXP, chuỗi tuần, nhiệm vụ tuần, danh hiệu, bingo, passport, thẻ địa danh, bản đồ sương mù / mật độ / tầm với 30–120 phút / ảnh |
| Mùa và lễ hội | Lịch hoa, lá đỏ, lễ hội theo 8 vùng, nơi của bạn đang vào mùa, lễ hội đang theo dõi |
| Sổ tay | Nhật ký ẩm thực (đặc sản 47 tỉnh, món muốn thử, ba điểm đánh giá), tàu và ga (chuyến đã đi, quãng đường, tủ gửi đồ, chuyến cuối, vé tháng, địa điểm dọc một tuyến), sưu tập dấu và thẻ |
| Tiện ích | Thời tiết 7 ngày, bình minh và hoàng hôn, tìm nhà vệ sinh / ATM / cửa hàng tiện lợi / tủ gửi đồ quanh đây, vé ngày có lợi không, quy tắc ứng xử, liên hệ khẩn cấp |
| Nhìn lại | Thống kê, chi tiêu từng tháng, ngân sách tháng và năm, tổng kết năm, huy hiệu |

Tuyến hành hương có sẵn: Shikoku 88, Saigoku 33, Bandō 33, Chichibu 34, Tokyo Jissha, Yanaka Shichifukujin, Miyako Shichifukujin, Ichinomiya các xứ. Bạn có thể tự tạo tuyến riêng.

## Dữ liệu của bạn

- Mọi thứ lưu trong IndexedDB của trình duyệt trên thiết bị này. Không có đồng bộ giữa các thiết bị.
- Xoá dữ liệu trình duyệt, gỡ ứng dụng khỏi màn hình chính, hoặc (trên iOS) lâu ngày không mở có thể làm mất dữ liệu. Hãy vào **Khác → Dữ liệu → Sao lưu** định kỳ: ứng dụng xuất một tệp ZIP gồm toàn bộ dữ liệu và ảnh, khôi phục được trên máy khác.
- Xuất CSV (mở được bằng Excel) cho địa điểm, lượt ghé, sưu tập, chuyến đi, lịch trình, chi tiêu, món ăn, chuyến tàu.

## Tính năng AI (tuỳ chọn)

Ứng dụng gọi thẳng API của [DeepInfra](https://deepinfra.com) từ trình duyệt bằng khoá của chính bạn.

1. Tạo API key trong trang quản lý DeepInfra.
2. Trong ứng dụng: **Khác → Cài đặt → AI**, dán khoá, bấm **Kiểm tra kết nối**.

AI dùng để:

- **Trợ lý làm theo lệnh** (Khác → Trợ lý AI): gõ lệnh hoặc gửi tối đa 12 ảnh một lần. Gửi ảnh goshuin (một ảnh có thể có nhiều dấu) thì trợ lý đọc tên chùa, ngày viết rồi tự thêm địa điểm, lượt ghé và goshuin. Trợ lý thêm, sửa, xoá được hầu hết dữ liệu trong sổ: địa điểm, lượt ghé, sưu tập, sổ goshuincho, omikuji, omamori, lịch nhắc, chuyến đi (lịch trình, checklist, vé, khoản chi), món ăn, lễ hội, chuyến tàu, ga, mục tiêu, hành hương, lộ trình trong ngày và vài cài đặt. Mỗi lượt có nút **Hoàn tác** (tới khi đóng app); xoá thì luôn hỏi lại.
- **Hôm nay đi đâu?** Lập lịch trình theo thời gian rảnh, ngân sách, sở thích, thời tiết và những nơi bạn từng chấm điểm cao; có chế độ ưu tiên chỗ ít người biết và chuyến đi bất ngờ. Lưu được thành chuyến đi.
- Đọc chữ trên goshuin và omikuji, nhận diện địa điểm từ ảnh, dịch biển giới thiệu, đọc hoá đơn.
- Trích địa điểm từ một bài viết bạn dán vào, tìm nơi tương tự những nơi bạn thích.
- Viết nhật ký chuyến đi, chuyển lời kể thành chữ (Whisper), tổng kết năm, trả lời câu hỏi về dữ liệu của bạn.

Lưu ý:

- Khoá chỉ lưu trên thiết bị, không nằm trong repo và không nằm trong tệp sao lưu.
- Khi bạn bấm một nút AI, nội dung liên quan (ảnh bạn chọn, đoạn ghi âm, hoặc bản tóm tắt dữ liệu) được gửi tới DeepInfra. Không bấm thì không có gì được gửi.
- AI gợi ý từ kiến thức chung, không tra cứu giờ tàu hay giờ mở cửa. Hãy kiểm tra lại trước khi đi.
- Nếu trình duyệt chặn lời gọi (lỗi CORS), đổi **Địa chỉ API** trong cài đặt sang một proxy của riêng bạn.

Phần AI mới được kiểm thử với máy chủ giả lập; hãy bấm **Kiểm tra kết nối** để thử với khoá thật.

## Giới hạn nên biết

Ứng dụng không có máy chủ và không có nguồn dữ liệu trả phí, nên một số thứ là ước tính hoặc do bạn tự nhập:

- **Thời gian di chuyển** và vòng "tầm với" là ước tính theo đường chim bay, không phải giờ tàu thật. Nút **Mở Google Maps** cho ra chỉ đường thật.
- **Giờ tàu, chuyến cuối, gián đoạn giao thông**: không có nguồn trực tiếp. Bạn ghi giờ chuyến cuối cho ga gần nhà; nút tra cứu mở kết quả tìm kiếm.
- **Dự báo hoa nở, lá đỏ**: ứng dụng chỉ có khoảng thời gian thường gặp theo vùng (mỗi năm xê dịch một hai tuần) và nút tra dự báo của năm.
- **Mức độ đông** là ước đoán theo lịch (cuối tuần, ngày lễ, kỳ nghỉ dài, đúng mùa), không phải số liệu thật.
- **Google Calendar**: không đồng bộ hai chiều. Có nút thêm từng chuyến đi, lễ hội vào Google Calendar và xuất `.ics`.
- **Bản đồ hành trình** nối các điểm dừng theo thứ tự đã ghi, không phải vết GPS. Mạng lưới tàu cá nhân là đường thẳng giữa các ga.
- **Instagram, TikTok**: ứng dụng không tự mở được trang của họ. Hãy dán phần chữ của bài viết. Đường dẫn Google Maps đầy đủ thì đọc được ngay, đường dẫn rút gọn thì không.
- **Video tổng kết** ghi theo thời gian thật bằng trình duyệt (WebM hoặc MP4 tuỳ máy), tối đa 24 ảnh. Trình duyệt không hỗ trợ thì dùng trình chiếu.
- **Ngày lễ** tính theo luật hiện hành từ năm 2020. Xuân phân và thu phân tính bằng công thức thiên văn; lịch chính thức được công bố vào tháng 2 năm trước đó.
- Bản đồ 47 tỉnh là dạng ô lưới, không phải đường biên thật. Tiến độ theo thành phố chỉ có mẫu số cho 23 quận Tokyo.
- Tokyo Jissha, hai tuyến Shichifukujin và Ichinomiya chưa có toạ độ sẵn; bấm **Tìm vị trí** ở từng điểm.
- Web app không gửi được thông báo đẩy. Lịch nhắc hiện trong ứng dụng và xuất được `.ics`.
- Giờ mở cửa, giá vé, giờ nhận goshuin là do bạn tự nhập; hãy kiểm tra lại trước khi đi.

Dịch vụ ngoài chỉ được gọi khi bạn bấm: Nominatim (tìm địa chỉ), Open-Meteo (thời tiết), Overpass (tìm quanh đây), DeepInfra (AI). Các lời gọi này mới được kiểm thử với máy chủ giả lập.

## Phát triển

Không có bước build và không có thư viện phải cài: HTML, CSS và ES modules thuần.

```bash
npm test                 # unit test (node --test)
node tests/e2e/run.mjs   # 45 bước kiểm thử trên trình duyệt, cần Playwright và Chrome
npm run stamp            # cập nhật danh sách tệp offline trong sw.js
```

Sau khi sửa bất kỳ tệp nào trong `src/`, `css/`, `assets/`, `vendor/` hay `index.html`, hãy chạy `npm run stamp` trước khi commit. `npm test` sẽ báo lỗi nếu quên, vì khi đó người đã cài ứng dụng không nhận được tệp mới lúc offline.

```
index.html            khung trang
css/app.css           toàn bộ giao diện
src/main.js           điều hướng
src/store.js, db.js   lưu trữ (IndexedDB)
src/lib/              logic thuần, có unit test
src/ui/               các màn hình
src/data/             47 tỉnh, tuyến hành hương, di sản UNESCO, 23 quận Tokyo
sw.js                 chạy offline
```

## Nguồn và giấy phép

- Bản đồ: [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause), ô bản đồ © người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright) và [Cơ quan Thông tin Địa không gian Nhật Bản (GSI)](https://maps.gsi.go.jp/development/ichiran.html).
- Tra cứu địa chỉ: [Nominatim](https://nominatim.org); tìm quanh đây: [Overpass API](https://overpass-api.de) (dữ liệu OpenStreetMap, ODbL).
- Thời tiết: [Open-Meteo](https://open-meteo.com) (miễn phí cho mục đích phi thương mại).
- Phông chữ: Be Vietnam Pro (SIL Open Font License 1.1).
- Danh sách và toạ độ các tuyến hành hương: tổng hợp từ Wikipedia tiếng Anh (CC BY-SA 4.0).
- Di sản thế giới ở Nhật: 27 di sản tính đến tháng 12/2026, theo danh sách của Cục Văn hoá Nhật Bản.
