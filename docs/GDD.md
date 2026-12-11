# GDD — Game Xây Dựng Kinh Tế Nông Trại + Hàng Hải (2D, Web/Mobile)

**Phiên bản:** 0.5 (vertical slice)
**Thể loại:** Xây dựng – kinh tế – quản lý
**Nền tảng:** Web (desktop) + Mobile (portrait-friendly landscape)
**Chế độ:** Single-player, 1 người chơi + 4 NPC. Multiplayer để sau.
**Cảm hứng lối chơi:** chain sản xuất + trade route + city growth (KHÔNG sao chép tên/art/level/nhân vật của bất kỳ game nào).

> Quy ước: mọi con số ghi `(số tạm)` là giả định cần cân bằng lại qua playtest. Toàn bộ tham số nằm trong `data/balance.json` (hoặc Google Sheet export), không hard-code. Các bảng số đã được tính lại bằng script `tools/verify_balance.js` (đọc từ `data/balance.json`, thoát mã lỗi nếu điều kiện sai).

---

## 0. Nguyên tắc kiến trúc (ràng buộc bắt buộc)

1. **Sim tách khỏi UI.** Sim là pure function: `newState = step(state, actionQueue, tick)`. UI chỉ đọc state + đẩy action. Không side-effect trong sim.
2. **Tick rời rạc, fixed-timestep.** `tick = 1 giây real-time` (số tạm). Mọi thứ (sản xuất, di chuyển, tiêu thụ, giá) cập nhật theo tick. Vòng lặp tick dùng fixed-timestep accumulator: cố định `dt = 1s`, render nội suy khung hình giữa các tick. Có thể tăng tốc ×2, ×4 cho testing (vẫn deterministic vì chỉ gộp số tick, không đổi quy tắc sim).
3. **Deterministic.** Không dùng `Math.random()` trực tiếp. Dùng `RNG(seed)` có seed lưu trong state. Cùng seed + cùng input → cùng output. Hỗ trợ replay + multiplayer sau này.
4. **Toàn bộ tham số trong bảng** (`data/balance.json`). Không magic number rải rác.
5. **Không thêm tính năng ngoài scope.** Mọi đề xuất mới phải đưa vào mục "Backlog" (không có trong bản này).

---

## 1. Core loop & vòng chơi 15 phút

**Loop tổng:** Trồng trọt → Sản xuất → Vận chuyển đường biển → Giao dịch → Nâng cấp.

**Một vòng 15 phút (mục tiêu cho người chơi mới), đã mô phỏng thật bằng script:**

| Phút | Hành động chính | Cảm giác mong muốn |
|---|---|---|
| 0–2 | Xây 2 nông trại lúa + 1 cối xay + 1 lò bánh. Thuê 4 worker. | "Bắt đầu gọn, hiểu ngay" |
| 2–5 | Chờ mẻ bánh đầu, xây bến cá để có nguồn thu phụ. | Nhịp chờ ngắn (30–45s) |
| 5–8 | Tích lũy ~16 bánh mì (4 worker, mô phỏng thật tại tick 480). Chuẩn bị chuyến tau đầu. | "Đang sản xuất" |
| 8–11 | Chở ~16 bánh mì lên tàu, chạy sang cảng Oris (khoảng 300 ticks một chiều, đến tick ~780). | "Ra khơi" — điểm nhấn |
| 11–14 | Bán hàng, xem giá & trust, nhận hợp đồng đầu tiên từ Oris. | Học cơ chế cung-cầu |
| 14–15 | Dùng tiền mua ván gỗ + mở rộng 1 xưởng. | Cảm giác tiến bộ |

**Nguyên tắc thiết kế loop:**
- Mỗi 30–45s phải có ít nhất 1 sự kiện đáng chú ý (mẻ hàng xong, tàu cập cảng, giá đổi, NPC nhắn).
- Không có thời gian chết > 60s mà không có hành động.
- Người chơi luôn có ≥ 2 lựa chọn (bán cho ai / mua gì / mở rộng gì).

> Lưu ý: vòng 15 phút tập trung vào sản xuất + 1 chuyến tau đầu. Tăng cấp thành phố (cần dân số cao hơn) được hướng sang mục 10 (điều kiện thắng khả thi trong ≤ 3 giờ), không bắt buộc phải xảy ra trong vòng 15 phút đầu.

---

## 2. Hàng hóa & chuỗi sản xuất

10 mặt hàng, chia 3 tầng.

**Nguyên liệu thô:** Lúa mì, Gỗ, Cá, Bông, Mía.
**Sơ chế / Thành phẩm:** Bột mì, Ván gỗ, Vải, Rum.
**Hàng tiêu dùng cuối:** Bánh mì, Cá, Vải, Rum.

### 2.1 Bảng chuỗi sản xuất

| Công trình | Inputs | Output / chu kỳ | Chu kỳ (tick) | Worker slots | Kho nội bộ | Chi phí xây | Mở khoá cấp |
|---|---|---|---|---|---|---|---|
| Nông trại lúa | – | 1 Lúa mì | 30 | 2 | 20 | 200 | 1 |
| Cối xay | 1 Lúa mì | 1 Bột mì | 20 | 2 | 20 | 300 | 1 |
| Lò bánh | 1 Bột mì | 2 Bánh mì | 30 | 2 | 20 | 400 | 1 |
| Lâm trường | – | 1 Gỗ | 40 | 2 | 20 | 250 | 1 |
| Xưởng cưa | 1 Gỗ | 1 Ván gỗ | 20 | 2 | 20 | 350 | 1 |
| Bến cá | – | 1 Cá | 30 | 2 | 20 | 300 | 1 |
| Đồn điền bông | – | 1 Bông | 40 | 2 | 20 | 300 | 3 |
| Xưởng dệt | 1 Bông | 1 Vải | 30 | 2 | 20 | 400 | 4 |
| Đồn điền mía | – | 1 Mía | 40 | 2 | 20 | 300 | 5 |
| Xưởng rum | 1 Mía | 1 Rum | 45 | 2 | 20 | 400 | 5 |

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

**Ngày game:** `1 ngày game = 3600 tick` (vì 1 tick = 1s real-time → 1 ngày game ≈ 1 giờ real-time, số tạm).

**Dân số theo cấp thành phố:**

| Cấp | Dân số (pop) | Sức chứa kho / hàng (cap_per_good) |
|---|---|---|
| 1 | 200 | 5,000 |
| 2 | 500 | 10,000 |
| 3 | 1,000 | 15,000 |
| 4 | 2,500 | 20,000 |
| 5 | 5,000 | 25,000 |

**Tốc độ tăng dân (tính ngược từ điều kiện thắng ≤ 3 giờ):**
- Bắt đầu cấp 1, pop = 200.
- `growth_factor_per_day = 2.5` (tăng 150% / ngày game).
- Đạt cấp 4 (pop ≥ 2500) trong 3 ngày game = 3 giờ chơi.

| Ngày | Dân số | Cấp đạt được |
|---|---|---|
| 0 (khởi đầu) | 200 | Cấp 1 |
| 1 | 500 | Cấp 2 |
| 2 | 1,250 | Cấp 3 |
| 3 | 3,125 | Cấp 4 ✓ |

**Yêu cầu công trình & vàng mỗi cấp (dành cho slice):**

| Cấp | Pop | Công trình cần | Chi phí xây | Worker | Lương/ngày | Thu nhập faucet/ngày |
|---|---|---|---|---|---|---|
| 1 | 200 | 2× nong_tra_lua, 1× coi_xay, 1× lo_banh, 1× ben_ca | 1,400 | 4 | 576 | 14,400 |
| 2 | 500 | 3× nong_tra_lua, 2× coi_xay, 2× lo_banh, 1× ben_ca | 2,400 | 8 | 1,152 | 36,000 |
| 3 | 1,250 | 5× nong_tra_lua, 3× coi_xay, 4× lo_banh, 2× ben_ca | 4,200 | 14 | 2,016 | 90,000 |
| 4 | 3,125 | 8× nong_tra_lua, 5× coi_xay, 7× lo_banh, 3× ben_ca | 7,200 | 23 | 3,312 | 225,000 |

**Nhu cầu tiêu thụ mỗi tick:**
```
D[c][g] = (pop[c] / 1000) × demand_baseline[g]     (đơn vị/tick)
```
Luật **"thỏa mãn" chỉ xét các hàng tiêu dùng đã MỞ KHOÁ ở cấp hiện tại** và có thể sản xuất/mua trong slice:
- Cấp 1: chỉ Bánh mì (cá chưa khai thác vì bến cá cần worker riêng).
- Cấp 2+: Bánh mì + Cá.
- Cấp 4+: thêm Vải.
- Cấp 5+: thêm Rum.

Nguyên liệu thô & sơ chế (Lúa mì, Bột mì, Gỗ, Ván gỗ, Bông, Mía) **không** tiêu thụ trực tiếp bởi dân, nhưng vẫn có `S_ref` mặc định (`default_sref`) để tính giá.

**Giá gốc tham chiếu (số tạm):**

| Hàng | P_base (vàng/đơn vị) | Demand baseline (đơn vị/tick/1000 dân) | Loại |
|---|---|---|---|
| Lúa mì | 4 | 0.5 | nguyên liệu (không tiêu thụ trực tiếp) |
| Bột mì | 8 | 0 | sơ chế |
| Bánh mì | 20 | 1.0 | tiêu dùng cuối |
| Gỗ | 5 | 0.3 | nguyên liệu |
| Ván gỗ | 12 | 0.4 | sơ chế |
| Cá | 10 | 0.8 | tiêu dùng cuối |
| Bông | 8 | 0 | nguyên liệu |
| Vải | 25 | 0.5 | tiêu dùng cuối |
| Mía | 6 | 0 | nguyên liệu |
| Rum | 35 | 0.6 | tiêu dùng cuối |

Nguồn sự thật cho `S_ref`: nếu `demand_baseline > 0` thì `S_ref = D × 3600`; nếu `demand_baseline = 0` thì dùng `default_sref` từ `balance.json`. **Không có trường `consumable` mâu thuẫn.**

---

## 3. Mô hình giá cung – cầu

### 3.1 Ký hiệu

| Ký hiệu | Ý nghĩa |
|---|---|
| `g` | mặt hàng |
| `c` | thành phố/cảng |
| `P_base[g]` | giá gốc (bảng 2.2) |
| `S[c][g]` | tồn kho hiện tại của thành phố c |
| `S_ref[c][g]` | tồn kho tham chiếu: `D[c][g] × 3600` nếu có demand, ngược lại `default_sref` |
| `D[c][g]` | nhu cầu tiêu thụ mỗi tick = `pop/1000 × baseline` |
| `m` | hệ số giá, nội suy tuyến tính từ bảng tra (xem 3.2), clamp `[m_min, m_max]` |
| `m_min = 0.4`, `m_max = 2.0` | chặn dưới/trên (số tạm) |
| `spread = 0.05` | phí cảng (số tạm) |
| `P_display` | giá hiển thị (làm mượt) |
| `cap[c][g]` | sức chứa kho **mỗi hàng** (per-good), không phải tổng toàn kho |

**S_ref luôn < cap:** do `S_ref = D × 3600` và `cap` theo cấp (xem bảng 2.2), ta có `S_ref < cap` ở mọi cấp (đã kiểm chứng). **`cap` là mỗi hàng (per-good).**

### 3.2 Công thức giá (nội suy tuyến tính, không dùng hàm siêu việt)

Thay vì `pow()` hay hàm bậc thang, dùng **bảng tra anchor point + nội suy tuyến tính** (deterministic trên mọi engine, fixed-point friendly):

| stock_ratio = S / S_ref | m (hệ số giá) |
|---|---|
| 0.0 | 2.0 |
| 0.5 | 1.5 |
| 1.0 | 1.0 |
| 2.0 | 0.7 |
| 3.0 | 0.4 |

`ratio_max = 3.0` là anchor cuối (tương đương `cap/S_ref` lớn nhất có thể), đạt `m = 0.4 = m_min`. **Không dùng 9999.**

```
P_target[c][g] = P_base[g] × m( S[c][g] / max(S_ref[c][g],1) )

P_display[c][g] = P_display[c][g] + 0.1 × (P_target - P_display)   # làm mượt 10%/tick
```

`m(ratio)` được tính bằng nội suy tuyến tính giữa hai anchor point liền kề trong bảng trên, clamp vào `[0.4, 2.0]`.

- Tồn kho = tham chiếu (ratio=1) → giá = giá gốc (m=1).
- Khan hiếm → giá tăng (tối đa 2×). Dư thừa → giá giảm (tối thiểu 0.4×).
- Làm mượt 10%/tick tránh giá giật khi tàu đổ hàng ồ ạt.

### 3.3 Mô hình giao dịch: slippage tích phân theo khối lượng, KHÔNG cho player đặt giá

Player **không đặt giá**. Giá thực tế phụ thuộc vào khối lượng giao dịch (slippage) và mức giá thị trường `P_display`.

**Cửa sổ slippage:** `N = 300 tick` (số tạm). Trong mỗi cửa sổ, theo dõi khối lượng đã bán/mua cộng dồn `Q_cum` của từng hàng tại từng cảng. Độ sâu thị trường dựa trên `S_ref`, không phải `S`.

**Hàm slippage bán (tích phân):**
```
f_sell(r) = 1.0 - 0.5 × r,  clamp vào [0.5, 1.0]       // r = Q_cum / S_ref
slippage_sell(q0, q1) = trung bình của f_sell(r) trên khoảng [q0/S_ref, q1/S_ref]
                        = (tích phân của f_sell) / (q1 - q0)
```

**Hàm slippage mua (tích phân):**
```
f_buy(r) = 1.0 + 0.5 × r,  clamp vào [1.0, 1.5]
slippage_buy(q0, q1) = trung bình của f_buy(r) trên khoảng [q0/S_ref, q1/S_ref]
```

**Bán cho cảng:**
```
P_sell_unit(Q) = P_display × (1 - spread) × slippage_sell(Q_cum, Q_cum + Q)
Tiền nhận = Q × P_sell_unit(Q)
Q ≤ kho hàng của người chơi (KHÔNG phải tồn kho cảng)
```

**Mua từ cảng:** đối xứng với `slippage_buy`.

**Tính chất tích phân:** nếu chia một lệnh bán lớn thành nhiều lệnh nhỏ, tổng tiền nhận bằng lệnh bán một cục (tích phân là cộng dồn). **Chia lệnh không được rẻ hơn bán cục.**

**Bán phá giá:** được định nghĩa bởi **tác động khối lượng**, không bởi giá player đặt:
```
Bán phá giá  ⟺  (Q_cum trong cửa sổ N tick) / S_ref[c][g]  >  1.0
```
Nói cách khác: chỉ bị coi là "bán phá giá" khi khối lượng bán cộng dồn trong cửa sổ vượt quá tồn kho tham chiếu của cảng (cảng đang dư hàng). Bán 1 đơn vị lúc chợ dư hàng (`Q_cum/S_ref` rất nhỏ) **không bao giờ bị phạt**.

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
- Thu nhập faucet từ dân consuming hàng tiêu thụ: mỗi tick, thành phố nhà chuyển cho người chơi `D × P_base × k` (k = 1.0), không lấy từ ngan kho Oris. Đây là **faucet chính**.

**Vàng ra (player):**

| Mục | Số tạm | Ghi chú |
|---|---|---|
| Xây Nông trại lúa | 200 | /công trình |
| Xây Cối xay | 300 | /công trình |
| Xây Lò bánh | 400 | /công trình |
| Xây Lâm trường | 250 | /công trình |
| Xây Xưởng cưa | 350 | /công trình |
| Xây Bến cá | 300 | /công trình |
| Lương worker | 0.04 | /worker/tick |
| Phi giữ tàu | 0.5 | /tau/tick |
| Mua tàu mới | 5000 | /tau (khối lượng 50) |
| Thuế tuyến (Maren) | 2% | giá trị hàng qua vùng (chưa có slice) |
| Lãi vay ngân hàng | 1% | /ngày game, tối đa vay 20,000 |

**Ngân khố mỗi thành phố:** mỗi cảng/NPC tự quản `gold` riêng. Thị trưởng Oris khởi đầu 100,000 (ngân khố thành phố) **chỉ dùng cho market maker + hợp đồng**, không phải nguồn vàng cho người chơi. Nạp lại từ thuế dân cư (`pop × 0.01` vang/ngày game).

### 4.4 Schema hợp đồng

| Trường | Ý nghĩa |
|---|---|
| `id` | mã hợp đồng |
| `npc` | ID NPC ban hành |
| `item` | ID mặt hàng |
| `quantity` | số lượng yêu cầu |
| `price_per_unit` | giá đơn vị |
| `deadline_tick` | hạn nộp |
| `advance_pct` | % ứng trước |
| `reward_trust` | +trust khi hoàn thành |
| `penalty_trust` | −trust khi phá |

### 4.5 Điều kiện market maker (Thị trưởng Oris)

```
nếu S[c][g] > 2 × S_ref[c][g]:   Oris mua vào ở P_min (giá sàn)
nếu S[c][g] < 0.5 × S_ref[c][g]: Oris bán ra ở P_max (giá strop)
```
Ngân sách của Oris: ngân khố thành phố (100,000 vàng khởi đầu), được nạp lại từ thuế dân cư mỗi ngày game.

---

## 5. Quan hệ người chơi – NPC

### 5.1 Biến reputation / trust

- Mỗi NPC có `trust ∈ [-100, +100]`, khởi đầu **0**.
- **Không decay mỗi tick.** Cơ chế **"quên"**: nếu không tương tác với NPC trong 1 ngày game (3600 tick), `trust ×= 0.95` (đổ 5% về 0), áp dụng 1 lần/ngày game.
- **Cập nhật:** cộng dồn theo bảng sự kiện dưới đây, mỗi lần thực hiện.

### 5.2 Bảng sự kiện & Δtrust

| Sự kiện | ΔTrust | Điều kiện / ghi chú |
|---|---|---|
| Giao dịch thành công | +1.0 mỗi 100 vàng | tính theo trị giá giao dịch thực |
| Hoàn thành hợp đồng đúng hạn | +10 | mỗi hợp đồng (mở nếu trust ≥ 0) |
| Tặng quà (hàng hóa) | +5 | giới hạn 1 lần/NPC/ngày game |
| Trả nợ đúng hạn | +3 | nếu có vay |
| Bán phá giá (Q_cum/S_ref > 1.0 trong cửa sổ) | −5/lần, thêm −1 mỗi 500 vàng trị giá | xác định bởi khối lượng, không phải player đặt giá |
| Không nộp thuế tuyến | −20 | 1 lần |
| Phá hợp đồng | −20 | |
| Chặn tuyến của NPC | −15 | |
| Tấn công tàu NPC | −30 | mỗi lần |
| **Tin đồn lan** (NPC A chia sẻ với NPC B/C/D) | −10/mỗi NPC bị ảnh hưởng | khi player phá hợp đồng hoặc gây chiến với 1 NPC |

### 5.3 Chặn lỗ hổng & wash trading

- **Cap mỗi sự kiện:** |Δtrust| ≤ 20 (một sự kiện không thể lanza trust quá 20 điểm).
- **Cap mỗi ngày game/NPC:** |Δtrust| ≤ 40 (chặn spam giao dịch nhỏ để rửa trust trong 1 ngày).
- **Quên:** `trust ×= 0.95` mỗi ngày game nếu không tương tác → trust cũ gradually bong bóng.

### 5.4 Hệ quả theo ngưỡng trust (khoảng liên tục [min, max), không cliff)

| Trust | Trạng thái | Hệ quả |
|---|---|---|
| [−100, −70) | Chiến tranh kinh tế | Không bán bất kỳ cảng nào, tấn công mọi tàu player |
| [−70, −30) | Cấm vận một phần | +15% giá mua, không bán hàng cho player ở cảng chính, chặn tuyến, tấn công nếu player > 3 tàu, thu thuế 5% |
| [−30, 0) | Cẩn thận | +5% giá mua, không có hợp đồng mới |
| [0, 60) | Bình thường | Giá chuẩn; hợp đồng mới mở nếu trust ≥ 0 |
| [60, 80) | Thân thiết | −10% giá mua, ưu tiên nhận hợp đồng |
| [80, 100] | Liên minh | −15% giá mua, chia sẻ tầm nhìn (thấy giá cảng NPC trong 2 ngày tới), ký hợp đồng độc quyền |

> Dùng khoảng liên tục `[min, max)`, không có lỗ hổng số nguyên (ví dụ không có vắng tại −1). Từ 0 xuống −1 chỉ thay đổi từ "giá chuẩn" sang "+5% giá mua, không hợp đồng mới" — thay đổi nhẹ, không bị khóa cửa toàn bộ cảng.

### 5.5 Sáu tình huống cụ thể (tính toán từng bước)

Mốc thời gian: 15 phút = 900 tick = 0.25 ngày game. 1 giờ = 3600 tick = 1 ngày game. Tàu sức chứa 50 đơn vị, quãng đường 300 ticks một chiều.

**TH1 — Player bán bánh mì vượt S_ref ở cảng Oris (trong slice)**
- `P_base[bánh mì] = 20`. Oris tồn kho `S = 200`, `S_ref = 720` (cấp 1, D = 0.2/tick).
- Tỷ lệ `S/S_ref = 200/720 = 0.278`. Tra bảng m: giữa 0.0 (m=2.0) và 0.5 (m=1.5) → `m ≈ 1.75`. `P_display ≈ 20 × 1.75 = 35` vàng.
- Player bán `Q = 16` bánh mì (tại tick 480, mô phỏng thật với 4 worker).
  - `Q_cum/S_ref = 16/720 = 0.022 < 1.0` → **KHÔNG bị coi là phá giá** (chỉ vượt S_ref mới phá giá).
  - Slippage rất nhỏ (r ≈ 0.02). `P_sell_unit ≈ 35 × 0.95 × 0.99 ≈ 32.9`.
  - Tiền nhận = `16 × 32.9 = 526` vàng.
  - Δtrust = `+1.0 × (526/100) = +5.3` (giao dịch thành công, không phải phá giá).
- **Sau 10 phút:** trust tăng, không có phạt.
- **Sau 1 giờ:** nếu player tiếp tục bán qua S_ref liên tục, trust bị −5/lần → có thể xuống cẩn thận.

**TH2 — Player cứu đói thành phố Oris**
- Oris thiếu bánh mì (`S < 0.2 × S_ref`). Player giao 50 bánh mì khẩn cấp.
- Đây vừa hoàn thành hợp đồng (+10), vừa tặng quà (+5) → Δtrust = **+15**. trust: `0 → +15` (chưa chạm cap 40/ngày).
- **Sau 10 phút:** Oris đề nghị hợp đồng độc quyền 500 bánh mì/tuần, giá +10% thị trường.
- **Sau 1 giờ:** sau nhiều lần giao cứu trợ, trust đạt ~+25–35 → "Bình thường" gần "Thân thiết". Có đường lên liên minh (80) qua nhiều session.

**TH3 — Player không nộp thuế tuyến cho Maren**
- Tàu đi qua vùng Maren không trả 2% thuế, 3 lần.
- Mỗi lần −20 → lý thuyết −60, nhưng **cap 40/ngày game** → trust: `0 → -40` trong ngày game đầu.
- **Sau 10 phút:** Maren cảnh báo, đặt tàu tuần tra 1 tuyến.
- **Sau 1 giờ:** trust ≈ -55 (khoảng [−70, −30), cấm vận một phần). Maren phong tỏa tuyến chính: mất 30% lưu lượng, player đi vòng +40% thời gian.

**TH4 — Player tặng quà cho Roka**
- Tặng 20 Ván gỗ → Δtrust **+5** (1 lần/ngày game). trust: `0 → +5`.
- **Sau 10 phút:** Roka bán nguyên liệu thô cho player -5%.
- **Sau 1 giờ:** sau các lần tặng/giao dịch lặp, trust đạt ~+20 → Roka đề nghị liên doanh đồn điền, chia 50/50 sản lượng; +20% sản lượng bông của player.

**TH5 — Player phá hợp đồng với Oris (NPC trong slice)**
- Nhận hợp đồng 200 Vải nhưng không giao đúng hạn → Δtrust **−20**. trust: `0 → -20` (khoảng [−30, 0), cẩn thận).
- **Sau 10 phút:** Oris không gửi hợp đồng mới trong 10 phút.
- **Sau 1 giờ:** Oris lan tin đồn sang 3 NPC còn lại → mỗi NPC −10 trust (quy tắc "tin đồn lan"). Player trust Oris -20, mỗi NPC khác -10. Mất ~30% cơ hội hợp đồng trong 1 giờ.

**TH6 — Player bán rum khiến Maren tấn công (tình huống end-game, nhiều tàu)**
- `P_base[rum] = 35`. Giả sử cảng dư rum: `S/S_ref = 3.0` → `m = 0.4` → `P_display = 35 × 0.4 = 14` vàng.
- Tàu sức chứa 50. Player bán `Q = 50` rum/lần. Nếu Q_cum/S_ref > 1.0 → **bị coi là phá giá**.
- Giả sử cảng S_ref = 1000, player đã bán 1100 rum (Q_cum/S_ref = 1.1 > 1) → PHA GIÁ.
- Δtrust = `−5` (phá giá) `− floor(trị_giá/500)`. Trị giá = 1100 × 14 ≈ 15,400 → `−5 − 30 = −35`, nhưng **cap sự kiện 20** → −20. trust: `0 → -20`.
- **Sau 10 phút:** Maren cảnh báo bằng thư.
- **Sau 1 giờ:** Maren tấn công tàu player đi qua vùng (−30, quy tắc "tấn công tàu NPC" áp dụng ngược khi player là mục tiêu) → trust ≈ -50 (khoảng [−70, −30), cấm vận một phần). Mất 50% hàng trên tàu nếu bị tấn công thành công.

---

## 6. Kinh tế tàu (kiểm chứng bằng script)

**Chuyến khứ hồi 600 ticks (300 một chiều), tải 50 đơn vị, tại giá gốc:**

| Mục | Giá trị | Ghi chú |
|---|---|---|
| Doanh thu (50 bánh mì × 20 vàng) | 1,000 vàng | tại P_base |
| Chi phí sản xuất (50 × 4 vang) | 200 vàng | 1 bánh = 4 vang tại P_base |
| Phi giữ tàu (600 tick × 0.5 vang) | 300 vàng | upkeep_per_tick = 0.5 |
| **Lợi nhuận** | **500 vang** | **biến loi = 50% ≥ 20%** ✓ |

**Mô phỏng sản lượng thực tế trong 900 ticks (slice):**

| Worker | Tick 300 (phút 5) | Tick 480 (phút 8) | Tick 900 (phút 15) |
|---|---|---|---|
| 4 worker (2 nong, 1 coi, 1 lo) | 10 bánh mì | 16 bánh mì | 30 bánh mì |
| 8 worker (2 nong×2, 1 coi×2, 1 lo×2) | 18 bánh mì | 30 bánh mì | 58 bánh mì |

- Với 4 worker tại phút 8: ~16 bánh mì, đủ cho chuyến tau đầu (tau có thể chở ít hơn 50).
- Với 8 worker tại phút 8: 30 bánh mì, đầy một chuyến tau.

**Kết luận:** chuyến tau khứ hồi 600 ticks tại giá gốc có lãn ≥ 20% với tải 50, sau khi tính phí giữ tàu và chi phí sản xuất.

---

## 7. Dòng tiền vàng (toàn hệ)

### 7.1 Faucet (nguồn vàng vào)

| Loại faucet | Công thức | Tham số | Mô tả |
|---|---|---|---|
| Thanh toán của dân | `D[c][g] × P_base[g] × k` | k = 1.0 | Mỗi tick, thành phố nhà trả người chơi khi đủ hàng tiêu thụ D. **Nguồn faucet chính, không lấy từ ngan kho Oris.** |

### 7.2 Sink (nguồn vàng ra)

| Loại sink | Mô tả |
|---|---|
| Chi phí xây | Chi phí xây công trình |
| Lương worker | 0.04 vang/worker/tick |
| Phi giữ tàu | 0.5 vang/tau/tick |
| Thuế tuyến | 2% giá trị hàng (Maren) |

### 7.3 Tổng vàng lưu thông theo ngày (theo cấp thành phố)

| Cấp | Pop | Faucet/ngày | Sink/ngày | Net/ngày |
|---|---|---|---|---|
| 1 | 200 | 14,400 | 576 | 13,824 |
| 2 | 500 | 36,000 | 1,152 | 34,848 |
| 3 | 1,250 | 90,000 | 2,016 | 87,984 |
| 4 | 3,125 | 225,000 | 3,312 | 221,688 |

### 7.4 Chứng minh điều kiện thắng 80,000 vàng khả thi trong 3 giờ

Tổng faucet trong 3 ngày game (3 giờ chơi) = 14,400 + 36,000 + 90,000 = **140,400 vàng** > 80,000 vàng. Điều kiện thắng vàng khả thi mà không cần rút từ ngan kho Oris.

**Ngan kho Oris:** chỉ dùng cho market maker + hợp đồng, nạp lại từ thuế dân cư (`pop × 0.01` vang/ngày game). Không liên quan đến việc người chơi đạt 80,000 vàng.

---

## 8. Điều kiện thắng / thua & chống death spiral

### 8.1 Thắng (số tạm, end-game)
Đạt **cả 3** điều kiện (khả thi trong ≤ 3 giờ chơi):

1. Vàng ≥ **80,000**.
2. Liên minh với ≥ **2/4** NPC (trust ≥ 80).
3. Thành phố nhà đạt cấp **4** (dân số ≥ 2500, đạt được sau 3 ngày game).

→ Mở màn hình "Thống đốc thương cảng".

### 8.2 Thua
- **Phá sản:** vàng < 0 liên tục 300 tick (5 phút).
- **Cấm vận toàn diện:** ≥ 3 NPC có trust < -80 đồng thời.
- **Mất thành phố:** dân số nhà < 100 trong 600 tick.

### 8.3 Chống death spiral

| Cơ chế | Kích hoạt | Tác dụng |
|---|---|---|
| **Câu cá cơ bản** | Luôn có | Nguồn thu tối thiểu (bán Cá ở cảng nhà, giá sàn) |
| **Vay ngân hàng** | vàng < 2000 | Vay tối đa 20,000, lãi 1%/ngày game |
| **Hợp đồng cứu trợ** | vàng < 1000 | Oris đề nghị hợp đồng nhỏ (50 hàng), ứng trước 30% |
| **Giảm thuế** | trust < -30 với 2 NPC | Thuế tuyến giảm 50% trong 10 phút |
| **Bảo vệ tàu** | player < 3 tàu | NPC không tấn công (tránh wipe-out) |
| **Cảnh báo sớm** | vàng < 5000 hoặc trust giảm nhanh | Popup + gợi ý hành động |

---

## 9. Vertical Slice — định nghĩa tối thiểu

**Mục tiêu:** chơi được 1 vòng 15 phút, cảm nhận đủ loop cốt lõi, tách sim/UI rõ ràng.

**Có trong vertical slice:**
- 1 bản đồ 64×64 tile, 1 vùng biển.
- 2 cảng: **Nhà** (player) và **Trung lập** (Oris).
- 1 tàu player (sức chứa 50 đơn vị, tốc độ 1 tile/tick, quãng đường 300 ticks giữa 2 cảng).
- 6 công trình: Nông trại lúa, Cối xay, Lò bánh, Lâm trường, Xưởng cưa, **Bến cá** (mở khoá cấp 1, khớp với vòng 15 phút).
- 5 mặt hàng: Lúa mì, Bột mì, Bánh mì, Ván gỗ, **Cá**.
- 1 NPC hoạt động đầy đủ: **Thị trưởng Oris** (market maker + hợp đồng).
- UI: xây dựng, quản lý kho, trade panel, thanh trust Oris, log sự kiện.
- Save/load 1 slot.
- Hệ thống tick 1 giây, fixed-timestep, sim pure function, deterministic (seed trong save). **Sim chạy client-side cho single-player** (không cần server trả state mỗi tick, không dùng lockstep P2P trong bản này).

**Không có trong vertical slice:**
- 3 NPC còn lại (Vela, Roka, Maren), tuyến hàng hải phức tạp, combat hải quân, multiplayer.
- Nhiều bản đồ, nhiều thành phố.
- Công trình: Đồn điền bông (cấp 3), Xưởng dệt (cấp 4), Đồn điền mía (cấp 5), Xưởng rum (cấp 5).

**Tiêu chí "thấy vui":** người chơi mới hoàn thành 1 chuyến hàng + 1 hợp đồng trong ≤ 15 phút mà không cần hướng dẫn ngoài.

---

## 10. Giả định chưa chắc & rủi ro cân bằng

| # | Giả định | Rủi ro | Cách kiểm chứng |
|---|---|---|---|
| 1 | 15 phút đủ để hoàn thành loop | Người chơi thấy chậm/không kịp | Playtest 5 người mới, đo thời gian mẻ đầu |
| 2 | Nội suy m tuyến tính cho cảm giác giá hợp lý | Giá giật hoặc quá phẳng | Test bảng giá 1000 tick, chỉnh anchor point |
| 3 | Spread 5% + slippage đủ làm sink | Lạm phát vàng về late | Mô phỏng 10,000 tick, xem tổng vàng lưu thông |
| 4 | Cap trust 40/ngày + quên 5%/ngày đủ | Trust khó lên / khó xuống / wash trading | Test 6 tình huống, đo trust curve |
| 5 | 4 NPC đủ đa dạng | NPC trùng hành vi | Log hành vi 1 giờ, đếm action distribution |
| 6 | Player không bị overwhelm bởi 5 hàng slice | Bỏ cuộc sớm | Test onboarding, mở khoá dần |
| 7 | 1 tàu + sức chứa 50 đủ cho slice | Chờ tau lâu | Đo idle time > 60s |
| 8 | Death spiral protection đủ | Vẫn có thể kẹt | Fuzz test 1000 ván giả lập, xem % thua < 5% |
| 9 | Lãi ≥ 20% tại P_base đủ khuyến khích sản xuất | Người chơi không sản xuất, chỉ buôn | Test mô phỏng 100 ván, kiểm tra tỷ lệ sản xuất/buôn |

---

## 11. Art Direction

**Phong cách:** 2D isometric, cartoon tươi sáng kiểu casual farming mobile. Sprite render sẵn từ mô hình 3D low-poly (Blender export PNG). **Chỉ lấy cảm hứng phong cách chung — không sao chép asset, bảng màu, hay bố cục của bất kỳ game cụ thể nào.**

### 11.1 Thông số kỹ thuật

| Hạng mục | Giá trị |
|---|---|
| Tile | 64 × 32 px (isometric **2:1**) |
| Góc camera | **26.565°** elevation cố định (atan(1/2), khớp tile 2:1), không xoay |
| Hướng nhìn | 4 hướng cố định cho công trình (mặc định hướng Đông-Nam) |
| Render | Sprite atlas PNG, pack bằng TexturePacker, dùng Spine cho animation nhẹ (cờ, khói) |
| Tỷ lệ | 1 tile = 1 ô xây dựng; công trình chiếm 1×1 hoặc 2×2 tile |
| Độ phân giải mục tiêu | 1280×720 (desktop), 1920×1080 (mobile landscape) |

### 11.2 Bảng màu chủ đạo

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

### 11.3 Asset tối thiểu cho vertical slice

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

## 12. UX cho kinh tế (dành cho người chơi casual)

**Nguyên tắc:** không hiển thị công thức, chỉ hiển thị **kết quả + xu hướng + lời khuyên**.

### 12.1 Hiển thị giá

- Mỗi mặt hàng có **1 dòng giá** ở trade panel: `Bánh mì — 22 vàng ▲ +10%`.
- Màu: **xanh** = giá tốt để bán (≥ P_base), **đỏ** = giá thấp (< P_base × 0.8), **vàng** = trung tính.
- Mũi tên ▲▼■ theo xu hướng 30 tick gần nhất (so sánh trung bình).
- **Sparkline** nhỏ 30 tick cuối trong tooltip — cho người chơi thích chiều sâu.
- Tooltip khi hover: *"Bán ở đây được +12% so với cảng nhà. Cảng đang thiếu hàng."*
- Không cho player nhập giá hand-made; giá hiển thị là giá hệ thống tính theo slippage (mục 3.3).

### 12.2 Hiển thị trust NPC

- Thanh 3 màu liên tục: đỏ (âm) → vàng (0) → xanh (dương).
- Kèm **emoji mặt** (☹ 😐 🙂 😄) để đọc nhanh.
- Tooltip: *"Oris tin bạn. Bạn được giảm 10% giá mua."*
- Khi trust thay đổi đột ngột (|Δ| ≥ 10), hiện **popup nhỏ** với icon và 1 dòng giải thích.

### 12.3 Hiển thị hệ lụy

- **Cảnh báo sớm:** khi trust NPC sắp rơi ngưỡng (còn ≤ 5 điểm), hiện icon ⚠ cạnh tên NPC.
- **Hậu quả đã xảy ra:** log sự kiện dạng *"Oris đã phong tỏa tuyến Bắc. Lưu lượng -30%."* — ngắn, không thuật ngữ.
- **Gợi ý hành động:** khi trust thấp, hiện nút "Tặng quà" / "Xin lỗi" / "Trả nợ" ngay trong panel NPC.

### 12.4 Onboarding kinh tế

- **Lần đầu mở trade panel:** popup 1 lần: *"Giá thay đổi theo cung-cầu. Bán nhiều → giá giảm. Cảng thiếu hàng → giá tăng."* kèm hình minh hoạ 3 trạng thái.
- **Lần đầu trust giảm:** popup: *"NPC nhớ những gì bạn làm. Bán quá nhiều hàng một lúc làm giá xuống và họ mất lòng."*
- Không tutorial dài dòng; học qua hành động.

### 12.5 Nguyên tắc "không mất chiều sâu"

| Casual thấy | Pro thấy (qua tooltip / log) |
|---|---|
| Giá + màu + xu hướng | Sparkline 30 tick, so sánh 2 cảng |
| Trust thanh + emoji | Δtrust gần nhất và lý do |
| Cảnh báo ⚠ | Ngưỡng cụ thể sắp chạm |
| Hợp đồng 1 nút nhận | Điều khoản, phạt, thời hạn |
| Lời khuyên "nên bán" | Công thức ngầm (không hiện) |

---

## 13. Ghi chú triển khai (tóm tắt cho dev)

- `sim/` chứa state + step function thuần, không import UI lib. **Chạy client-side cho single-player.**
- `data/balance.json` chứa toàn bộ bảng số ở trên (bao gồm bảng tra `m`, cap kho, chi phí xây, lương, …).
- `ui/` chỉ đọc state, đẩy action vào queue; sim xử lý queue mỗi tick.
- Tick loop: **fixed-timestep**, `dt = 1000ms`, accumulator + render nội suy. Có thể tăng tốc ×2, ×4 cho testing.
- Save: serialize state (JSON) + seed + tick count. Load: replay từ seed nếu cần verify.
- Multiplayer (tương lai): có thể thêm lockstep P2P hoặc server-authoritative, nhưng **không dùng trong v0.5 single-player**.

---

## 14. NPC policy interface (rule-based baseline, ML thay được)

Mỗi NPC triển khai cùng một interface policy, cho phép thay rule-based bằng ML (RL) mà không đổi sim.

### 14.1 Observation (đầu vào policy của NPC)

| Trường | Ý nghĩa |
|---|---|
| `prices[c][g]` | giá hiển thị tại tất cả cảng (đã làm mượt) |
| `stocks[c][g]` | tồn kho từng cảng |
| `self.gold`, `self.ships`, `self.inventory` | tài sản bản thân |
| `trust[player]`, `trust[other_NPC]` | quan hệ |
| `contracts.active` | hợp đồng đang giữ |
| `tick`, `day` | thời điểm trong ngày game |

### 14.2 Action space (hành động có thể chọn)

- `TRADE(c_from, c_to, g, qty)` — mua tại c_from, bán tại c_to (dùng tàu).
- `PRODUCE(building)` — mở/bật công trình.
- `BUILD(building, tile)` — xây công trình mới.
- `OFFER_CONTRACT(player, g, qty, price, deadline)` — gửi hợp đồng.
- `GIFT(player, g, qty)` — tặng quà.
- `TAX_ACTION(player_zone)` — thu thuế / chặn tuyến (Maren).
- `WAIT` — không làm gì (lưu vốn).

### 14.3 Reward (mục tiêu tối ưu, khác theo vai trò)

| NPC | Reward hàm (số tạm) |
|---|---|
| **Vela** | + lợi nhuận arbitrage, - rủi ro (tàu bị chặn), - slippage |
| **Roka** | + sản lượng xuất, - giá thành, + thị phần |
| **Maren** | + thu thuế thu được, + kiểm soát tuyến, - trust player nếu quá tệ |
| **Oris** | + dân số thành phố, + phúc lợi (hàng tiêu dùng đủ), - khiếu nại |

### 14.4 Triển khai

- **Baseline:** rule-based (tính utility mỗi tick theo mục 4, chọn action score cao nhất, tie-break `id`). Deterministic, không cần train.
- **ML thay thế:** cùng observation/action/reward interface; train RL (ví dụ PPO)离线, sau đó suy luận (inference) trong sim mỗi tick. Sim không biết bên trong là rule hay ML — chỉ gọi `policy.act(obs) → action`.

---

## Backlog (tính năng để sau, KHÔNG làm trong v0.5)

- 3 NPC còn lại (Vela, Roka, Maren) hoạt động đầy đủ.
- Nhiều thành phố & tuyến hàng hải thực sự.
- Combat hải quân, chiến hạm.
- Multiplayer / lockstep P2P (chỉ sau khi ổn định single-player).
- Công trình cấp 3–5 (Đồn điền bông, Xưởng dệt, Đồn điền mía, Xưởng rum) trong slice.
- ML policy huấn luyện online (chỉ interface đã chuẩn bị ở mục 14).

---

*Hết tài liệu v0.5. Mọi số liệu đánh dấu "(số tạm)" cần được cân bằng lại trong playtest đầu tiên. Bảng số kèm script kiểm chứng: `tools/verify_balance.js` (đọc từ `data/balance.json`, thoát mã lỗi nếu điều kiện sai).*
