# Tabichō 旅帳

Sổ tay du lịch Nhật Bản cá nhân: ghi lại nơi đã đến kèm ảnh và goshuin, nhờ AI lên tour, tìm thứ tự đi và cách đi tàu rẻ nhất, viết nhật ký, tổng kết từng tháng và từng năm.

Ứng dụng chạy trong trình duyệt (PWA) và dùng được khi mất mạng. Ghi chép và ảnh lưu trên thiết bị, và trên database [Turso](https://turso.tech) của riêng bạn nếu bạn nối vào.

## Dùng thử

1. Vào **Settings → Pages** của repo này, chọn **Deploy from a branch**, nhánh `main`, thư mục `/ (root)`, rồi lưu.
2. Sau khoảng một phút, mở `https://<tên-tài-khoản>.github.io/tabicho/`.
3. Trên điện thoại: mở bằng Safari (iOS) hoặc Chrome (Android) rồi chọn **Thêm vào màn hình chính** để dùng như một ứng dụng và dùng được khi không có mạng.

GitHub Pages miễn phí chỉ áp dụng cho repo công khai. Repo công khai không làm lộ dữ liệu của bạn: mã nguồn không chứa dữ liệu cá nhân nào.

Đưa lên Vercel thì có thêm hai hàm trung gian trong `api/`, dùng khi trình duyệt không cho gọi thẳng Tavily hoặc Turso. Hai hàm này chỉ chuyển tiếp yêu cầu của chính trang đó, không lưu và không ghi nhật ký.

Chạy trên máy tính:

```bash
npm run serve        # http://localhost:8080
```

Lần đầu mở, bấm **Xem thử với dữ liệu mẫu** để xem ứng dụng với vài địa điểm và chuyến đi mẫu (xoá được bằng một nút trong **Cài đặt → Dữ liệu**).

## Các mục của ứng dụng

| Mục | Làm gì |
| --- | --- |
| **Đã đến** | Ghi nơi vừa đến bằng vị trí hiện tại, bằng ảnh hoặc bằng goshuin; gợi ý nơi chưa đi ở gần đó để đi tiếp |
| **Goshuin** | Album các dấu đã nhận, AI đọc tên chùa và ngày từ ảnh; danh sách chùa và đền, lọc được nơi đã đến mà chưa có goshuin |
| **Kế hoạch** | AI lên tour một đến bảy ngày dựa vào kết quả tìm web và thời tiết; sắp thứ tự đi trong ngày nhanh nhất hoặc rẻ nhất; tra giá vé tàu và cách đi trùng đoạn vé tháng (定期券); dự báo mưa, tuyết các vùng định đi; lịch trình và chi phí từng chuyến |
| **Bản đồ** | Nơi đã đến, muốn đi, thứ tự đi đang xếp, và bản đồ ô 47 tỉnh. Mọi nhãn trên bản đồ là romaji hoặc tiếng Anh |
| **Nhật ký** | Nhật ký từng ngày và món ngon; AI viết từ ghi chép có sẵn, sửa câu chữ, nhận ra món từ ảnh, chuyển lời kể thành chữ |
| **Tổng kết** | Theo tháng hoặc năm: nơi đã đến, nơi đi nhiều lần, chi tiêu, ngân sách; phát hiện nơi bị nhập trùng và gộp lại |

**Hỏi AI** (nút tròn lớn giữa thanh dưới) đọc được mọi dữ liệu trong sổ và tự làm theo lời bạn: thêm, sửa, xoá, gộp nơi trùng, lên chuyến đi, viết nhật ký, xếp thứ tự đi, tìm web, tra vé tàu, xem thời tiết. Gửi được tối đa 12 ảnh một lần, kể cả một ảnh có nhiều dấu goshuin. Mỗi lượt có nút **Hoàn tác**; xoá thì luôn hỏi lại.

Nút dấu hỏi ở mỗi màn hình mở cách dùng của mục đó.

## Các key cần nhập

Tất cả nhập trong **Cài đặt**, chỉ lưu trên thiết bị, không nằm trong repo, không nằm trong tệp sao lưu và không được đưa lên Turso.

1. **DeepInfra** (cần có để dùng AI): lấy ở bảng điều khiển [DeepInfra](https://deepinfra.com). Model mặc định `Qwen/Qwen4-35B-A3B`, đổi được.
2. **Tavily** (để tìm web): lấy ở [Tavily](https://app.tavily.com), có 1.000 lượt miễn phí mỗi tháng. DeepInfra không tìm web được nên cần thêm key này. Dùng key **Gemini** để tìm Google cũng được; có cả hai thì ứng dụng dùng Google trước.
3. **NAVITIME** (để có giá vé tàu thật, trừ được vé tháng): đăng ký [NAVITIME Route(totalnavi)](https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi) trên RapidAPI.

Thiếu key nào thì phần đó tắt, các phần còn lại vẫn chạy.

Khi bạn bấm một nút AI hoặc nhắn trợ lý, nội dung liên quan (ảnh, đoạn ghi âm, bản tóm tắt dữ liệu) được gửi tới DeepInfra; câu hỏi tìm kiếm được gửi tới Tavily hoặc Google; ga đi, ga đến và đoạn vé tháng được gửi tới NAVITIME.

## Dữ liệu của bạn

- **Nối Turso**: tạo một database, vào **Cài đặt → Dữ liệu**, dán địa chỉ `libsql://…` và token. Từ đó mọi ghi chép và ảnh tự lên Turso, và các thiết bị nối cùng database có dữ liệu giống nhau. Hai nơi cùng sửa một mục thì bản sửa sau thắng.
- Thiết bị luôn giữ một bản trong IndexedDB để mở nhanh và dùng khi mất mạng; thay đổi lúc mất mạng được gửi đi khi có mạng lại.
- Ứng dụng tạo ba bảng `tabicho_records`, `tabicho_photos`, `tabicho_state`. Token có quyền đọc ghi database nên hãy tạo riêng một database cho ứng dụng này.
- Chưa nối Turso thì xoá dữ liệu trình duyệt, gỡ ứng dụng khỏi màn hình chính, hoặc (trên iOS) lâu ngày không mở có thể làm mất dữ liệu. Hãy vào **Cài đặt → Dữ liệu** bấm **Tạo bản sao lưu** định kỳ: ứng dụng xuất một tệp ZIP gồm toàn bộ dữ liệu và ảnh, khôi phục được trên máy khác.
- Xuất được CSV để mở bằng Excel.
- Ghi chép tạo từ các mục đã bỏ (omikuji, omamori, sổ goshuincho, hành hương, mục tiêu…) không còn màn hình riêng nhưng vẫn được giữ và vẫn nằm trong bản sao lưu.

## Giới hạn nên biết

- **Giá vé tàu**: có key NAVITIME thì là giá thật. Không có thì giá do AI đọc từ kết quả tìm web, hoặc ước tính theo quãng đường; hãy đối chiếu bằng nút mở Yahoo!乗換案内.
- **Thời gian di chuyển** trong Thứ tự đi là ước tính theo đường chim bay. Nút Google Maps cho ra chỉ đường thật.
- **Dự báo thời tiết** có cho 16 ngày tới. Xa hơn thì ứng dụng cho xem thời tiết cùng dịp ba năm trước.
- Giờ mở cửa, giờ tàu trong tour do AI xếp cần kiểm tra lại trước khi đi.
- Bản đồ 47 tỉnh là dạng ô lưới, không phải đường biên thật.
- Nơi nào OpenStreetMap chưa có tên chữ Latinh thì nền bản đồ bỏ trống nhãn.
- Các lời gọi tới dịch vụ ngoài mới được kiểm thử với máy chủ giả lập.

## Phát triển

Không có bước build và không có thư viện phải cài: HTML, CSS và ES modules thuần.

```bash
npm test                 # unit test (node --test)
node tests/e2e/run.mjs   # 37 bước kiểm thử trên trình duyệt, cần Playwright và Chrome
npm run stamp            # cập nhật danh sách tệp offline trong sw.js
```

Sau khi sửa bất kỳ tệp nào trong `src/`, `css/`, `assets/`, `vendor/` hay `index.html`, hãy chạy `npm run stamp` trước khi commit. `npm test` sẽ báo lỗi nếu quên, vì khi đó người đã cài ứng dụng không nhận được tệp mới lúc offline.

```
index.html            khung trang
css/app.css           toàn bộ giao diện
src/main.js           điều hướng
src/store.js, db.js   lưu trữ trên thiết bị (IndexedDB)
src/sync.js           đồng bộ với Turso
api/                  hàm trung gian trên Vercel
src/lib/              logic thuần, có unit test
src/ui/               các màn hình
src/data/             47 tỉnh
sw.js                 chạy offline
```

## Nguồn và giấy phép

- Bản đồ: [Leaflet](https://leafletjs.com) 1.9.4 (BSD-2-Clause), [MapLibre GL JS](https://maplibre.org) 5.24.2 (BSD-3-Clause), nền [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://openmaptiles.org), dữ liệu © người đóng góp [OpenStreetMap](https://www.openstreetmap.org/copyright). Nền dự phòng: [GSI Japan](https://maps.gsi.go.jp/development/ichiran.html).
- Tra cứu địa chỉ: [Nominatim](https://nominatim.org) (dữ liệu OpenStreetMap, ODbL).
- Thời tiết: [Open-Meteo](https://open-meteo.com) (miễn phí cho mục đích phi thương mại).
- Phông chữ: Be Vietnam Pro (SIL Open Font License 1.1).
