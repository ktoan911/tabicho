# Tabichō 旅帳

Sổ tay du lịch Nhật Bản cá nhân: ghi lại nơi đã đến kèm ảnh và goshuin, nhờ AI lên tour, tìm thứ tự đi và cách đi tàu rẻ nhất, viết nhật ký, tổng kết từng tháng và từng năm.

Ứng dụng chạy hoàn toàn trong trình duyệt (PWA), không cần máy chủ, không cần tài khoản. Dữ liệu và ảnh nằm trên chính thiết bị của bạn.

## Dùng thử

1. Vào **Settings → Pages** của repo này, chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, rồi lưu.
2. Sau khoảng một phút, mở `https://<tên-tài-khoản>.github.io/tabicho/`.
3. Trên điện thoại: mở bằng Safari (iOS) hoặc Chrome (Android) rồi chọn **Thêm vào màn hình chính** để dùng như một ứng dụng và dùng được khi không có mạng.

GitHub Pages miễn phí chỉ áp dụng cho repo công khai. Repo công khai không làm lộ dữ liệu của bạn: mã nguồn không chứa dữ liệu cá nhân nào.

Chạy trên máy tính:

```bash
npm run serve        # http://localhost:8080
```

Lần đầu mở, bấm **Xem thử với dữ liệu mẫu** để xem ứng dụng với vài địa điểm và chuyến đi mẫu (xoá được bằng một nút trong **Cài đặt → Dữ liệu**).

## Năm mục của ứng dụng

| Mục | Làm gì |
| --- | --- |
| **Đã đến** | Ghi nơi vừa đến bằng vị trí hiện tại, bằng ảnh hoặc bằng goshuin; gợi ý nơi chưa đi ở gần đó để đi tiếp |
| **Kế hoạch** | AI lên tour một đến bảy ngày dựa vào kết quả tìm Google và thời tiết; sắp thứ tự đi trong ngày nhanh nhất hoặc rẻ nhất; tra giá vé tàu và cách đi trùng đoạn vé tháng (定期券); dự báo mưa, tuyết các vùng định đi; lịch trình và chi phí từng chuyến |
| **Bản đồ** | Nơi đã đến, muốn đi, thứ tự đi đang xếp, và bản đồ ô 47 tỉnh |
| **Nhật ký** | Nhật ký từng ngày và món ngon; AI viết từ ghi chép có sẵn, sửa câu chữ, nhận ra món từ ảnh, chuyển lời kể thành chữ |
| **Tổng kết** | Theo tháng hoặc năm: nơi đã đến, nơi đi nhiều lần, chi tiêu, ngân sách; phát hiện nơi bị nhập trùng và gộp lại |

**Trợ lý AI** (biểu tượng ngôi sao trên các màn hình chính) đọc được mọi dữ liệu trong sổ và tự làm theo lời bạn: thêm, sửa, xoá, gộp nơi trùng, lên chuyến đi, viết nhật ký, xếp thứ tự đi, tìm Google, tra vé tàu, xem thời tiết. Gửi được tối đa 12 ảnh một lần, kể cả một ảnh có nhiều dấu goshuin. Mỗi lượt có nút **Hoàn tác**; xoá thì luôn hỏi lại.

Nút dấu hỏi ở mỗi màn hình mở cách dùng của mục đó.

## Hai key cần nhập

Cả hai nhập trong **Cài đặt**, chỉ lưu trên thiết bị, không nằm trong repo và không nằm trong tệp sao lưu.

1. **DeepInfra** (bắt buộc nếu muốn dùng AI): lấy ở bảng điều khiển [DeepInfra](https://deepinfra.com). Model mặc định `Qwen/Qwen4-35B-A3B`, đổi được.
2. **Gemini** (để tìm Google): lấy ở [Google AI Studio](https://aistudio.google.com/apikey). DeepInfra không tìm web được nên phần này dùng công cụ tìm Google của Gemini API. Google có thể yêu cầu bật thanh toán, xem [bảng giá](https://ai.google.dev/pricing). Không có key này ứng dụng vẫn chạy, nhưng AI chỉ dựa vào kiến thức chung và giá vé chỉ là ước tính.

Khi bạn bấm một nút AI hoặc nhắn trợ lý, nội dung liên quan (ảnh, đoạn ghi âm, bản tóm tắt dữ liệu) được gửi tới DeepInfra; câu hỏi tìm kiếm được gửi tới Google.

## Dữ liệu của bạn

- Mọi thứ lưu trong IndexedDB của trình duyệt trên thiết bị này. Không có đồng bộ giữa các thiết bị.
- Xoá dữ liệu trình duyệt, gỡ ứng dụng khỏi màn hình chính, hoặc (trên iOS) lâu ngày không mở có thể làm mất dữ liệu. Hãy vào **Cài đặt → Dữ liệu** bấm **Tạo bản sao lưu** định kỳ: ứng dụng xuất một tệp ZIP gồm toàn bộ dữ liệu và ảnh, khôi phục được trên máy khác.
- Xuất được CSV để mở bằng Excel.
- Ghi chép tạo từ các mục đã bỏ (omikuji, omamori, sổ goshuincho, hành hương, mục tiêu…) không còn màn hình riêng nhưng vẫn được giữ và vẫn nằm trong bản sao lưu.

## Giới hạn nên biết

- **Giá vé tàu**: không có nguồn giá vé Nhật miễn phí cho ứng dụng, nên giá do AI đọc từ kết quả Google, hoặc ước tính theo quãng đường khi chưa có key Gemini. Hãy đối chiếu bằng nút mở Yahoo!乗換案内.
- **Thời gian di chuyển** trong Thứ tự đi là ước tính theo đường chim bay. Nút Google Maps cho ra chỉ đường thật.
- **Dự báo thời tiết** có cho 16 ngày tới. Xa hơn thì ứng dụng cho xem thời tiết cùng dịp ba năm trước.
- Giờ mở cửa, giờ tàu trong tour do AI xếp cần kiểm tra lại trước khi đi.
- Bản đồ 47 tỉnh là dạng ô lưới, không phải đường biên thật.
- Các lời gọi tới dịch vụ ngoài mới được kiểm thử với máy chủ giả lập.

## Phát triển

Không có bước build và không có thư viện phải cài: HTML, CSS và ES modules thuần.

```bash
npm test                 # unit test (node --test)
node tests/e2e/run.mjs   # 33 bước kiểm thử trên trình duyệt, cần Playwright và Chrome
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
src/data/             47 tỉnh
sw.js                 chạy offline
```

## Nguồn và giấy phép

- Bản đồ: [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause), ô bản đồ © người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright) và [Cơ quan Thông tin Địa không gian Nhật Bản (GSI)](https://maps.gsi.go.jp/development/ichiran.html).
- Tra cứu địa chỉ: [Nominatim](https://nominatim.org) (dữ liệu OpenStreetMap, ODbL).
- Thời tiết: [Open-Meteo](https://open-meteo.com) (miễn phí cho mục đích phi thương mại).
- Phông chữ: Be Vietnam Pro (SIL Open Font License 1.1).
