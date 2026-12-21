# scene3d

Thư mục này chứa:

- `terrace.bundle.js`: bundle Three.js đã minify, tách nguyên bản từ `Tinh-Son.html` (không chỉnh sửa trực tiếp).
- `build.cjs`: script đóng gói thuần Node.js (`fs`, `path`, `crypto`) để tái tạo bản HTML tự chứa và tự tính lại mã `script-src 'sha256-...'` cho CSP.

## Cách dùng

```bash
node habit-tracker/scene3d/build.cjs              # Xuất ../Tinh-Son.html (đầy đủ)
node habit-tracker/scene3d/build.cjs --skip-bundle # Giữ nguyên terrace.bundle.js hiện có
node habit-tracker/scene3d/build.cjs --no-webgl    # Xuất ../Tinh-Son-no-webgl.html (loại bỏ WebGL bundle)
```
