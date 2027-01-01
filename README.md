# Tabichō 旅帳

Sổ tay du lịch Nhật Bản cá nhân: ghi lại nơi đã đến kèm ảnh và goshuin, nhờ AI lên tour, tìm thứ tự đi và cách đi tàu rẻ nhất, viết nhật ký, tổng kết từng tháng và từng năm.

Ứng dụng chạy trong trình duyệt (PWA) và dùng được khi mất mạng. Ghi chép và ảnh lưu trên thiết bị, và trên database [Turso](https://turso.tech) của riêng bạn nếu bạn bật.

## Dùng thử

1. Đưa repo này lên [Vercel](https://vercel.com/new), không cần cấu hình build.
2. Thêm các biến môi trường ở mục dưới rồi **Redeploy**.
3. Trên điện thoại: mở bằng Safari (iOS) hoặc Chrome (Android), chọn **Thêm vào màn hình chính**, rồi vào **Cài đặt** đăng nhập.

Chạy trên GitHub Pages hoặc máy chủ tĩnh cũng được, nhưng AI, tìm web, giá NAVITIME và Turso sẽ tắt vì chúng cần các hàm trong `api/`.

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
| **Bản đồ** (mở từ Đã đến) | Nơi đã đến, muốn đi, thứ tự đi đang xếp, và bản đồ ô 47 tỉnh. Mọi nhãn trên bản đồ là romaji hoặc tiếng Anh |
| **Nhật ký** | Nhật ký từng ngày và món ngon; AI viết từ ghi chép có sẵn, sửa câu chữ, nhận ra món từ ảnh, chuyển lời kể thành chữ |
| **Tổng kết** (mở từ Nhật ký) | Theo tháng hoặc năm: nơi đã đến, nơi đi nhiều lần, chi tiêu, ngân sách; phát hiện nơi bị nhập trùng và gộp lại |

**Hỏi AI** (nút tròn lớn giữa thanh dưới) đọc được mọi dữ liệu trong sổ và tự làm theo lời bạn: thêm, sửa, xoá, gộp nơi trùng, lên chuyến đi, viết nhật ký, xếp thứ tự đi, tìm web, tra vé tàu, xem thời tiết. Gửi được tối đa 12 ảnh một lần, kể cả một ảnh có nhiều dấu goshuin. Mỗi lượt có nút **Hoàn tác**; xoá thì luôn hỏi lại.

Nút dấu hỏi ở mỗi màn hình mở cách dùng của mục đó.

## Biến môi trường trên Vercel

Mọi key nằm trong **Environment Variables** của dự án trên Vercel. Trình duyệt không lưu và không bao giờ nhận được key; nó chỉ gọi các hàm trong `api/`, và các hàm đó đòi đăng nhập.

| Tên | Dùng để |
| --- | --- |
| `APP_PASSWORD` | Bắt buộc. Mật khẩu tự đặt để vào app, ít nhất 12 ký tự. Đổi mật khẩu thì mọi thiết bị phải đăng nhập lại. |
| `DEEPINFRA_API_KEY` | AI. Lấy ở [DeepInfra](https://deepinfra.com). Model mặc định `deepseek-ai/DeepSeek-V4.1-Flash-1214`, đổi được trong Cài đặt. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Lưu ghi chép và ảnh. Địa chỉ dạng `libsql://…` và token đọc ghi của một database [Turso](https://app.turso.tech) riêng cho ứng dụng này. |
| `TAVILY_API_KEY` | Tìm web, có 1.000 lượt miễn phí mỗi tháng. Lấy ở [Tavily](https://app.tavily.com). |
| `NAVITIME_RAPIDAPI_KEY` | Giá vé tàu thật, trừ được vé tháng. Đăng ký [NAVITIME Route(totalnavi)](https://rapidapi.com/navitimejapan-navitimejapan/api/navitime-route-totalnavi) trên RapidAPI. |
| `GEMINI_API_KEY` | Không bắt buộc. Tìm Google; có cả Tavily thì ứng dụng dùng Google trước. |

Thiếu biến nào thì phần đó tắt, các phần còn lại vẫn chạy. Thêm hoặc sửa biến xong phải **Redeploy** mới có hiệu lực.

Khi bạn bấm một nút AI hoặc nhắn trợ lý, nội dung liên quan (ảnh, đoạn ghi âm, bản tóm tắt dữ liệu) được gửi tới DeepInfra; câu hỏi tìm kiếm được gửi tới Tavily hoặc Google; ga đi, ga đến và đoạn vé tháng được gửi tới NAVITIME.

## Dữ liệu của bạn

- **Turso**: có hai biến của Turso và đã đăng nhập thì mọi ghi chép và ảnh tự lên Turso, và các thiết bị đăng nhập cùng app có dữ liệu giống nhau. Hai nơi cùng sửa một mục thì bản sửa sau thắng.
- Thiết bị luôn giữ một bản trong IndexedDB để mở nhanh và dùng khi mất mạng; thay đổi lúc mất mạng được gửi đi khi có mạng lại.
- Ứng dụng tạo ba bảng `tabicho_records`, `tabicho_photos`, `tabicho_state`.
- Chưa bật Turso thì xoá dữ liệu trình duyệt, gỡ ứng dụng khỏi màn hình chính, hoặc (trên iOS) lâu ngày không mở có thể làm mất dữ liệu. Hãy vào **Cài đặt → Dữ liệu** bấm **Tạo bản sao lưu** định kỳ: ứng dụng xuất một tệp ZIP gồm toàn bộ dữ liệu và ảnh, khôi phục được trên máy khác.
- Xuất được CSV để mở bằng Excel.
- Ghi chép tạo từ các mục đã bỏ (omikuji, omamori, sổ goshuincho, hành hương, mục tiêu…) không còn màn hình riêng nhưng vẫn được giữ và vẫn nằm trong bản sao lưu.

## Giới hạn nên biết

- **Giá vé tàu**: bật NAVITIME thì là giá thật. Không có thì giá do AI đọc từ kết quả tìm web, hoặc ước tính theo quãng đường; hãy đối chiếu bằng nút mở Yahoo!乗換案内.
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
node tests/e2e/run.mjs   # 38 bước kiểm thử trên trình duyệt, cần Playwright và Chrome
npm run stamp            # cập nhật danh sách tệp offline trong sw.js
```

Sau khi sửa bất kỳ tệp nào trong `src/`, `css/`, `assets/`, `vendor/` hay `index.html`, hãy chạy `npm run stamp` trước khi commit. `npm test` sẽ báo lỗi nếu quên, vì khi đó người đã cài ứng dụng không nhận được tệp mới lúc offline.

```
index.html            khung trang
css/app.css           toàn bộ giao diện
src/main.js           điều hướng
src/store.js, db.js   lưu trữ trên thiết bị (IndexedDB)
src/sync.js           đồng bộ với Turso
api/                  hàm trên Vercel: đăng nhập, giữ key và gọi các dịch vụ
src/server.js         trạng thái đăng nhập, dịch vụ nào đã có key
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
