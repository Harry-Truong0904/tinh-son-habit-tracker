# Tĩnh Sơn: giới thiệu cho lập trình viên mới

## Tĩnh Sơn giải quyết việc gì?

Tĩnh Sơn là ứng dụng theo dõi thói quen chạy ngay trong trình duyệt, mang hình thức một cuốn sổ tu luyện. Người dùng tự ghi những việc đã hoàn thành; ứng dụng lưu lịch sử trên thiết bị và phản hồi bằng tiến trình Tu vi, chuỗi tu luyện, cảnh giới cùng các khu vực như Dược Viên, Đan Các và Tàng Bảo Các.

**Mục tiêu kỹ thuật:** mở được khi không có mạng, không cần máy chủ, dữ liệu nằm trên thiết bị, có thể xuất và nhập để sao lưu/chuyển máy. Bản nguồn được chia thành HTML, CSS và JavaScript để sửa thuận tiện; `Tinh-Son.html` là bản phát hành tự chứa để mở trực tiếp qua `file://`.

## Hãy hiểu ba đường đi trước

1. **Giao diện:** `habit-tracker/index.html` chứa các màn hình và hộp thoại. `style.css` định nghĩa màu, bố cục, trạng thái sáng/tối và dự phòng CSS.
2. **Trạng thái và luật:** `app.js` khởi tạo sổ và nối sự kiện giao diện. `rhythm.js`, `cultivation.js`, `sanctuary.js` và `journey.js` chứa luật chuỗi, tu luyện, Tàng Bảo Các và hành trình.
3. **Cảnh và phát hành:** các tệp `scene3d/*.mjs` tạo cảnh Three.js; esbuild gộp chúng thành `terrace.bundle.js`. `build.cjs` ghép mã, CSS, font và tranh vào `Tinh-Son.html`.

Luồng check-in đi từ nút trong `index.html` vào `TrackerUI` trong `app.js`, tiếp đến `TrackerStore.checkHabit`. Sổ xác nhận thay đổi trước khi giao diện chạy hiệu ứng. Trạng thái chính được lưu trong `localStorage` dưới khóa `tinh-son-ledger-v2`; `archive.js` phụ trách xuất, nhập, xem trước và khôi phục bản lưu.

## Bản đồ mã nguồn

| Tệp | Trách nhiệm |
| --- | --- |
| `habit-tracker/index.html` | Khung ứng dụng, các màn hình, biểu mẫu và hộp thoại; thứ tự nạp script nằm cuối tệp. |
| `habit-tracker/app.js` | `TrackerStore`, `TrackerUI`, check-in, lịch, kết nối các phân hệ và lưu sổ. |
| `habit-tracker/rhythm.js` | Nhịp tuần, lịch sử hoạt động và các thống kê theo ngày. |
| `habit-tracker/cultivation.js` | Tu vi, cảnh giới, Độ Kiếp và phiên tập trung. |
| `habit-tracker/sanctuary.js`, `sanctuary-ui.js` | Tài nguyên, công trình tu luyện và giao diện khu vực tu hành. |
| `habit-tracker/journey.js`, `journey-ui.js` | Nhân vật, tuyến hành trình, trận đấu, phần thưởng và giao diện. |
| `habit-tracker/journey-effects.js` | Hiệu ứng Canvas, âm thanh Web Audio và dự phòng chiến đấu. |
| `habit-tracker/archive.js` | Mã hóa, tải xuống, đọc, kiểm tra và khôi phục tệp sao lưu. |
| `habit-tracker/style.css` | Giao diện nguồn, trạng thái responsive, chuyển động và các lớp dự phòng. |
| `habit-tracker/scene3d/` | Cảnh Three.js, mô hình Blender, trình dựng HTML và các bộ kiểm. |
| `habit-tracker/art/`, `assets/fonts/` | Tranh, ảnh thu nhỏ và font được dùng trong ứng dụng. |
| `habit-tracker/evidence/` | Ảnh/clip ghi nhận những lượt kiểm trước đây; không mặc nhiên là kết quả kiểm mới. |

## Tiến trình dự án

Các mốc dưới đây mô tả **trạng thái có bằng chứng hiện tại**, không đồng nghĩa mốc đã nghiệm thu. Kế hoạch gốc chia công việc thành A–D; bản cập nhật sau đó bổ sung cổng kiểm chi tiết hơn.

### A · Nền kỹ thuật và dữ liệu

Đã tách phần lớn mã, CSS, font và tài nguyên khỏi bản HTML lớn; đã có trình dựng bản tự chứa và luồng sao lưu/khôi phục. Sổ dùng `localStorage` và có xử lý dữ liệu cũ, lỗi ghi cùng xung đột ghi ở một số đường đi.

**Còn mở:** chưa có đủ kết quả browser cho offline, tương phản toàn bộ giao diện, lỗi quota, mọi biến thể nhập/khôi phục và ghi đồng thời nhiều tab. Vì vậy không xem cổng A là đã đóng.

### B · Vòng lặp, kinh tế và nhập môn

Đã có tạo/sửa thói quen, check-in/hoàn tác, Tu vi, chuỗi hai nhánh, tu luyện, Độ Kiếp, khu vực phụ, onboarding và mô phỏng kinh tế 365 ngày. Mã có nhiều ca hồi quy cho sổ và hành trình.

**Còn mở:** browser suite cho onboarding và Độ Kiếp chưa chạy được trong môi trường hiện tại; các ca lưu trữ cần kết quả đầy đủ theo bảng kiểm. Không dùng số liệu cohort làm tiêu chí vì đây là ứng dụng offline một người theo bản cập nhật hiện có.

### C · Đồ họa, chuyển động và âm thanh

Đã có cảnh Three.js, mô hình nhân vật, trạng thái ngày/đêm, vòng Tụ Linh, chuyển động giảm theo cài đặt hệ thống, hiệu ứng Canvas/Web Audio và đường dự phòng khi WebGL lỗi.

**Khoảng cách với kế hoạch gốc còn lớn:** bản gốc yêu cầu cảnh 2.5D nhiều lớp, không dùng cảnh WebGL toàn khung; cần bộ nền bốn mùa/bốn thời điểm, năm chân dung và các bộ icon/tài nguyên đã liệt kê. Âm thanh gốc yêu cầu ba chế độ và nhạc nền ở Tu Luyện. Chưa có đủ tài nguyên đó, browser nghiệm thu, phép đo FPS hoặc nghe thử trên thiết bị thật. Xem [bảng đối chiếu Mốc C](superpowers/plans/moc-c-ra-soat.html).

### D · Hậu kỳ và PWA

Đây là giai đoạn sau vòng lặp chính: thành tựu/endgame, sự kiện lịch, manifest, Service Worker, cài đặt và kiểm tra cập nhật/offline trên điện thoại.

**Trạng thái:** chưa nghiệm thu; không mô tả bản HTML tự chứa như một PWA đã cài được.

## Chạy và đóng gói

- Mở `habit-tracker/index.html` để làm việc trên cây nguồn; phần cảnh phụ thuộc bundle cục bộ.
- Mở `Tinh-Son.html` ở thư mục gốc để xem bản tự chứa qua `file://`, kể cả khi offline.
- Nếu chỉ sửa HTML/CSS/JS mà không sửa `scene3d/`, chạy `node build.cjs --skip-bundle` từ `habit-tracker/scene3d`.
- Nếu sửa cảnh Three.js, cài dependency theo `habit-tracker/scene3d/package.json`, rồi chạy `npm run build` tại `habit-tracker/scene3d`.
- Các lệnh kiểm browser cần Chrome và `playwright-core`; xem `habit-tracker/scene3d/README.md`. Không có Playwright thì vẫn có thể đọc/sửa mã, chạy kiểm cú pháp, dựng HTML và mở bằng Chrome qua `file://`, nhưng không được ghi các ca browser là đạt.

## Cách bắt đầu an toàn

1. Đọc `AGENTS.md`, tài liệu bàn giao và README trong `scene3d/`.
2. Sửa một phân hệ nhỏ; theo script nạp ở cuối `index.html` để hiểu thứ tự phụ thuộc.
3. Với thay đổi dữ liệu, giữ khả năng đọc sổ cũ và giữ transaction ghi trước khi phát hiệu ứng.
4. Chạy kiểm phù hợp với thay đổi; ghi rõ kiểm nào chạy, kiểm nào bị chặn và thiết bị nào chưa đo.
5. Dựng lại `Tinh-Son.html` sau mỗi cập nhật ứng dụng và bàn giao đường dẫn.

## Việc nên làm tiếp

Ưu tiên tiếp theo là đóng khoảng cách Mốc C theo kế hoạch gốc: chốt kiến trúc 2.5D từ các tài nguyên sở hữu trong repo, làm cảnh mẫu có lớp xa/giữa/tiền cảnh và dự phòng, sau đó mới mở rộng bộ mùa/chân dung/icon. Tách riêng nhạc nền và ba chế độ âm thanh để có thể kiểm trên thiết bị. Không tuyên bố đạt hiệu năng hoặc độ tương phản toàn diện nếu chưa có phép đo tương ứng.

## Liên kết trong repo

- [Bàn giao dự án](ban-ban-giao-du-an.html)
- [Kế hoạch cập nhật](superpowers/plans/2026-12-05-tinh-son-ke-hoach-cap-nhat.html)
- [Rà soát Mốc C theo kế hoạch gốc](superpowers/plans/moc-c-ra-soat.html)
- [Hướng dẫn cảnh 3D và kiểm thử](../habit-tracker/scene3d/README.md)
