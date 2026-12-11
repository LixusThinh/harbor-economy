# GDD — Game Xây Dựng Kinh Tế Nông Trại + Hàng Hải (2D, Web/Mobile)

**Phiên bản:** 0.1 (vertical slice)
**Thể loại:** Xây dựng – kinh tế – quản lý
**Nền tảng:** Web (desktop) + Mobile (portrait-friendly landscape)
**Chế độ:** Single-player, 1 người chơi + 4 NPC. Multiplayer để sau.
**Cảm hứng lối chơi:** chain sản xuất + trade route + city growth (KHÔNG sao chép tên/art/level/nhân vật của bất kỳ game nào).

> Quy ước: mọi con số ghi `(số tạm)` là giả định cần cân bằng lại qua playtest. Toàn bộ tham số nằm trong `data/balance.json` (hoặc Google Sheet export), không hard-code.

---

## 0. Nguyên tắc kiến trúc (ràng buộc bắt buộc)

1. **Sim tách khỏi UI.** Sim là pure function: `newState = step(state, actionQueue, tick)`. UI chỉ đọc state + đẩy action. Không side-effect trong sim.
2. **Tick rời rạc.** `tick = 1 giây real-time` (số tạm). Mọi thứ (sản xuất, di chuyển, tiêu thụ, giá) cập nhật theo tick.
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

**Giá gốc tham chiếu (số tạm, dùng để tính giá thị trường):**

| Hàng | P_base (vàng/đơn vị) | Demand baseline (đơn vị/tick/1000 dân) |
|---|---|---|
| Lúa mì | 4 | 0.5 |
| Bột mì | 8 | – (không tiêu thụ trực tiếp) |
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
| `P_base[g]` | giá gốc (bảng trên) |
| `S[c][g]` | tồn kho hiện tại của thành phố c |
| `S_ref[c][g]` | tồn kho tham chiếu (≈ 3 ngày tiêu thụ) = `D[c][g] × 3 × 60 × 60` (tick) |
| `D[c][g]` | nhu cầu tiêu thụ mỗi tick (dân số × demand_baseline) |
| `β` | độ nhạy giá, mặc định `0.6` (số tạm) |
| `m` | hệ số giá, clamp trong `[m_min, m_max]` |
| `m_min = 0.4`, `m_max = 2.0` | chặn dưới/trên (số tạm) |
| `P_target` | giá mục tiêu lý thuyết |
| `P_display` | giá hiển thị (đã làm mượt) |

### 3.2 Công thức

```
P_target[c][g] = P_base[g] × clamp( (S_ref[c][g] / max(S[c][g], 1))^β , m_min, m_max )

P_display[c][g] = P_display[c][g] + 0.1 × (P_target - P_display)     # làm mượt mỗi tick
```

- Tồn kho = tham chiếu → giá = giá gốc (m = 1).
- Khan hiếm → giá tăng (tối đa 2×).
- Dư thừa → giá giảm (tối thiểu 0.4×).
- Làm mượt 10%/tick tránh giá giật khi tàu cập cảng đổ hàng ồ ạt.

**Giá mua/bán:**
- Player **bán** cho cảng: `P_sell = P_display × (1 - spread)` với `spread = 0.05` (số tạm).
- Player **mua** từ cảng: `P_buy = P_display × (1 + spread)`.
- Chênh lệch spread là phí cảng (sink vàng, chống lạm phát).

### 3.3 Cơ chế chống lạm phát / sụp thị trường

| Cơ chế | Mô tả | Tham số (số tạm) |
|---|---|---|
| **Clamp giá** | Không cho giá vượt 2× hoặc dưới 0.4× giá gốc | `m_min=0.4`, `m_max=2.0` |
| **Tiêu thụ dân cư** | Mỗi tick dân thành phố ăn/uống 1 lượng `D[c][g]` → hàng tồn giảm tự nhiên | theo dân số |
| **Hao hụt nông sản** | Lúa mì, Cá, Bông, Mía giảm 0.5%/tick nếu tồn > S_ref | `decay=0.005` |
| **Market maker (Thị trưởng)** | NPC Thị trưởng tự mua vào ở `P_min` khi `S > 2×S_ref` và bán ra ở `P_max` khi `S < 0.5×S_ref` | `trigger` |
| **Sink vàng** | Phí cảng (spread), thuế tuyến (Đô đốc), lương worker | – |
| **Giới hạn kho** | Mỗi cảng có sức chứa tối đa → không cho tích trữ vô hạn | `cap_city = 5000` (số tạm) |

---

## 4. Bốn NPC

Mỗi NPC là 1 agent có state riêng: `gold`, `ships`, `reputation` (với player), `inventory`, `strategy`. Hành vi deterministic: tính utility mỗi tick, chọn action có score cao nhất (có tie-break theo `id`).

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

---

## 5. Quan hệ người chơi – NPC

### 5.1 Biến reputation / trust

- Mỗi NPC có `trust ∈ [-100, +100]`, khởi đầu 0.
- **Decay:** mỗi tick, `trust += sign(0 - trust) × 0.05` (số tạm) — kéo dần về 0.
- **Cập nhật:** cộng dồn theo bảng hành động dưới đây, mỗi lần thực hiện.

### 5.2 Bảng hành động & Δtrust

| Hành động | ΔTrust | Điều kiện / ghi chú |
|---|---|---|
| Giao dịch thành công | +0.5 mỗi 100 vàng | tính theo giá trị giao dịch |
| Hoàn thành hợp đồng đúng hạn | +10 | mỗi hợp đồng |
| Tặng quà (hàng hóa) | +5 | giới hạn 1 lần/NPC/ngày game |
| Trả nợ đúng hạn | +3 | nếu có vay |
| Bán phá giá vào cảng NPC | -2 / tick | khi player bán giá < 0.7 × P_base |
| Không nộp thuế tuyến | -20 | 1 lần |
| Phá hợp đồng | -20 | |
| Chặn tuyến của NPC | -15 | |
| Tấn công tàu NPC | -30 | mỗi lần |

### 5.3 Hệ quả theo ngưỡng trust

| Trust | Trạng thái | Hệ quả |
|---|---|---|
| ≥ 80 | Liên minh khả dụng | -15% giá mua, chia sẻ tầm nhìn (thấy giá cảng NPC trong 2 ngày tới), ký hợp đồng độc quyền |
| 60–79 | Thân thiết | -10% giá mua, ưu tiên nhận hợp đồng |
| 20–59 | Bình thường | giá chuẩn |
| 0–19 | Cảnh giác | +5% giá mua, không có hợp đồng mới |
| -30 đến -1 | Cấm vận một phần | +15% giá mua, không bán hàng cho player ở cảng chính |
| -70 đến -31 | Trả đũa | Chặn tuyến, tấn công tàu player (nếu player > 3 tàu), thu thuế 5% |
| < -70 | Chiến tranh kinh tế | Đóng toàn bộ cảng, tấn công mọi tàu player |

### 5.4 Sáu tình huống cụ thể (10 phút & 1 giờ)

**TH1 — Player bán phá giá bánh mì ở cảng Vela**
- *Hành động:* Player bán 100 bánh mì với giá 0.6 × P_base.
- *ΔTrust:* -2/tick → tổng -20 sau 10 tick bán.
- *Sau 10 phút:* Vela hạ giá đối ứng, giá bánh mì cảng Vela giảm 25%; biên lợi nhuận player giảm 8%. Vela gửi cảnh báo.
- *Sau 1 giờ:* Chiến tranh giá leo thang. Cả hai mất ~15% doanh thu bánh mì. Vela trust -45 → cấm vận một phần (player không bán được bánh mì ở cảng Vela nữa).

**TH2 — Player cứu đói thành phố Oris**
- *Hành động:* Giao 50 bánh mì khẩn cấp khi Oris đang thiếu (S < 0.2 × S_ref).
- *ΔTrust:* +10 (hợp đồng) + 5 (quà) = +15.
- *Sau 10 phút:* Oris đề nghị hợp đồng độc quyền 500 bánh mì/tuần, giá +10% so với thị trường.
- *Sau 1 giờ:* Liên minh ký kết, player được -15% giá mua tại cảng Oris và thấy trước giá cảng lân cận 2 ngày.

**TH3 — Player không nộp thuế tuyến cho Maren**
- *Hành động:* Tàu đi qua vùng Maren mà không trả 2% thuế (3 lần).
- *ΔTrust:* -20.
- *Sau 10 phút:* Maren cảnh báo, đặt tàu tuần tra ở 1 tuyến.
- *Sau 1 giờ:* Maren phong tỏa tuyến chính (mất 30% lưu lượng), player phải đi vòng +40% thời gian.

**TH4 — Player tặng quà cho Roka**
- *Hành động:* Tặng 20 Ván gỗ.
- *ΔTrust:* +5.
- *Sau 10 phút:* Roka bán nguyên liệu thô cho player với giá -5%.
- *Sau 1 giờ:* Roka đề nghị liên doanh đồn điền, chia 50/50 sản lượng; +20% sản lượng bông của player.

**TH5 — Player phá hợp đồng với Vela**
- *Hành động:* Nhận hợp đồng 200 vải nhưng không giao đúng hạn.
- *ΔTrust:* -20.
- *Sau 10 phút:* Vela không gửi hợp đồng mới trong 10 phút; trust -20.
- *Sau 1 giờ:* Vela lan tin sang 3 NPC còn lại, mỗi NPC -10 trust. Player mất ~30% cơ hội hợp đồng trong 1 giờ.

**TH6 — Player bán rum rẻ hơn Maren**
- *Hành động:* Bán rum ở cảng trung lập với giá 0.8 × P_base (dưới giá Maren).
- *ΔTrust:* -8.
- *Sau 10 phút:* Maren cảnh báo bằng thư.
- *Sau 1 giờ:* Tàu player bị tấn công 1 lần nếu đi qua vùng Maren (mất 50% hàng trên tàu). Trust -35.

---

## 6. Điều kiện thắng / thua & chống death spiral

### 6.1 Thắng (số tạm)
Đạt **cả 3** điều kiện:
1. Vàng ≥ 100,000.
2. Liên minh với ≥ 3/4 NPC (trust ≥ 80).
3. Thành phố nhà đạt cấp 5 (dân số ≥ 5000).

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
- 1 tàu player (chở 50 đơn vị).
- 5 công trình: Nông trại lúa, Cối xay, Lò bánh, Lâm trường, Xưởng cưa.
- 4 mặt hàng: Lúa mì, Bột mì, Bánh mì, Ván gỗ.
- 1 NPC hoạt động đầy đủ: **Thị trưởng Oris** (market maker + hợp đồng).
- UI: xây dựng, quản lý kho, trade panel, thanh trust Oris, log sự kiện.
- Save/load 1 slot.
- Hệ thống tick 1 giây, sim pure function, deterministic (seed trong save).

**Không có trong vertical slice:**
- 3 NPC còn lại, tuyến hàng hải phức tạp, combat hải quân, multiplayer.
- Nhiều bản đồ, nhiều thành phố.

**Tiêu chí "thấy vui":** người chơi mới hoàn thành 1 chuyến hàng + 1 hợp đồng trong ≤ 15 phút mà không cần hướng dẫn ngoài.

---

## 8. Giả định chưa chắc & rủi ro cân bằng

| # | Giả định | Rủi ro | Cách kiểm chứng |
|---|---|---|---|
| 1 | 15 phút đủ để hoàn thành loop | Người chơi thấy chậm/không kịp | Playtest 5 người mới, đo thời gian mẻ đầu |
| 2 | β = 0.6 cho cảm giác giá hợp lý | Giá giật hoặc quá phẳng | Test biểu đồ giá 1000 tick, chỉnh β |
| 3 | Spread 5% đủ làm sink | Lạm phát vàng về late | Mô phỏng 10,000 tick, xem tổng vàng lưu thông |
| 4 | Decay trust 0.05/tick đủ nhanh | Trust khó lên / khó xuống | Test 6 tình huống, đo trust curve |
| 5 | 4 NPC đủ đa dạng | NPC trùng hành vi | Log hành vi 1 giờ, đếm action distribution |
| 6 | Player không bị overwhelm bởi 10 hàng | Bỏ cuộc sớm | Test onboarding, mở khoá dần |
| 7 | 1 tàu đủ cho slice | Chờ tàu lâu | Đo idle time > 60s |
| 8 | Death spiral protection đủ | Vẫn có thể kẹt | Fuzz test 1000 ván giả lập, xem % thua < 5% |

---

## 9. Art Direction

**Phong cách:** 2D isometric, cartoon tươi sáng kiểu casual farming mobile. Sprite render sẵn từ mô hình 3D low-poly (Blender export PNG). **Chỉ lấy cảm hứng phong cách chung — không sao chép asset, bảng màu, hay bố cục của bất kỳ game cụ thể nào.**

### 9.1 Thông số kỹ thuật

| Hạng mục | Giá trị |
|---|---|
| Tile | 64 × 32 px (isometric 2:1) |
| Góc camera | 30° elevation cố định, không xoay |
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
| Công trình | 5 | Nông trại lúa, Cối xay, Lò bánh, Lâm trường, Xưởng cưa (mỗi cái 1 sprite + 1 icon) |
| Tàu | 1 | thuyền buồm nhỏ, 2 frame animation (sóng) |
| Nhân vật | 3 | 1 worker nam, 1 worker nữ, 1 NPC Oris (portrait) |
| Item icon | 4 | Lúa mì, Bột mì, Bánh mì, Ván gỗ |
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
- **Lần đầu trust giảm:** popup: *"NPC nhớ những gì bạn làm. Bán phá giá làm họ mất lòng."*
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
- `data/balance.json` chứa toàn bộ bảng số ở trên.
- `ui/` chỉ đọc state, đẩy action vào queue; sim xử lý queue mỗi tick.
- Tick loop: `setInterval(1000ms)` — có thể tăng tốc ×2, ×4 cho testing (vẫn deterministic vì chỉ đổi số tick gộp).
- Save: serialize state (JSON) + seed + tick count. Load: replay từ seed nếu cần verify.
- Multiplayer (tương lai): sim chạy server-authoritative, client chỉ render + gửi action; tick-based lockstep đã sẵn.

---

*Hết tài liệu. Mọi số liệu đánh dấu "(số tạm)" cần được cân bằng lại trong playtest đầu tiên.*
