# Harbor Economy

> Tàu chở được 50 ổ bánh mì. Thành phố của bạn có thể nhường bao nhiêu?

**Harbor Economy** là game xây dựng thành phố cảng và quản lý kinh tế. Từ ruộng lúa mì đến bến tàu, bạn quyết định xây gì, thuê bao nhiêu người và dành bao nhiêu hàng cho chuyến biển kế tiếp.

**[▶ Play Demo — Chuyến tàu đầu tiên đến Oris](https://lixusthinh.github.io/harbor-economy/)** · Chơi ngay trên trình duyệt, không cần đăng nhập.

Cảng có 200 dân và 50 ổ bánh. Thử chở 20 ổ đến Oris, bán hàng rồi quay về. Chơi lại với 50 ổ và so sánh số vàng cùng lượng bánh còn trong kho. Chọn **30×** để đi mỗi chiều trong khoảng 10 giây.

## Chuyến tàu đi Oris

Giả sử cảng nhà có 200 dân, 120 ổ bánh trong kho và một lò bánh vừa bắt đầu mẻ mới. Mỗi tick là một giây trong mô phỏng. Tàu mất 600 tick để đi Oris rồi quay về. Bạn cho chất đầy tàu.

| Trong một chuyến khứ hồi | Bánh mì |
| --- | ---: |
| Còn lại trong kho sau khi tàu rời bến | 70 ổ |
| Một lò đủ thợ và bột, theo công suất thiết kế | Tối đa 40 ổ |
| Nhu cầu của 200 dân, giữ ở mức 0,2 ổ mỗi tick | −120 ổ |
| **Số bánh còn thiếu khi tàu về** | **Ít nhất 10 ổ** |

**Chờ thêm một mẻ thì sao?** Theo định mức, cứ 30 tick lò cho ra 2 ổ trong khi 200 dân cần 6. Chờ thêm một mẻ, kho lại vơi 4 ổ.

Bạn sẽ chở ít đi hay xây lò thứ hai? Liệu cối xay có kịp cấp bột cho cả hai lò? Tiền bán bánh có đủ trả lương cho số thợ mới?

Ở đầu kia tuyến biển, giá còn phụ thuộc vào lượng hàng trong kho Oris. Theo [thiết kế thị trường](docs/GDD.md), bán càng nhiều trong một khoảng thời gian ngắn, giá trung bình mỗi ổ có thể càng thấp. Bán phá giá còn làm giảm lòng tin của đối tác.

Một chuyến hàng có lời giúp bạn mở rộng sản xuất. Khi thành phố lên cấp 2, người dân cần thêm cá. Khoản vàng bạn dành dụm cho lò bánh thứ hai giờ có thể phải dùng để xây bến cá.

## Chạy thử một ngày ở cảng

Phiên bản hiện tại là **lõi mô phỏng TypeScript chạy trong terminal**. Hai bot điều hành thành phố để thử các chiến lược sản xuất, thuê thợ và vận chuyển. Phần giao thương với Oris đang được hoàn thiện.

Cần Git, Node.js 20 trở lên và npm.

```sh
git clone https://github.com/LixusThinh/harbor-economy.git
cd harbor-economy
npm ci
npm run sim -- --seed 42 --ticks 3600 --bot builder
```

Một ngày trong game dài 3.600 tick. Trong bảng CSV, theo dõi lượng bánh tồn kho (`bread_stock`), dân số (`pop`) và vàng (`gold`). Thử đổi chiến lược nhưng giữ nguyên seed và thời lượng.

```sh
npm run sim -- --seed 42 --ticks 3600 --bot lazy
```

Kết quả tại tick 3.600 với seed 42 trên [bản `9c73cbf`](https://github.com/LixusThinh/harbor-economy/commit/9c73cbfcb15e85c10a9a1c6f32de8c4bde757aa2)

| Bot | Công trình | Dân số | Bánh trong kho | Vàng còn lại |
| --- | ---: | ---: | ---: | ---: |
| `builder` | 9 | 200 | 5 | 15.181,88 |
| `lazy` | 21 | 200 | 0 | 344 |

Cảng có 21 công trình kết thúc ngày với kho bánh trống và chỉ còn 344 vàng. Thử lần ngược các dòng CSV để tìm thời điểm dòng tiền của hai cảng bắt đầu khác nhau.

## Kiểm chứng mô phỏng

Mỗi tick, mô phỏng đối chiếu biến động hàng hóa và vàng với [sổ giao dịch](src/sim/ledger.ts). Cùng trạng thái ban đầu, seed và chuỗi lệnh phải tái hiện cùng trạng thái ở từng tick.

| Lệnh | Mục đích |
| --- | --- |
| `npm run sweep -- --seeds 3 --ticks 3600 --bot builder` | So sánh tăng trưởng, phá sản và vàng cuối ngày qua ba seed |
| `npm test` | Chạy bộ kiểm thử Vitest |
| `node tools/gate.mjs` | Chạy kiểm thử, quét nhiều seed cho cả hai bot và đối chiếu từng byte đầu ra của hai lần chạy cùng seed |

Để tìm hiểu sâu hơn, xem [thông số kinh tế](data/balance.json), [thứ tự xử lý mỗi tick](src/sim/step.ts) và [chiến lược của hai bot](src/sim/policy.ts).
