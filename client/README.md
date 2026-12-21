# Harbor Economy — Chuyến tàu đầu tiên

Chạy `npm ci` ở thư mục gốc và trong `client/` với Node.js 20 trở lên. Từ `client/`, chạy `npm run dev` và mở địa chỉ Vite in ra.

- **/** nạp phiên chơi seed 42 từ `src/engine/index.ts` nếu module này có khi build. Khi thiếu module, trang thông báo và cung cấp liên kết phát lại. Không dùng số liệu mẫu thay engine.
- **/tests/demo.html** chỉ dùng khi phát triển. Dữ liệu mô phỏng giao diện có sẵn 40 bánh và hành trình 60 tick mỗi chiều. Không có tính toán kinh tế. Trang này không nằm trong dist.
- **/?mode=replay** mở trình xem bản ghi cũ. Các liên kết có tham số `src` vẫn hoạt động.

Chọn số lượng rồi chất hàng. Có thể dỡ bớt trước khi đi. Chọn tốc độ từ 1× đến 30× và xuất bến. Tàu tự dừng tại Oris để bạn bán toàn bộ, bán một phần hoặc mang hàng về. Khi tàu trở lại, xem kho, dân số và vàng rồi thử một lượng hàng khác trên cùng seed. Vàng cuối chuyến bao gồm cả biến động của thành phố.

Kiểm tra client bằng `npm run typecheck`, `npm test` và `npm run build`. Các test trong `tests/demo.test.ts` kiểm tra điều khiển với phiên giả lập, không xác nhận kết quả kinh tế của engine.

## Chế độ phát lại

Trình phát lại chỉ-đọc để quan sát vòng **Dân số → Sản xuất → Nhu cầu → Thương mại** và tua lại một ván mô phỏng đã ghi của `harbor-economy`.

Trình phát lại **không** import `src/sim` và **không** gửi action vào sim. Mọi dữ liệu được xuất trước từ Node qua exporter (`tools/export-frames.ts`) thành file JSON xác định (deterministic).

## Yêu cầu

- Node.js >= 20
- Đã chạy `npm ci` ở thư mục gốc repo (để chạy sim và exporter)

## Cài đặt

```bash
cd client
npm ci
```

## Xuất frames từ sim

### Cách 1: Từ file CLI log (khuyên dùng — có kiểm hash từng mốc)

Từ thư mục gốc repo:

```bash
npm run sim -- --seed 42 --ticks 3600 --bot builder --log ../run42.json
```

Sau đó từ thư mục `client/`:

```bash
npm run export -- --log ../run42.json --every 60 --out ../frames42.json
```

### Cách 2: Chạy trực tiếp từ seed/ticks/bot

```bash
npm run export -- --seed 42 --ticks 3600 --bot builder --every 60 --out ../frames42.json
```

## Chạy client web

```bash
npm run dev
```

Mở URL hiển thị trên trình duyệt, rồi:
- Chọn file `frames42.json` qua nút **Mở file frames (.json)**, hoặc
- Mở với query `?src=<url-den-file-frames.json>` (có thể kèm `&tick=1800` để nhảy ngay tới tick chỉ định).

## Các lệnh kiểm tra

```bash
npm run typecheck
npm test
npm run build
```

## Chụp screenshot tự động (tùy chọn)

Nếu máy có sẵn Chrome/Edge/Chromium:

```bash
npm run build
npm run shot -- --frames ../frames42.json
```

Ảnh được lưu vào `client/artifacts/` (đã nằm trong `.gitignore`).
