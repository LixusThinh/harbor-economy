# docs/DECISIONS.md — Quyết định thiết kế (sự khác biệt so với GDD)

---

## 1. Thứ tự xử lý mỗi tick (chốt, ghi ở đây)

Mỗi tick xử lý theo thứ tự sau (đã triển khai trong `src/sim/step.ts`):

1. **Nhận hành động** người chơi/NPC (áp dụng vào state)
2. **Sản xuất** (tất cả công trình, progress += workers/(cycle×slots) chỉ khi đủ input và workers>0)
3. **Tàu di chuyển/cập cảng** (giảm ticksToArrival, cảng đến thì đảo trạng thái atHome/atOris). Load/unload theo tuyến: NO-OP placeholder, làm ở T5.
4. **Tiêu thụ + faucet** (dân tiêu dùng từ kho người chơi, thành phố trả vàng = D × P_base × k vào ledger)
5. **Market maker + cập nhật giá P_display** (market maker dùng ngân khố Oris: NO-OP placeholder, làm ở T5; cập nhật giá làm mượt alpha theo bảng tra m)
6. **Bộ đếm dân / tăng cấp** (3600 tick liên tiếp thoả mãn → pop × growth_factor; liên tiếp thiếu → pop × 0.9)
7. **"Quên" trust** khi qua ngày (trust ×= 0.95 nếu không tương tác)
8. **Metrics + invariant** (NO-OP placeholder, làm ở T2/T7)

Tám bước là các hàm riêng, liệt kê trong `DEFAULT_STEPS` đúng thứ tự trên. `step(state, actions, steps?)` nhận danh sách bước thay thế chỉ để test khoá thứ tự gọi; mặc định luôn là 8 bước thật.

---

## 2. Kho hàng & sản xuất (khác biệt so với GDD)

- **Kho hàng nằm ở người chơi (cảng nhà)**, không tại từng công trình. Sản xuất trực tiếp vào `player.inventory`. Công trình chỉ lưu `progress`.
- Công trình không có "kho chứa nội bộ" riêng biệt trong sim (mặc dù GDD ghi `kho chứa nội bộ = 20`). Esto simplifies sim và vẫn đồng hành với ý tưởng "kho của người chơi là kho tổng".
- Công trình sản xuất **không cần input tồn tại tại công trình**, mà cần tồn tại tại `player.inventory`. Điều này đơn giản hóa luồng dữ liệu và vẫn đúng tinh thần "công trình cần input để sản xuất".
- `workerCount` được lưu trên mỗi `BuildingInstance` (thêm trường so với GDD v0.5) để phân phối worker chính xác. `distributeWorkers()` phân phối `player.workerCount` cho các công trình, mỗi công trình tối đa `worker_slots`.

---

## 3. Giá & slippage (triển khai đúng GDD)

- **Bảng tra m**: dùng nội suy tuyến tính giữa các anchor point (0.0→2.0, 0.5→1.5, 1.0→1.0, 2.0→0.7, 3.0→0.4). Anchor cuối là `ratio_max = 3.0` đạt `m = 0.4 = m_min`. **Không dùng 9999** (đã sửa theo yêu cầu v0.5).
- **Slippage**: tích phân theo `f_sell(r) = clamp(1 - 0.5×r, 0.5, 1.0)` và `f_buy(r) = clamp(1 + 0.5×r, 1.0, 1.5)` trong cửa sổ `slippage_window_ticks = 300`. Độ sâu thị trường dựa trên `S_ref`, không phải `S`. **Chia lệnh không rẻ hơn bán cục** (tích phân là cộng dồn).
- **Bán phá giá**: định nghĩa là `Q_cum / S_ref > 1.0` trong cửa sổ, **không phải do player đặt giá**.
- Player **không bán được hàng cho cảng nhà**. Bán chỉ xảy ra ở Oris qua tàu, trả từ ngân khố Oris.

---

## 4. Dân số & tăng cấp (triển khai đúng GDD v0.5)

- `growth_factor_per_day = 2.5` (tăng 150%/ngày game).
- Cấp 1 (pop 200) → Cấp 2 (500) sau 1 ngày → Cấp 3 (1000) sau 2 ngày → Cấp 4 (2500) sau 3 ngày.
- Luật thoà mãn chỉ xét các hàng tiêu dùng đã **mở khoá** ở cấp hiện tại. Trong slice (cấp 1-2), chỉ Bánh mì và Cá.
- Một tick sai chuỗi (thiếu ít nhất 1 hàng) → reset bộ đếm liên tiếp.

---

## 5. Trust & ngân sách vàng (triển khai đúng GDD v0.5)

- **Trust**: `∈ [-100, +100]`, khởi đầu 0. Không decay mỗi tick. "Quên": `trust ×= 0.95` mỗi ngày game nếu không tương tác.
- **Cap sự kiện**: |Δtrust| ≤ 20. **Cap ngày/NPC**: |Δtrust| ≤ 40 (chặn wash trading).
- **Dải liên tục [min, max)**: không có cliff ở -1. Từ 0 xuống -1 chỉ thay đổi từ "giá chuẩn" sang "+5% giá mua, không hợp đồng mới".
- **Ngân khố Oris (100,000 vàng)**: chỉ dùng cho market maker + hợp đồng. Nạp lại từ thuế dân cư (`pop × 0.01` vang/ngày game). **Không phải nguồn vàng cho người chơi.**
- **Faucet chính**: dân trả tiền cho hàng tiêu thụ, mỗi tick thành phố nhà chuyển cho người chơi `D × P_base × k` (k = 1.0). Không lấy từ ngan kho Oris.

---

## 6. Sim client-side (không có server)

- Sim chạy **client-side cho single-player**. Không có server-authoritative, không có lockstep P2P trong v0.5.
- Hàm `step(state, actions)` là pure function, deterministic (dùng `RNG(seed)` mulberry32, không dùng `Math.random()`/`Date.now()`).
- State serializable (JSON). Hash state mỗi N tick để so sánh determinism.
- `src/sim/hash.ts`: `stateHash(state)` hash **toàn bộ** state bằng serialize canonical (key sắp xếp đệ quy) + FNV-1a 32-bit; ổn định bất kể thứ tự chèn key.
- `src/sim/replay.ts`: `CommandLog` (actions theo tick) + `runSimulation`/`replay` pure, deterministic; replay khớp hash tại mọi mốc kiểm tra.

---

## 7. NPC policy interface (triển khai đúng GDD)

- `policy.act(observation) → action`. Rule-based làm baseline cho Oris và builder bot. Không cần ML.
- Oris: market maker (mua khi `S > 2×S_ref`, bán khi `S < 0.5×S_ref`) + hợp đồng giao hàng định kỳ.

---

## 8. CLI & kiểm chứng số

- `tools/verify_balance.js` đọc toàn bộ tham số từ `data/balance.json`, không hard-code business logic. Thoát mã lỗi nếu điều kiện sai.
- Các kiểm chứng: S_ref < cap kho, m(ratio_max) = m_min, đơn điệu, kinh tế tàu (lãi ≥ 20% tại P_base), trust bands liên tục, pop tăng đúng sau 3600 tick, trust cap sự kiện/ngày, ledger bảo toàn vàng, slippage ordering invariance.
- CLI: `npm run sim -- --seed 1 --ticks 10800 --bot builder` xuất CSV. `npm run sim -- --sweep --seeds 1000 --bot builder` xuất thống kê.

---

## 9. Những KHÔNG làm trong v0.5 (ngoài scope)

- 3 NPC còn lại (Vela, Roka, Maren).
- Nhiều thành phố & tuyến hàng hải thực sự.
- Combat hải quân, chiến hạm.
- Multiplayer / lockstep P2P.
- Công trình cấp 3–5 (Đồn điền bông, Xưởng dệt, Đồn điền mía, Xưởng rum) trong slice.
- ML policy huấn luyện online (chỉ interface đã chuẩn bị).
- UI (sim headless, không phụ thuộc UI).

---

## 10. Ghi chú kỹ thuật

- TypeScript strict, CommonJS module resolution (để chạy với ts-node và vitest).
- Import paths dùng `.js` extension trong vitest (alias `@/sim`), và không dùng extension trong ts-node (CommonJS). Hai cách đều hoạt động.
- `data/balance.json` là nguồn sự thật duy nhất cho tất cả tham số. `tools/verify_balance.js` đọc từ file này.

---

*Hết tài liệu DECISIONS.md.*

## 11. Hàng đợi lệnh trong state

`commandQueue` là dữ liệu thuần và được đưa vào state hash. Ở bước 1, sim áp dụng
mọi entry có `tick` không lớn hơn tick trước bước hiện tại, theo thứ tự entry và
action, rồi xóa entry đã xử lý; tiếp đó mới áp dụng actions truyền trực tiếp cho
`step`. Điều này giữ lệnh chạy đúng một lần và cho phép lưu/khôi phục hàng đợi.
