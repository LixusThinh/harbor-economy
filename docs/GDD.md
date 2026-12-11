# GDD — Game Xây Dựng Kinh Tế Nông Trại + Hàng Hải (2D, Web/Mobile)

**Phiên bản:** 0.2 (vertical slice)
**Thể loại:** Xây dựng – kinh tế – quản lý
**Nền tảng:** Web (desktop) + Mobile (portrait-friendly landscape)
**Chế độ:** Single-player, 1 người chơi + 4 NPC. Multiplayer để sau.
**Cảm hứng lối chơi:** chain sản xuất + trade route + city growth (KHÔNG sao chép tên/art/level/nhân vật của bất kỳ game nào).

> Quy ước: mọi con số ghi `(số tạm)` là giả định cần cân bằng lại qua playtest. Toàn bộ tham số nằm trong `data/balance.json` (hoặc Google Sheet export), không hard-code. Các bảng số trong mục "Kiểm chứng số học" (`tools/verify_balance.js`) đã được tính tay và chạy lại.

---

## 0. Nguyên tắc kiến trúc (ràng buộc bắt buộc)

1. **Sim tách khỏi UI.** Sim là pure function: `newState = step(state, actionQueue, tick)`. UI chỉ đọc state + đẩy action. Không side-effect trong sim.
2. **Tick rời rạc, fixed-timestep.** `tick = 1 giây real-time` (số tạm). Mọi thứ (sản xuất, di chuyển, tiêu thụ, giá) cập nhật theo tick. Vòng lặp tick dùng **fixed-timestep accumulator**: cố định `dt = 1s`, render nội suy khung hình giữa các tick. Có thể tăng tốc ×2, ×4 cho testing (vẫn deterministic vì chỉ gộp số tick, không đổi quy tắc sim).
3. **Deterministic.** Không dùng `Math.random()` trực tiếp. Dùng `RNG(seed)` có seed lưu trong state. Cùng seed + cùng input → cùng output. Hỗ trợ replay + multiplayer sau này.
4. **Toàn bộ tham số trong bảng** (balance.json). Không magic number rải rác.
5. **Không thêm tính năng ngoài scope.** Mọi đề xuất mới phải đưa vào mục "Backlog" (không có trong bản này).

---

## 1. Core loop & vòng chơi 15 phút

**Loop tổng:** Trồng trọt → Sản xuất → Vận chuyển đường biển → Giao dịch → Nâng cấp.

**Một vòng 15 phút (mục tiêu cho người chơi mới):**

| Phút | Hành động chính | Cảm giác mong muốn |
|---|---|---|
| 0–2 | Đặt 2 nông trại lúa + 1 cối xay + 1 lò bánh. Thuê 4 worker. | "Bắt đầu gọn, hiểu ngay" |
| 2–5 | Chờ mẻ bánh đầu, xây bến cá để có nguồn thu phụ. | Nhịp chờ ngắn (30–45s) |
| 5–8 | Chất 30 bánh mì + 20 cá lên tàu, chạy sang cảng NPC lân cận. | "Ra khơi" — điểm nhấn |
| 8–11 | Bán hàng, xem giá & trust, nhận hợp đồng đầu tiên từ NPC. | Học cơ chế cung-cầu |
| 11–14 | Dùng tiền mua ván gỗ + mở rộng 1 xưởng. | Cảm giác tiến bộ |
| 14–15 | Nhận thông báo: "Thành phố tăng cấp 2 — mở khoá xưởng dệt". | Hook cho session sau |

**Nguyên tắc thiết kế loop:**
- Mỗi 30–45s phải có ít nhất 1 sự kiện đáng chú ý (mẻ hàng xong, tàu cập cảng, giá đổi, NPC nhắn).
- Không có thời gian chết > 60s mà không có hành động.
- Người chơi luôn có ≥ 2 lựa chọn (bán cho ai / mua gì / mở rộng gì).

---

## 2. Hàng hóa & chuỗi sản xuất

10 mặt hàng, chia 3 tầng.

**Nguyên liệu thô:** Lúa mì, Gỗ, Cá, Bông, Mía.
**Sơ chế / Thành phẩm:** Bột mì, Ván gỗ, Vải, Rum.
**Hàng tiêu dùng cuối:** Bánh mì.

### 2.1 Bảng chuỗi sản xuất

| Công trình | Input / chu kỳ | Output / chu kỳ | Chu kỳ (tick) | Worker slots | Kho chứa nội bộ | Ghi chú |
|---|---|---|---|---|---|---|
| Nông trại lúa | – | 1 Lúa mì | 30 | 2 | 20 | sản xuất thô |
| Cối xay | 1 Lúa mì | 1 Bột mì | 20 | 2 | 20 | |
| Lò bánh | 1 Bột mì | 2 Bánh mì | 30 | 2 | 20 | |
| Lâm trường | – | 1 Gỗ | 40 | 2 | 20 | |
| Xưởng cưa | 1 Gỗ | 1 Ván gỗ | 20 | 2 | 20 | |
| Bến cá | – | 1 Cá | 30 | 2 | 20 | |
| Đồn điền bông | – | 1 Bông | 40 | 2 | 20 | |
| Xưởng dệt | 1 Bông | 1 Vải | 30 | 2 | 20 | |
| Đồn điền mía | – | 1 Mía | 40 | 2 | 20 | |
| Xưởng rum | 1 Mía | 1 Rum | 45 | 2 | 20 | |

**Công thức sản xuất (mỗi tick, mỗi công trình):**
```
nếu đủ input trong kho và đủ worker:
    progress += workers / (cycle_time × worker_slots)
    nếu progress >= 1:
        tiêu thụ input
        tạo output
        progress -= 1
```
→ Công trình chạy full worker cho ra đúng `output/cycle_time` mỗi tick. Không có worker → đứng yên.

### 2.2 Mô hình dân số & nhu cầu tiêu thụ

**Ngày game:** `1 ngày game = 3600 tick` (vì 1 tick = 1s real-time → 1 ngày game = 1 giờ real-time, số tạm).

**Dân số theo cấp thành phố:**

| Cấp | Dân số (pop) | Mục tiêu tiêu thụ chính |
|---|---|---|
| 1 | 200 | Bánh mì |
| 2 | 500 | Bánh mì + Cá |
| 3 | 1000 | Bánh mì + Cá |
| 4 | 2500 | Bánh mì + Cá + Vải |
| 5 | 5000 | Bánh mì + Cá + Vải (+ Rum) |

**Nhu cầu tiêu thụ mỗi tick:**
```
D[c][g] = (pop[c] / 1000) × demand_baseline[g]     (đơn vị/tick)
```
Chỉ mặt hàng tiêu dùng cuối (Bánh mì, Cá, Vải, Rum) mới có `demand_baseline` > 0; nguyên liệu thô & sơ chế không tiêu thụ trực tiếp bởi dân.

**Công thức tăng/giảm dân (mỗi tick):**
```
nếu tồn kho của TẤT CẢ hàng tiêu dùng ≥ D[c][*]:
    tick_thoà_mãn += 1
nếu còn thiếu ít nhất 1 hàng tiêu dùng:
    tick_thiếu += 1

mỗi 3600 tick liên tiếp thoà mãn:   pop += round(pop × 0.10)   (+10% / ngày game)
mỗi 3600 tick liên tiếp thiếu:      pop -= round(pop × 0.10)   (-10% / ngày game)
```
Lên cấp khi `pop` đạt ngưỡng cấp tiếp theo (1→2 cần 500, …, 4→5 cần 5000). Dân số không bao giờ dưới 0.

**Giá gốc tham chiếu (số tạm):**

| Hàng | P_base (vàng/đơn vị) | Demand baseline (đơn vị/tick/1000 dân) |
|---|---|---|
| Lúa mì | 4 | 0.5 (nguyên liệu, không tiêu thụ trực tiếp) |
| Bột mì | 8 | – |
| Bánh mì | 20 | 1.0 |
| Gỗ | 5 | 0.3 |
| Ván gỗ | 12 | 0.4 |
| Cá | 10 | 0.8 |
| Bông | 8 | – |
| Vải | 25 | 0.5 |
| Mía | 6 | – |
| Rum | 35 | 0.6 |

---

## 3. Mô hình giá cung – cầu

### 3.1 Ký hiệu

| Ký hiệu | Ý nghĩa |
|---|---|
| `g` | mặt hàng |
| `c` | thành phố/cảng |
| `P_base[g]` | giá gốc (bảng 2.2) |
| `S[c][g]` | tồn kho hiện tại của thành phố c |
| `S_ref[c][g]` | tồn kho tham chiếu = `D[c][g] × 3600` (≈ 1 ngày tiêu thụ) |
| `D[c][g]` | nhu cầu tiêu thụ mỗi tick = `pop/1000 × baseline` |
| `m` | hệ số giá, tra bảng (xem 3.2), clamp `[m_min, m_max]` |
| `m_min = 0.4`, `m_max = 2.0` | chặn dưới/trên (số tạm) |
| `spread = 0.05` | phí cảng (số tạm) |
| `P_display` | giá hiển thị (làm mượt) |
| `cap[c][g]` | sức chứa kho **mỗi hàng** tại cảng c (xem bảng dưới) |

**S_ref luôn < cap:** `S_ref = D × 3600`. Vì `cap[c][g]` theo cấp (bảng dưới) và `S_ref` tính theo 1 ngày tiêu thụ, ta có `S_ref < cap` ở mọi cấp (xem mục Kiểm chứng). **`cap` là mỗi hàng (per-good), không phải tổng toàn kho.**

**Sức chứa kho mỗi hàng theo cấp thành phố:**

| Cấp | Pop | cap[c][g] (mỗi hàng) | Ví dụ S_ref Bánh mì (Lương) |
|---|---|---|---|
| 1 | 200 | 5000 | 720 |
| 2 | 500 | 10000 | 1800 |
| 3 | 1000 | 15000 | 3600 |
| 4 | 2500 | 20000 | 9000 |
| 5 | 5000 | 25000 | 18000 |

### 3.2 Công thức giá (không dùng hàm siêu việt phụ thuộc engine)

Thay vì `pow()`, dùng **bảng tra hệ số giá `m` theo tỉ lệ tồn kho** `ratio = S / max(S_ref,1)`, cố định điểm (fixed-point friendly, deterministic trên mọi engine):

| stock_ratio = S / S_ref | m (hệ số giá) | Ý nghĩa |
|---|---|---|
| ≤ 0.25 | 2.0 | Hạn hán, giá tối đa |
| ≤ 0.5 | 1.5 | Thiếu hơi |
| ≤ 1.0 | 1.0 | Cân bằng = giá gốc |
| ≤ 2.0 | 0.7 | Dư hơi |
| > 2.0 | 0.4 | Dư dở, giá tối thiểu |

```
P_target[c][g] = P_base[g] × m( S[c][g] / max(S_ref[c][g],1) )

P_display[c][g] = P_display[c][g] + 0.1 × (P_target - P_display)   # làm mượt 10%/tick
```

- Tồn kho = tham chiếu → giá = giá gốc (m = 1).
- Khan hiếm → giá tăng (tối đa 2×). Dư thừa → giá giảm (tối thiểu 0.4×).
- Làm mượt 10%/tick tránh giá giật khi tàu đổ hàng ồ ạt.

### 3.3 Mô hình giao dịch: slippage theo khối lượng, KHÔNG cho player đặt giá

Player **không đặt giá**. Giá thực tế phụ thuộc vào khối lượng giao dịch (slippage) và mức giá thị trường `P_display`.

**Bán cho cảng:**
```
slippage_sell(Q, S) = clamp( 1.0 - 0.5 × Q / max(S,1) , 0.5, 1.0 )
P_sell_unit(Q) = P_display × (1 - spread) × slippage_sell(Q, S)
Tiền nhận = Q × P_sell_unit(Q)
```
**Giới hạn lượng/tick:** `Q ≤ ship_capacity` (50 đơn vị/tau, số tạm) và `Q ≤ S` (không bán quá tồn).

**Mua từ cảng:**
```
slippage_buy(Q, S) = clamp( 1.0 + 0.5 × Q / max(S,1) , 1.0, 2.0 )
P_buy_unit(Q) = P_display × (1 + spread) × slippage_buy(Q, S)
Tiền trả = Q × P_buy_unit(Q)
```

**Bán phá giá:** được định nghĩa bởi kết quả, không bởi ý định player:
```
Bán phá giá  ⟺  P_sell_unit(Q) < 0.7 × P_base[g]
```
Khi bán phá giá → nhận phạt trust theo mục 5 (dựa trên khối lượng & trị giá, không phải "giá player đặt").

### 3.4 Cơ chế chống lạm phát / sụp thị trường

| Cơ chế | Mô tả | Tham số (số tạm) |
|---|---|---|
| Clamp giá | `m` clamp `[0.4, 2.0]` | `m_min=0.4`, `m_max=2.0` |
| Tiêu thụ dân cư | Mỗi tick thành phố consumes `D[c][g]` từ kho | theo dân số |
| Hao hụt nông sản | Lúa mì, Cá, Bông, Mía giảm 0.5%/tick nếu tồn > S_ref | `decay=0.005` |
| Market maker (Thị trưởng) | Mua vào khi `S > 2×S_ref`, bán ra khi `S < 0.5×S_ref` | trigger |
| Sink vàng | Phí cảng (spread), thuế tuyến (Đô đốc), lương worker | – |
| Giới hạn kho | `cap[c][g]` mỗi hàng (bảng 3.1) | mỗi hàng |

---

## 4. Bốn NPC

Mỗi NPC là 1 agent có state riêng: `gold`, `ships`, `reputation` (với player), `inventory`, `strategy`. Hành vi deterministic: tính utility mỗi tick, chọn action có score cao nhất (tie-break theo `id`).

### 4.1 Bảng tham số NPC

| NPC | Vai trò | Tham vọng | Kiên nhẫn | Ưa rủi ro | Vốn ban đầu | Tàu | Mục tiêu |
|---|---|---|---|---|---|---|---|
| **Thương nhân Vela** | Arbitrageur | 0.5 | 0.8 | 0.3 | 50,000 | 3 | Tối đa lợi nhuận, ưu tiên an toàn |
| **Chủ đồn điền Roka** | Producer | 0.8 | 0.2 | 0.7 | 20,000 | 2 | Mở rộng sản lượng, chiếm thị phần |
| **Đô đốc Maren** | Controller | 0.7 | 0.5 | 0.6 | 30,000 | 4 (2 chiến hạm) | Kiểm soát tuyến, thu thuế |
| **Thị trưởng Oris** | Governor | 0.2 | 0.9 | 0.1 | 100,000 (ngân khố) | 1 | Tăng dân số & phúc lợi thành phố |

> `Tham vọng` = tốc độ mở rộng; `Kiên nhẫn` = số tick trước khi đổi chiến lược; `Ưa rủi ro` = xác suất chấp nhận giao dịch biên lợi nhuận thấp.

### 4.2 Chiến lược buôn bán (mô tả ngắn)

- **Vela:** mua ở cảng có `P_display < P_base`, bán ở cảng có `P_display > P_base`. Nếu lợi nhuận kỳ vọng < 10% → bỏ qua (trừ khi trust với player cao).
- **Roka:** bán nguyên liệu thô giá thấp (dưới `P_base × 0.9`) để phá giá đối thủ; mở rộng đồn điền mỗi khi lãi > 5000.
- **Maren:** thu thuế tuyến (`tax=2%` giá trị hàng qua vùng). Nếu trust với player < -30 → chặn tuyến. Trust > 60 → giảm thuế còn 1%.
- **Oris:** mua Bánh mì, Cá, Vải cho dân; đưa hợp đồng giao hàng định kỳ; mua vào khi thị trường sụp (market maker).

### 4.3 Ngân sách vàng & chi phí

**Nguồn vàng vào (player):**
- Bán hàng cho cảng/NPC: `Q × P_sell_unit(Q)` (theo slippage, mục 3.3).
- Hoàn thành hợp đồng từ NPC: thưởng hợp đồng.
- (Tương lai) Thu thuế tuyến nếu là Maren (chưa có trong slice).

**Vàng ra (player):**
| Mục | Số tạm | Ghi chú |
|---|---|---|
| Xây Nông trại lúa | 200 | /công trình |
| Xây Cối xay | 300 | /công trình |
| Xây Lò bánh | 400 | /công trình |
| Xây Lâm trường | 250 | /công trình |
| Xây Xưởng cưa | 350 | /công trình |
| Xây Bến cá | 300 | /công trình |
| Lương worker | 0.2 | /worker/tick |
| Phi giữ tàu | 2 | /tau/tick |
| Mua tàu mới | 5000 | /tau (khối lượng 50) |
| Thuế tuyến (Maren) | 2% | giá trị hàng qua vùng (chưa có slice) |
| Lãi vay ngân hàng | 1% | /ngày game, tối đa vay 20,000 |

**Ngân khố mỗi thành phố:** mỗi cảng/NPC tự quản `gold` riêng. Thị trưởng Oris khởi đầu 100,000 (ngân khố thành phố) dùng cho market maker + hợp đồng. Các NPC thương nhân quản vốn riêng theo bảng 4.1.

---

## 5. Quan hệ người chơi – NPC

### 5.1 Biến reputation / trust

- Mỗi NPC có `trust ∈ [-100, +100]`, khởi đầu **0**.
- **Không decay mỗi tick.** Thay vào đó, cơ chế **"quên"**: nếu không tương tác với NPC trong 1 ngày game (3600 tick), `trust ×= 0.95` (đổ 5% về 0), áp dụng 1 lần/ngày game.
- **Cập nhật:** cộng dồn theo bảng sự kiện dưới đây, mỗi lần thực hiện.

### 5.2 Bảng sự kiện & Δtrust

| Sự kiện | ΔTrust | Điều kiện / ghi chú |
|---|---|---|
| Giao dịch thành công | +0.5 mỗi 100 vàng | tính theo trị giá giao dịch thực |
| Hoàn thành hợp đồng đúng hạn | +10 | mỗi hợp đồng |
| Tặng quà (hàng hóa) | +5 | giới hạn 1 lần/NPC/ngày game |
| Trả nợ đúng hạn | +3 | nếu có vay |
| Bán phá giá (`P_sell_unit < 0.7×P_base`) | -5/lần, thêm -1 mỗi 500 vàng trị giá | xác định bởi slippage, không phải player đặt giá |
| Không nộp thuế tuyến | -20 | 1 lần |
| Phá hợp đồng | -20 | |
| Chặn tuyến của NPC | -15 | |
| Tấn công tàu NPC | -30 | mỗi lần |

### 5.3 Chặn lỗ hổng & wash trading

- **Cap mỗi sự kiện:** |Δtrust| ≤ 20 (một sự kiện không thể lanza trust quá 20 điểm).
- **Cap mỗi ngày game/NPC:** |Δtrust| ≤ 40 (chặn spam giao dịch nhỏ để rửa trust trong 1 ngày).
- **Quên:** `trust ×= 0.95` mỗi ngày game nếu không tương tác → trust cũ gradually bong bóng, không cộng dồn vô hạn.

### 5.4 Hệ quả theo ngưỡng trust

| Trust | Trạng thái | Hệ quả |
|---|---|---|
| ≥ 80 | Liên minh khả dụng | -15% giá mua, chia sẻ tầm nhìn (thấy giá cảng NPC trong 2 ngày tới), ký hợp đồng độc quyền |
| 60–79 | Thân thiết | -10% giá mua, ưu tiên nhận hợp đồng |
| 20–59 | Bình thường | giá chuẩn |
| 0–19 | Cảnh giác | +5% giá mua, không có hợp đồng mới |
| -30 đến -1 | Cấm vận một phần | +15% giá mua, không bán hàng cho player ở cảng chính |
| -70 đến -31 | Trả đũa | Chặn tuyến, tấn công tàu player (nếu player > 3 tàu), thu thuế 5% |
| < -70 | Chiến tranh kinh tế | Đóng toàn bộ cảng, tấn công mọi tàu player |

### 5.5 Sáu tình huống cụ thể (tính toán từng bước)

Mốc thời gian: 15 phút = 900 tick = 0.25 ngày game. 1 giờ = 3600 tick = 1 ngày game.

**TH1 — Player bán phá giá bánh mì ở cảng Vela**
- `P_base[bánh mì] = 20`, `P_display = 20`, `spread = 0.05`. Vela tồn kho `S = 200`.
- Player bán `Q = 150` bánh mì/lần.
  - `slippage = clamp(1 - 0.5×150/200, 0.5, 1) = 0.625`
  - `P_sell_unit = 20 × 0.95 × 0.625 = 11.875` < `0.7×20 = 14` → **PHA GIÁ**
  - Tiền nhận = `150 × 11.875 = 1781` vàng.
  - Δtrust lần này = `-5` (phá giá) `- floor(1781/500)` = `-5 - 3 = -8`.
- Nếu bán phá giá 5 lần liên tiếp trong cùng ngày game: `-8 × 5 = -40`, **chạm cap 40/ngày game**. trust: `0 → -40`.
- **Sau 10 phút:** trust -40 → trạng thái "cấm vận một phần" (< -30). Vela không bán bánh mì cho player tại cảng chính.
- **Sau 1 giờ:** tiep tuc bán phá giá xuống trust -45 (trả đũa); chiến tranh giá leo thang, cả hai mất ~15% doanh thu bánh mì.

**TH2 — Player cứu đói thành phố Oris**
- Oris thiếu bánh mì (`S < 0.2×S_ref`). Player giao 50 bánh mì khẩn cấp.
- Đây vừa hoàn thành hợp đồng (+10), vừa tặng quà (+5) → Δtrust = **+15**. trust: `0 → +15` (chưa chạm cap 40/ngày).
- **Sau 10 phút:** Oris đề nghị hợp đồng độc quyền 500 bánh mì/tuần, giá +10% thị trường.
- **Sau 1 giờ:** sau nhiều lần giao cứu trợ, trust đạt ~+35 → "Thân thiết" (60–79 chưa đạt, nhưng có đường lên). Liên minh (trust ≥ 80) cần nhiều session, không vỡ trong 1 tiếng.

**TH3 — Player không nộp thuế tuyến cho Maren**
- Tàu đi qua vùng Maren không trả 2% thuế, 3 lần.
- Mỗi lần -20 → lý thuyết -60, nhưng **cap 40/ngày game** → trust: `0 → -40` trong ngày game đầu.
- **Sau 10 phút:** Maren cảnh báo, đặt tàu tuần tra 1 tuyến.
- **Sau 1 giờ:** trust tiếp tục xuống ≈ -55 (trả đũa, -70~-31). Maren phong tỏa tuyến chính: mất 30% lưu lượng, player đi vòng +40% thời gian.

**TH4 — Player tặng quà cho Roka**
- Tặng 20 Ván gỗ → Δtrust **+5** (1 lần/ngày game). trust: `0 → +5`.
- **Sau 10 phút:** Roka bán nguyên liệu thô cho player -5%.
- **Sau 1 giờ:** sau các lần tặng/giao dịch lặp, trust đạt ~+20 → Roka đề nghị liên doanh đồn điền, chia 50/50 sản lượng; +20% sản lượng bông của player.

**TH5 — Player phá hợp đồng với Vela**
- Nhận hợp đồng 200 Vải nhưng không giao đúng hạn → Δtrust **-20**. trust: `0 → -20`.
- **Sau 10 phút:** Vela không gửi hợp đồng mới trong 10 phút.
- **Sau 1 giờ:** Vela lan tin sang 3 NPC còn lại, mỗi NPC -10 trust. Player trust Vela -20, mỗi NPC khác -10. Mất ~30% cơ hội hợp đồng trong 1 giờ.

**TH6 — Player bán rum rẻ hơn Maren**
- `P_base[rum] = 35`, `P_display = 35`, tồn kho `S = 300`. Ngưỡng phá giá = `0.7 × 35 = 24.5`.
- Player bán `Q = 160` rum.
  - `slippage = clamp(1 - 0.5×160/300, 0.5, 1) = clamp(0.7333, ...) = 0.7333`
  - `P_sell_unit = 35 × 0.95 × 0.7333 = 24.38` < `24.5` → **PHA GIÁ**
  - Tiền nhận = `160 × 24.38 = 3900` vàng.
  - Δtrust = `-5` (phá giá) `- floor(3900/500)` = `-5 - 7 = -12`. trust: `0 → -12`.
- **Sau 10 phút:** Maren cảnh báo bằng thư.
- **Sau 1 giờ:** tàu player bị tấn công 1 lần đi qua vùng Maren (-30) → trust ≈ -42 (trả đũa), mất 50% hàng trên tàu.

---

## 6. Điều kiện thắng / thua & chống death spiral

### 6.1 Thắng (số tạm, end-game)
Đạt **cả 3** điều kiện (được thiết kế để khả thi qua nhiều session, không bắt buộc trong 1 slice):
1. Vàng ≥ **80,000**.
2. Liên minh với ≥ **2/4** NPC (trust ≥ 80).
3. Thành phố nhà đạt cấp **4** (dân số ≥ 2500).

→ Mở màn hình "Thống đốc thương cảng".

### 6.2 Thua
- **Phá sản:** vàng < 0 liên tục 300 tick (5 phút).
- **Cấm vận toàn diện:** ≥ 3 NPC có trust < -80 đồng thời.
- **Mất thành phố:** dân số nhà < 100 trong 600 tick.

### 6.3 Chống death spiral

| Cơ chế | Kích hoạt | Tác dụng |
|---|---|---|
| **Câu cá cơ bản** | Luôn có | Nguồn thu tối thiểu (bán Cá ở cảng nhà, giá sàn) |
| **Vay ngân hàng** | vàng < 2000 | Vay tối đa 20,000, lãi 1%/ngày game |
| **Hợp đồng cứu trợ** | vàng < 1000 | Oris đề nghị hợp đồng nhỏ (50 hàng), ứng trước 30% |
| **Giảm thuế** | trust < -30 với 2 NPC | Thuế tuyến giảm 50% trong 10 phút |
| **Bảo vệ tàu** | player < 3 tàu | NPC không tấn công (tránh wipe-out) |
| **Cảnh báo sớm** | vàng < 5000 hoặc trust giảm nhanh | Popup + gợi ý hành động |

---

## 7. Vertical Slice — định nghĩa tối thiểu

**Mục tiêu:** chơi được 1 vòng 15 phút, cảm nhận đủ loop cốt lõi, tách sim/UI rõ ràng.

**Có trong vertical slice:**
- 1 bản đồ 64×64 tile, 1 vùng biển.
- 2 cảng: **Nhà** (player) và **Trung lập** (Oris).
- 1 tàu player (khối lượng 50 đơn vị).
- 6 công trình: Nông trại lúa, Cối xay, Lò bánh, Lâm trường, Xưởng cưa, **Bến cá**.
- 5 mặt hàng: Lúa mì, Bột mì, Bánh mì, Ván gỗ, **Cá**. (Cá/bến cá được bổ sung để nhất quán với vòng loop mục 1: "xây bến cá để có nguồn thu phụ".)
- 1 NPC hoạt động đầy đủ: **Thị trưởng Oris** (market maker + hợp đồng).
- UI: xây dựng, quản lý kho, trade panel, thanh trust Oris, log sự kiện.
- Save/load 1 slot.
- Hệ thống tick 1 giây, fixed-timestep, sim pure function, deterministic (seed trong save).

**Không có trong vertical slice:**
- 3 NPC còn lại, tuyến hàng hải phức tạp, combat hải quân, multiplayer.
- Nhiều bản đồ, nhiều thành phố.

**Tiêu chí "thấy vui":** người chơi mới hoàn thành 1 chuyến hàng + 1 hợp đồng trong ≤ 15 phút mà không cần hướng dẫn ngoài.

---

## 8. Giả định chưa chắc & rủi ro cân bằng

| # | Giả định | Rủi ro | Cách kiểm chứng |
|---|---|---|---|
| 1 | 15 phút đủ để hoàn thành loop | Người chơi thấy chậm/không kịp | Playtest 5 người mới, đo thời gian mẻ đầu |
| 2 | β (bảng tra m) cho cảm giác giá hợp lý | Giá giật hoặc quá phẳng | Test bảng giá 1000 tick, chỉnh ngưỡng m |
| 3 | Spread 5% đủ làm sink | Lạm phát vàng về late | Mô phỏng 10,000 tick, xem tổng vàng lưu thông |
| 4 | Quên trust 5%/ngày + cap 40/ngày đủ | Trust khó lên / khó xuống / wash trading | Test 6 tình huống, đo trust curve |
| 5 | 4 NPC đủ đa dạng | NPC trùng hành vi | Log hành vi 1 giờ, đếm action distribution |
| 6 | Player không bị overwhelm bởi 5 hàng slice | Bỏ cuộc sớm | Test onboarding, mở khoá dần |
| 7 | 1 tàu + khối lượng 50 đủ cho slice | Chờ tàu lâu | Đo idle time > 60s |
| 8 | Death spiral protection đủ | Vẫn có thể kẹt | Fuzz test 1000 ván giả lập, xem % thua < 5% |

---

## 9. Art Direction

**Phong cách:** 2D isometric, cartoon tươi sáng kiểu casual farming mobile. Sprite render sẵn từ mô hình 3D low-poly (Blender export PNG). **Chỉ lấy cảm hứng phong cách chung — không sao chép asset, bảng màu, hay bố cục của bất kỳ game cụ thể nào.**

### 9.1 Thông số kỹ thuật

| Hạng mục | Giá trị |
|---|---|
| Tile | 64 × 32 px (isometric **2:1**) |
| Góc camera | **26.565°** elevation cố định (atan(1/2), khớp tile 2:1), không xoay |
| Hướng nhìn | 4 hướng cố định cho công trình (mặc định hướng Đông-Nam) |
| Render | Sprite atlas PNG, pack bằng TexturePacker, dùng Spine cho animation nhẹ (cờ, khói) |
| Tỷ lệ | 1 tile = 1 ô xây dựng; công trình chiếm 1×1 hoặc 2×2 tile |
| Độ phân giải mục tiêu | 1280×720 (desktop), 1920×1080 (mobile landscape) |

### 9.2 Bảng màu chủ đạo

| Vai trò | Mã màu | Ghi chú |
|---|---|---|
| Đất / đường | `#F4E4C1` | nền đất ấm |
| Cỏ | `#7CB342` | đồng cỏ, ruộng |
| Biển | `#4FC3F7` | nước, bến cảng |
| Gỗ / công trình | `#8D6E63` | tường, sàn |
| Mái ngói | `#E57373` | mái nhà, lò |
| Lúa chín | `#FFD54F` | highlight nông sản |
| Điểm nhấn UI | `#FF7043` | nút chính, cảnh báo |
| Chữ UI | `#37474F` | text trên nền sáng |

> Bảng màu có thể điều chỉnh theo mood; các màu trên là **gợi ý**, không phải brand.

### 9.3 Asset tối thiểu cho vertical slice

| Nhóm | Số lượng | Mô tả |
|---|---|---|
| Terrain tiles | 8 | cỏ, đất, nước, cát, đá, đường, ruộng, rừng |
| Công trình | 6 | Nông trại lúa, Cối xay, Lò bánh, Lâm trường, Xưởng cưa, Bến cá (mỗi cái 1 sprite + 1 icon) |
| Tàu | 1 | thuyền buồm nhỏ, 2 frame animation (sóng) |
| Nhân vật | 3 | 1 worker nam, 1 worker nữ, 1 NPC Oris (portrait) |
| Item icon | 5 | Lúa mì, Bột mì, Bánh mì, Ván gỗ, Cá |
| UI | 1 bộ | khung panel, nút, thanh trust, icon tiền/trust/tàu |
| FX | 2 | khói lò, bụi nước cập cảng |
| Tile highlight | 1 | ô chọn (xanh) |

---

## 10. UX cho kinh tế (dành cho người chơi casual)

**Nguyên tắc:** không hiển thị công thức, chỉ hiển thị **kết quả + xu hướng + lời khuyên**.

### 10.1 Hiển thị giá

- Mỗi mặt hàng có **1 dòng giá** ở trade panel: `Bánh mì — 22 vàng ▲ +10%`.
- Màu: **xanh** = giá tốt để bán (≥ P_base), **đỏ** = giá thấp (< P_base × 0.8), **vàng** = trung tính.
- Mũi tên ▲▼■ theo xu hướng 30 tick gần nhất (so sánh trung bình).
- **Sparkline** nhỏ 30 tick cuối trong tooltip — cho người chơi thích chiều sâu.
- Tooltip khi hover: *"Bán ở đây được +12% so với cảng nhà. Cảng đang thiếu hàng."*
- Không cho player nhập giá hand-made; giá hiển thị là giá hệ thống tính theo slippage (mục 3.3).

### 10.2 Hiển thị trust NPC

- Thanh 3 màu liên tục: đỏ (âm) → vàng (0) → xanh (dương).
- Kèm **emoji mặt** (☹ 😐 🙂 😄) để đọc nhanh.
- Tooltip: *"Oris tin bạn. Bạn được giảm 10% giá mua."*
- Khi trust thay đổi đột ngột (|Δ| ≥ 10), hiện **popup nhỏ** với icon và 1 dòng giải thích.

### 10.3 Hiển thị hệ lụy

- **Cảnh báo sớm:** khi trust NPC sắp rơi ngưỡng (còn ≤ 5 điểm), hiện icon ⚠ cạnh tên NPC.
- **Hậu quả đã xảy ra:** log sự kiện dạng *"Maren đã phong tỏa tuyến Bắc. Lưu lượng -30%."* — ngắn, không thuật ngữ.
- **Gợi ý hành động:** khi trust thấp, hiện nút "Tặng quà" / "Xin lỗi" / "Trả nợ" ngay trong panel NPC.

### 10.4 Onboarding kinh tế

- **Lần đầu mở trade panel:** popup 1 lần: *"Giá thay đổi theo cung-cầu. Bán nhiều → giá giảm. Cảng thiếu hàng → giá tăng."* kèm hình minh hoạ 3 trạng thái.
- **Lần đầu trust giảm:** popup: *"NPC nhớ những gì bạn làm. Bán quá nhiều hàng một lúc làm giá xuống và họ mất lòng."*
- Không tutorial dài dòng; học qua hành động.

### 10.5 Nguyên tắc "không mất chiều sâu"

| Casual thấy | Pro thấy (qua tooltip / log) |
|---|---|
| Giá + màu + xu hướng | Sparkline 30 tick, so sánh 2 cảng |
| Trust thanh + emoji | Δtrust gần nhất và lý do |
| Cảnh báo ⚠ | Ngưỡng cụ thể sắp chạm |
| Hợp đồng 1 nút nhận | Điều khoản, phạt, thời hạn |
| Lời khuyên "nên bán" | Công thức ngầm (không hiện) |

---

## 11. Ghi chú triển khai (tóm tắt cho dev)

- `sim/` chứa state + step function thuần, không import UI lib.
- `data/balance.json` chứa toàn bộ bảng số ở trên (bao gồm bảng tra `m`, cap kho, chi phí xây, lương, …).
- `ui/` chỉ đọc state, đẩy action vào queue; sim xử lý queue mỗi tick.
- Tick loop: **fixed-timestep**, `dt = 1000ms`, accumulator + render nội suy. Có thể tăng tốc ×2, ×4 cho testing.
- **Mô hình kiến trúc: server-authoritative** (chốt). Sim chạy trên server; client chỉ render + gửi action; server trả về state mới mỗi tick. Tick-based lockstep được giữ sẵn làm cơ sở cho multiplayer P2P sau này.
- Save: serialize state (JSON) + seed + tick count. Load: replay từ seed nếu cần verify.

---

## 12. NPC policy interface (rule-based baseline, ML thay được)

Mỗi NPC triển khai cùng một interface policy, cho phép thay rule-based bằng ML (RL) mà không đổi sim.

### 12.1 Observation (đầu vào policy của NPC)

| Trường | Ý nghĩa |
|---|---|
| `prices[c][g]` | giá hiển thị tại tất cả cảng (đã làm moothed) |
| `stocks[c][g]` | tồn kho từng cảng |
| `self.gold`, `self.ships`, `self.inventory` | tài sản bản thân |
| `trust[player]`, `trust[other_NPC]` | quan hệ |
| `contracts.active` | hợp đồng đang giữ |
| `tick`, `day` | thời điểm trong ngày game |

### 12.2 Action space (hành động có thể chọn)

- `TRADE(c_from, c_to, g, qty)` — mua tại c_from, bán tại c_to (dùng tàu).
- `PRODUCE(building)` — mở/bật công trình.
- `BUILD(building, tile)` — xây công trình mới.
- `OFFER_CONTRACT(player, g, qty, price, deadline)` — gửi hợp đồng.
- `GIFT(player, g, qty)` — tặng quà.
- `TAX_ACTION(player_zone)` — thu thuế / chặn tuyến (Maren).
- `WAIT` — không làm gì (lưu vốn).

### 12.3 Reward (mục tiêu tối ưu, khác theo vai trò)

| NPC | Reward hàm (số tạm) |
|---|---|
| **Vela** | + lợi nhuận arbitrage, - rủi ro (tàu bị chặn), - slippage |
| **Roka** | + sản lượng xuất, - giá thành, + thị phần |
| **Maren** | + thu thuế thu được, + kiểm soát tuyến, - trust player nếu quá tệ |
| **Oris** | + dân số thành phố, + phúc lợi (hàng tiêu dùng đủ), - khiếu nại |

### 12.4 Triển khai

- **Baseline:** rule-based (tính utility mỗi tick theo mục 4, chọn action score cao nhất, tie-break `id`). Deterministic, không cần train.
- **ML thay thế:** cùng observation/action/reward interface; train RL (ví dụ PPO)离线, sau đó suy luận (inference) trong sim mỗi tick. Sim không biết bên trong là rule hay ML — chỉ gọi `policy.act(obs) → action`.

---

## Backlog (tính năng để sau, KHÔNG làm trong v0.2)

- 3 NPC còn lại (Vela, Roka, Maren) hoạt động đầy đủ.
- Nhiều thành phố & tuyến hàng海 thực sự.
- Combat hải quân, chiến hạm.
- Multiplayer / lockstep P2P.
- Xưởng dệt, Rum, Vải, Bông, Mía trong slice.
- ML policy huấn luyện online (chỉ interface đã chuẩn bị ở mục 12).

---

*Hết tài liệu v0.2. Mọi số liệu đánh dấu "(số tạm)" cần được cân bằng lại trong playtest đầu tiên. Bảng số kèm script kiểm chứng: `tools/verify_balance.js`.*
