# Tabichō 旅帳

Sổ tay du lịch Nhật Bản cá nhân: ghi lại nơi đã ghé, lên kế hoạch chuyến đi, và một khu riêng cho chùa, đền và goshuin.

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

Lần đầu mở, vào **Khác → Dữ liệu → Nạp dữ liệu mẫu** để xem ứng dụng với vài địa điểm mẫu (xoá được bằng một nút).

## Có gì trong ứng dụng

| Mục | Nội dung |
| --- | --- |
| Trang chủ | "Tôi đang ở đây" để ghi nhanh, thêm từ ảnh (đọc ngày giờ và toạ độ trong ảnh), ngày này năm xưa, lịch nhắc sắp tới |
| Địa điểm | Danh sách và bản đồ, 14 loại địa điểm, danh sách muốn đi, nhiều lượt ghé cho một nơi, ảnh, đánh giá, giờ mở cửa, tìm kiếm không dấu / romaji / kana / kanji |
| Chuyến đi | Gom lượt ghé thành chuyến, chi phí, chia sẻ dạng văn bản hoặc trang HTML, lên lộ trình trong ngày có cảnh báo giờ đóng cửa và sắp thứ tự tối ưu, gợi ý nơi gần đây |
| Chùa đền | Bộ sưu tập goshuin, sổ goshuincho theo trang, omikuji, omamori (nhắc hoàn trả sau một năm), các tuyến hành hương, sách ảnh để in hoặc lưu PDF |
| Khác | Thống kê, bản đồ 47 tỉnh, huy hiệu, tổng kết năm, bộ sưu tập khác (dấu lâu đài, dấu ga, michi-no-eki, thẻ manhole, thẻ đập), trợ lý AI, sao lưu |

Tuyến hành hương có sẵn: Shikoku 88, Saigoku 33, Bandō 33, Chichibu 34, Tokyo Jissha, Yanaka Shichifukujin, Miyako Shichifukujin, Ichinomiya các xứ. Bạn có thể tự tạo tuyến riêng.

## Dữ liệu của bạn

- Mọi thứ lưu trong IndexedDB của trình duyệt trên thiết bị này. Không có đồng bộ giữa các thiết bị.
- Xoá dữ liệu trình duyệt, gỡ ứng dụng khỏi màn hình chính, hoặc (trên iOS) lâu ngày không mở có thể làm mất dữ liệu. Hãy vào **Khác → Dữ liệu → Sao lưu** định kỳ: ứng dụng xuất một tệp ZIP gồm toàn bộ dữ liệu và ảnh, khôi phục được trên máy khác.
- Xuất CSV (mở được bằng Excel) cho địa điểm, lượt ghé, goshuin, chi phí.

## Tính năng AI (tuỳ chọn)

Ứng dụng gọi thẳng API của [DeepInfra](https://deepinfra.com) từ trình duyệt bằng khoá của chính bạn.

1. Tạo API key trong trang quản lý DeepInfra.
2. Trong ứng dụng: **Khác → Cài đặt → AI**, dán khoá, bấm **Kiểm tra kết nối**.

AI dùng để: đọc chữ trên goshuin và omikuji từ ảnh, nhận diện địa điểm từ ảnh, điền thông tin địa điểm, đọc hoá đơn, gợi ý nơi đi tiếp, viết nhật ký chuyến đi, tổng kết năm, và trả lời câu hỏi về dữ liệu của bạn.

- Khoá chỉ lưu trên thiết bị, không nằm trong repo và không nằm trong tệp sao lưu.
- Khi bạn bấm một nút AI, nội dung liên quan (ảnh bạn chọn, hoặc bản tóm tắt dữ liệu) được gửi tới DeepInfra. Không bấm thì không có gì được gửi.
- Nếu trình duyệt chặn lời gọi (lỗi CORS), đổi **Địa chỉ API** trong cài đặt sang một proxy của riêng bạn.

Phần AI mới được kiểm thử với máy chủ giả lập; hãy bấm **Kiểm tra kết nối** để thử với khoá thật.

## Giới hạn nên biết

- Thời gian di chuyển trong phần lộ trình là ước tính theo đường chim bay, không phải giờ tàu thật. Nút **Mở Google Maps** cho ra chỉ đường thật.
- Bản đồ 47 tỉnh là dạng ô lưới, không phải đường biên thật.
- Tokyo Jissha, hai tuyến Shichifukujin và Ichinomiya chưa có toạ độ sẵn; bấm **Tìm vị trí** ở từng điểm để ứng dụng tra giúp.
- Web app không gửi được thông báo đẩy. Lịch nhắc hiện trong ứng dụng và xuất được tệp `.ics` để thêm vào lịch của điện thoại.
- Giờ mở cửa, giờ nhận goshuin và lệ phí là do bạn tự nhập; hãy kiểm tra lại trước khi đi.

## Phát triển

Không có bước build và không có thư viện phải cài: HTML, CSS và ES modules thuần.

```bash
npm test                 # unit test (node --test)
node tests/e2e/run.mjs   # kiểm thử trên trình duyệt, cần Playwright và Chrome
npm run stamp            # cập nhật danh sách tệp offline trong sw.js
```

Sau khi sửa bất kỳ tệp nào trong `src/`, `css/`, `assets/`, `vendor/` hay `index.html`, hãy chạy `npm run stamp` trước khi commit. Nếu quên, người đã cài ứng dụng sẽ tiếp tục thấy bản cũ.

```
index.html            khung trang
css/app.css           toàn bộ giao diện
src/main.js           điều hướng
src/store.js, db.js   lưu trữ (IndexedDB)
src/lib/              logic thuần, có unit test
src/ui/               các màn hình
src/data/             47 tỉnh, các tuyến hành hương
sw.js                 chạy offline
```

## Nguồn và giấy phép

- Bản đồ: [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause), ô bản đồ © người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright) và [Cơ quan Thông tin Địa không gian Nhật Bản (GSI)](https://maps.gsi.go.jp/development/ichiran.html).
- Tra cứu địa chỉ: [Nominatim](https://nominatim.org) (dữ liệu OpenStreetMap, ODbL). Chỉ gọi khi bạn bấm tìm.
- Phông chữ: Be Vietnam Pro (SIL Open Font License 1.1).
- Danh sách và toạ độ các tuyến hành hương: tổng hợp từ Wikipedia tiếng Anh (CC BY-SA 4.0).
