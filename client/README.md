# Harbor Economy — Read-Only Web Replay Client

Client web chỉ-đọc để quan sát vòng **Dân số → Sản xuất → Nhu cầu → Thương mại** và tua lại một ván mô phỏng đã ghi của `harbor-economy`.

Client **không** import `src/sim` và **không** gửi action vào sim. Mọi dữ liệu được xuất trước từ Node qua exporter (`tools/export-frames.ts`) thành file JSON xác định (deterministic).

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
