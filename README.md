# Tĩnh Sơn

Mã nguồn mô-đun hoá từ bản phát hành tự chứa `Tinh-Son.html` (ứng dụng theo dõi thói quen & tu vi chạy ngoại tuyến).

## Cấu trúc thư mục

- `habit-tracker/`: cây mã nguồn phát triển (giữ nguyên thứ tự `<script>` cổ điển, không dùng ES modules hay bundler).
  - `index.html`, `fonts.css`, `style.css`
  - 9 module ứng dụng: `archive.js`, `rhythm.js`, `cultivation.js`, `sanctuary.js`, `sanctuary-ui.js`, `journey.js`, `journey-effects.js`, `journey-ui.js`, `app.js`
  - `assets/fonts/`: 8 tệp `.woff2` (`Be Vietnam Pro`, `Charm`, `Cormorant Garamond`)
  - `art/`: tài nguyên ảnh đã khử trùng lặp bằng SHA-256 (`landscape.jpg`, 5 ảnh `avatars/*.png`, 7 icon `items/*.png`)
  - `scene3d/`: `terrace.bundle.js` (Three.js minified giữ nguyên) và `build.cjs` (Node thuần)
- `scripts/extract.py`: script tách một lần từ `Tinh-Son.html` gốc.
- `scripts/verify.py`: kiểm chứng round-trip (21 tài nguyên duy nhất, không sót data URI trong mã nguồn, khớp CSP SHA-256, đủ 13 class & toàn bộ DOM `id`).
- `docs/`: tài liệu giới thiệu dự án cho lập trình viên mới.

## Chạy & Build

Mở bản nguồn qua HTTP server cục bộ:

```bash
python3 -m http.server 8765 -d habit-tracker
```

Đóng gói lại bản tự chứa (Node.js thuần, không cần `npm install`):

```bash
# Bản đầy đủ (kèm Three.js 3D) -> Tinh-Son.html
node habit-tracker/scene3d/build.cjs

# Giữ nguyên terrace.bundle.js hiện có -> Tinh-Son.html
node habit-tracker/scene3d/build.cjs --skip-bundle

# Bản nhẹ không WebGL -> Tinh-Son-no-webgl.html
node habit-tracker/scene3d/build.cjs --no-webgl
```

## Kiểm chứng

```bash
for f in habit-tracker/*.js habit-tracker/scene3d/terrace.bundle.js habit-tracker/scene3d/build.cjs; do node --check "$f"; done
python3 scripts/verify.py
```
