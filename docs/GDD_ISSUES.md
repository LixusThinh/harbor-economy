# GDD issues

Contradictions, gaps and test-assertion changes found during implementation.
GDD v0.5 is not edited by agents. Each entry is resolved by the owner.

Entry format:

```
## <YYYY-MM-DD> <short title>
- GDD section: §x.y (quote the exact line)
- Problem: contradiction / gap / ambiguity
- Evidence: seed, tick, entity, command, output
- Affected test/assertion (if any): file:line, old -> proposed
- Interim ruling used in code: ...
- Status: OPEN | ACCEPTED | REJECTED (by owner or reviewer)
```

## 2026-12-12 R1 — Điều kiện tăng tiến độ sản xuất
- GDD section: §2.1: `nếu đủ input trong kho và đủ worker:`
- Problem: contradiction — code cộng tiến độ trước khi xác nhận đủ input.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt); đối chiếu code hiện tại: `src/sim/step.ts:128-143` cộng tiến độ trước khi kiểm tra input.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Sản xuất: progress CHỈ tăng khi đủ input và workers > 0; tiêu input khi hoàn thành chu kỳ; không "nạp sẵn" tiến độ lúc thiếu input.
- Status: ACCEPTED (by owner)

## 2026-12-12 R2 — Khôi phục luật tăng dân liên tiếp
- GDD section: (không có luật) — gap; gần nhất §2.2: `Luật **"thỏa mãn" chỉ xét các hàng tiêu dùng đã MỞ KHOÁ ở cấp hiện tại** và có thể sản xuất/mua trong slice:`
- Problem: gap — GDD không còn mô tả đầy đủ chuỗi tick tăng/giảm dân và quy tắc reset bộ đếm.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt); đối chiếu code hiện tại: `src/sim/population.ts:33-45` bỏ qua `cityLevel` và kiểm tra toàn bộ hàng tiêu dùng.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Luật dân số (bị xoá khỏi GDD, khôi phục): mỗi tick xét các hàng tiêu dùng đã mở khoá ở cấp hiện tại; tồn kho nhà ≥ D cho TẤT CẢ → tick "thoả mãn", ngược lại "thiếu". 3600 tick thoả mãn LIÊN TIẾP → pop = floor(pop × growth_factor_per_day), reset bộ đếm. 3600 tick thiếu LIÊN TIẾP → pop = floor(pop × 0.9), reset. Đổi trạng thái giữa chuỗi thì reset bộ đếm trạng thái kia. Cấp lấy từ ngưỡng city_levels theo pop thực; D tính từ pop thực.
- Status: ACCEPTED (by owner)

## 2026-12-12 R3 — Tính số công trình thay vì dùng bảng gõ tay
- GDD section: §2.2: `| 1 | 200 | 2× nong_tra_lua, 1× coi_xay, 1× lo_banh, 1× ben_ca | 1,400 | 4 | 576 | 14,400 |`
- Problem: contradiction — số công trình trong bảng GDD/balance không khớp số tính theo nhu cầu và không được dùng làm input.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt).
  | Pop | Lò | Cối | Nông | Bến cá | Tổng | Vàng | Worker |
  |---:|---:|---:|---:|---:|---:|---:|---:|
  | 200 | 3 | 2 | 3 | 0 | 8 | ~2,400 | 16 |
  | 500 | 8 | 6 | 8 | 12 | 34 | ~10,200 | 68 |
  | 1250 | 19 | 13 | 19 | 30 | 81 | ~24,300 | 162 |
  | 3125 | 47 | 32 | 47 | 75 | 201 | ~60,300 | 402 |
  Đối chiếu code hiện tại: `src/sim/policy.ts:103-110` đang dùng bảng hard-code, chưa hàm tính từ balance.json. Lệch ±1 do làm tròn thì OK.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Bảng "công trình cần mỗi cấp" trong GDD/balance.json sai, KHÔNG dùng làm input, chỉ tính bằng hàm từ balance.json. Số kỳ vọng (bánh: lò = ceil(D/(2/30)), cối = ceil(lò×2/3), nông = lò; cá: ceil(D_cá×30)): pop200: 3 lò + 2 cối + 3 nông (8; ~2,400 vàng; 16 worker). pop500: 8+6+8 + 12 bến cá (34; ~10,200; 68). pop1250: 19+13+19 + 30 bến cá (81; ~24,300; 162). pop3125: 47+32+47 + 75 bến cá (201; ~60,300; 402). Lệch ±1 do làm tròn thì OK.
- Status: ACCEPTED (by owner)

## 2026-12-12 R4 — Tiêu thụ tại cảng nhà và faucet
- GDD section: §4.3 (quote verbatim):
  > - Thu nhập faucet từ dân consuming hàng tiêu thụ: mỗi tick, thành phố nhà chuyển cho người chơi `D × P_base × k` (k = 1.0), không lấy từ ngan kho Oris. Đây là **faucet chính**.
- Problem: gap — GDD chưa chốt đầy đủ điều kiện trừ kho nhà, loại ledger và cấm bán tại cảng nhà.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt); đối chiếu code hiện tại: `src/sim/step.ts:195-207` chưa lọc hàng theo cấp mở khoá và ghi lý do `consumer_payment` mà không có loại `faucet` riêng trong `src/sim/ledger.ts:22`.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Dân tiêu thụ trực tiếp từ KHO NGƯỜI CHƠI ở cảng nhà: mỗi tick mỗi hàng đã mở khoá, nếu stock ≥ D thì trừ D và player nhận D × P_base × k (ledger: faucet, lý do consumer_payment). KHÔNG bán hàng cho cảng nhà. Bán chỉ ở Oris qua tàu, tiền trả từ oris_treasury (internal_transfer), giá theo m(S/S_ref) + slippage.
- Status: ACCEPTED (by owner)

## 2026-12-12 R5 — Điều kiện thắng được xác nhận bằng kết quả sim
- GDD section: §8.1: `Đạt **cả 3** điều kiện (khả thi trong ≤ 3 giờ chơi):`
- Problem: ambiguity — bảng dự báo thủ công không quyết định PASS/FAIL của điều kiện thắng thực tế.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt).
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Điều kiện thắng 80,000 vàng và "cấp 4 trong ≤ 3 ngày": bỏ qua hai bảng gõ tay gold_flow_per_day_by_level và population_growth_requirements trong balance.json. Kết quả phải đến từ sim (T8), PASS/FAIL báo trung thực. FAIL là kết quả hợp lệ, không chỉnh số cho PASS.
- Status: ACCEPTED (by owner)

## 2026-12-12 R6 — Tồn kho và luồng hàng của Oris
- GDD section: (không có luật) — gap; gần nhất §4.5: `nếu S[c][g] > 2 × S_ref[c][g]:   Oris mua vào ở P_min (giá sàn)`
- Problem: gap — GDD không định nghĩa đủ dân số, tồn kho ban đầu/tiêu thụ Oris và giới hạn hàng khi bán ra.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt); đối chiếu code hiện tại: `src/sim/npc/oris.ts:48-54` tính lượng bán theo mức thiếu mà không giới hạn theo tồn kho khả dụng.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Oris là thành phố tĩnh pop 200 (cấp 1). Tồn kho khởi đầu: bánh mì 200, hàng khác S = S_ref (hoặc default_sref). Oris tiêu thụ D mỗi tick từ kho của nó. Market maker chỉ MUA khi S > 2×S_ref (trả từ ngân khố, hàng vào kho Oris); phía BÁN chỉ bán từ kho Oris, KHÔNG tạo hàng từ hư không.
- Status: ACCEPTED (by owner)

## 2026-12-12 R7 — Thuê worker và mua tàu
- GDD section: §4.3: `| Lương worker | 0.04 | /worker/tick |` và `| Mua tàu mới | 5000 | /tau (khối lượng 50) |`
- Problem: gap — GDD nêu lương và giá tàu nhưng không chốt điều kiện thuê không giới hạn theo slot hay hành động mua tàu.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt); đối chiếu code hiện tại: `src/sim/step.ts:380-382` thuê worker không trừ vàng; `src/sim/state.ts:78-90` không khai báo action mua tàu.
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Worker thuê tuỳ ý, giới hạn bởi vàng. Mua tàu: cho phép, giá buy_cost.
- Status: ACCEPTED (by owner)

## 2026-12-12 R8 — Quy tắc tạm khi GDD còn thiếu
- GDD section: (không có luật) — gap; gần nhất §0: `5. **Không thêm tính năng ngoài scope.** Mọi đề xuất mới phải đưa vào mục "Backlog" (không có trong bản này).`
- Problem: gap — GDD không quy định cách chọn giá trị tạm hợp lý cho các luật còn thiếu.
- Evidence: owner ruling, T1, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt).
- Affected test/assertion (if any): none in T1 — code theo ruling thuộc T2/T3/T4
- Interim ruling used in code: Chỗ khác còn thiếu: dùng giá trị tối thiểu hợp lý, ghi GDD_ISSUES, không dừng hỏi.
- Status: ACCEPTED (by owner)

## 2026-12-12 R9 — Lương worker (phán quyết B)
- GDD section: §4.3: `| Lương worker | 0.04 | /worker/tick |`
- Problem: gap — GDD nêu lương nhưng không chốt điều kiện thuê (không phí, ngưỡng khả chi), cách ghi sổ lương, và hành vi khi thiếu tiền trả lương.
- Evidence: owner ruling B, T2, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt). Verbatim:
  > "HIRE_WORKER: không thu phí. Chỉ nhận lệnh khi vàng player >= lương 1 tick của toàn bộ worker sau khi thuê ((n_cũ+1) × 40 mg). Không đủ thì từ chối lệnh, ghi lý do vào command log, KHÔNG throw.
  > Mỗi tick, ở bước kinh tế (đúng vị trí trong thứ tự cập nhật): ledger ghi player → void, amount = n_worker × 40 mg, reason 'wage', kind 'sink'. Ghi một bút toán gộp mỗi tick, không ghi từng worker.
  > Không đủ tiền trả lương: trả cho số worker tối đa mà vàng hiện có trả được, số còn lại bị cho nghỉ theo thứ tự thuê sau nghỉ trước (deterministic), mỗi lần cho nghỉ đều ghi event. Vàng không bao giờ âm, không có nợ.
  > Test: thuê lúc thiếu tiền thì bị từ chối; 100 tick × 5 worker = trừ đúng 20.000 mg; hết tiền thì worker bị cho nghỉ, vàng >= 0, invariant vẫn khớp."
- Affected test/assertion (if any): none — T2 new behavior.
- Interim ruling used in code: worker count là một số nguyên (không có danh tính từng worker) nên "thuê sau nghỉ trước" tương đương giảm đếm; lương trả đầu bước 4 (bước kinh tế) trước khi faucet; lý do từ chối/cho nghỉ ghi vào event log.
- Status: ACCEPTED (by owner)

## 2026-12-12 R10 — Vàng số nguyên theo milli-gold (phán quyết A)
- GDD section: toàn bộ các mức tiền (start_gold, ship.upkeep_per_tick, wage_per_worker_per_tick, p_base, build_cost, ...) là số thực.
- Problem: gap/contradiction — vàng kiểu float gây trôi số (drift), không bảo toàn chính xác.
- Evidence: owner ruling A, T2, 2026-12-12 (phán quyết chủ dự án cho GDD v0.5, đã chốt). Verbatim:
  > "Vàng = số nguyên theo milli-gold: 1 gold = 1000 mg (hằng GOLD_SCALE = 1000 trong một module money duy nhất).
  > - Lúc load balance.json, đổi mọi mức tiền sang mg bằng Math.round(x*1000), rồi assert x*1000 phải gần nguyên (sai lệch < 1e-9), không thì throw. Như vậy lương 0.04 = 40, phí giữ tàu 0.5 = 500, thuế 0.01 = 10 mg/pop/ngày.
  > - Công thức ra số lẻ (faucet D×P_base×k) thì tính bằng số nguyên rồi làm tròn xuống (floor), phần dư dồn vào một biến remainder nằm trong state cho từng dòng tiền (theo cặp tài khoản + reason). Tick sau cộng remainder vào, đủ 1 mg thì ghi sổ. Như vậy không mất hay đẻ thêm xu nào, và remainder có trong hash.
  > - Ledger chỉ nhận số nguyên (Number.isSafeInteger, không thì throw). Invariant 'vàng tổng = đầu + faucet − sink' so bằng ĐÚNG trên số nguyên. Cấm số thực trong state.
  > - Chỉ đổi ra gold khi hiển thị hoặc xuất CSV.
  > - Thêm test: pop 499 cá ra 3992 mg/tick; 1000 tick của một dòng tiền lẻ, tổng ghi sổ + remainder = tổng lý thuyết."
- Affected test/assertion (if any): T2 rewrites gold from float to integer mg; existing assertions kept (relative/behavioral); no assertion weakened.
- Interim ruling used in code: module `src/sim/money.ts` (GOLD_SCALE=1000, toMg/toGold); loadBalance chuyển đổi toàn bộ trường tiền sang mg; faucet D×P_base×k dùng remainder lẻ (đơn vị 1/10 mg) trong state; hàng tiêu dùng lẻ dùng remainder 1/10000 đơn vị để giữ kho nguyên.
- Status: ACCEPTED (by owner)

## 2026-12-12 R11 — Sản xuất bị chặn khi vượt cap_per_good
- GDD section: §2.1 (giới hạn tồn kho `cap_per_good` theo cấp thành phố).
- Problem: gap — GDD không quy định rõ hành vi khi sản xuất đẩy tồn kho vượt `cap_per_good`.
- Evidence: owner ruling (review round, T2 fix #2). Verbatim: "Sản xuất bị chặn khi kết quả vượt cap_per_good: công trình dừng, không tiêu input, không tích progress."
- Affected test/assertion (if any): `tests/production.test.ts` seeds `inventory['lua_mi']=10000` / `['bot_mi']=10000` vượt cap 5000 → sửa thành 1000 (seed không hợp lệ dưới cap), giữ nguyên ý nghĩa từng assertion.
- Interim ruling used in code: `runProduction` gate cả progress accrual lẫn cycle completion bằng `outputWouldExceedCap(s, def)` dùng `getCityLevel(s.city.level).cap_per_good`; áp dụng cho cả reason 'production' và 'transformation' output.
- Status: OPEN

## 2026-12-15 T3 - Level 1 household fish assertion contradicts GDD
- GDD section: §2.2: `Cấp 1: chỉ Bánh mì (cá chưa khai thác vì bến cá cần worker riêng).`
- Problem: The prior level-1 satisfaction assertion required fish, contrary to the level-1-only-bread rule.
- Evidence: `npm test -- --run tests/population.test.ts` before implementation; the old assertion checked fish at level 1. GDD §2.2 explicitly excludes fish at level 1.
- Affected test/assertion (if any): `tests/population.test.ts` satisfaction checks all unlocked consumables, old: level 1 without fish is unsatisfied -> proposed: bread-only stock satisfies level 1; fish is required at level 2.
- Interim ruling used in code: Level 1 only requires bread; level 2 requires bread and fish.
- Status: OPEN

## 2026-12-15 T3 - Slice-ineligible level 4+ household consumables
- GDD section: §2.2: `Cấp 4+: thêm Vải.` and `Cấp 5+: thêm Rum.`
- Problem: GDD adds cloth/rum to satisfaction at higher levels, but their producers unlock at levels 3–5 and are outside the vertical slice per DECISIONS.md §9.
- Evidence: `data/balance.json`: `xuong_det.unlock_level=4`, `xuong_rum.unlock_level=5`; DECISIONS.md §9 excludes these buildings from the slice.
- Affected test/assertion (if any): none.
- Interim ruling used in code: Under R8, goods not producible in the slice are locked: they are not required for satisfaction or consumed/paid. Effective set: level 1 `[banh_mi]`; levels 2+ `[banh_mi, ca]`.
- Status: OPEN

## 2026-12-16 T3 - Stock above the lower cap after a downgrade
- GDD section: §2.1 `| Cấp | Dân số (pop) | Sức chứa kho / hàng (cap_per_good) |` and §3.1 `` | `cap[c][g]` | sức chứa kho **mỗi hàng** (per-good), không phải tổng toàn kho | ``.
- Problem: Gap. The lower level may change the capacity before existing stock has fallen to the new limit.
- Evidence: Seed 50 holds 6000 wheat legally at level 2 and falls to level 1 (cap 5000). The following tick triggered `capacity_exceeded` on `player:lua_mi` without an inventory increase. See `tests/population-cause-log.test.ts`.
- Affected test/assertion (if any): New downgrade regression.
- Interim ruling used in code: Keep existing units. Continue to block new additions that would exceed the current cap. The checkpoint invariant allows excess carried across a downgrade to stay flat or decrease.
- Status: OPEN

## 2026-12-16 T4 - Reference stock for raw goods with a positive demand baseline
- GDD section: §2.2 `` Nguyên liệu thô & sơ chế (Lúa mì, Bột mì, Gỗ, Ván gỗ, Bông, Mía) **không** tiêu thụ trực tiếp bởi dân, nhưng vẫn có `S_ref` mặc định (`default_sref`) để tính giá. `` and `` Nguồn sự thật cho `S_ref`: nếu `demand_baseline > 0` thì `S_ref = D × 3600`; nếu `demand_baseline = 0` thì dùng `default_sref` từ `balance.json`. **Không có trường `consumable` mâu thuẫn.** ``
- Problem: Contradiction. Wheat, wood, and planks are raw or processed goods with a positive demand baseline.
- Evidence: Seed 42, tick 1, wheat at population 200 used default stock 2000. The explicit formula yields `0.2 × 0.5 × 3600 = 360`. See `tests/price-table.test.ts`.
- Affected test/assertion (if any): New market reference regression.
- Interim ruling used in code: Apply the explicit reference-stock formula to each market item. Domestic consumption continues to use its separate eligibility rules.
- Status: OPEN

## 2026-12-16 T4 - Slippage window alignment
- GDD section: §3.3 `` **Cửa sổ slippage:** `N = 300 tick` (số tạm). Trong mỗi cửa sổ, theo dõi khối lượng đã bán/mua cộng dồn `Q_cum` của từng hàng tại từng cảng. Độ sâu thị trường dựa trên `S_ref`, không phải `S`. ``
- Problem: Gap. The text leaves the window alignment and boundary action order open.
- Evidence: Seed 42 retained both test counters at tick 300 under the old daily reset. See `tests/slippage.test.ts`.
- Affected test/assertion (if any): New boundary regression.
- Interim ruling used in code: Use fixed windows aligned to tick 0, resetting every known port/item counter before commands at each positive multiple of the window size in `balance.json`.
- Status: OPEN

## 2026-12-16 T4 - Slippage reference of zero and averaging units
- GDD section: §3.3 `f_sell(r) = 1.0 - 0.5 × r,  clamp vào [0.5, 1.0]       // r = Q_cum / S_ref` and `slippage_sell(q0, q1) = trung bình của f_sell(r) trên khoảng [q0/S_ref, q1/S_ref]` followed by `= (tích phân của f_sell) / (q1 - q0)`.
- Problem: Gap and ambiguity. A city with population zero can have zero reference stock for goods with a positive demand baseline. The pseudocode uses an unnormalized denominator after describing an average over a normalized interval.
- Evidence: A bread quote for one unit at Oris with `S_ref = 0` yielded `NaN`. See `tests/slippage.test.ts`.
- Affected test/assertion (if any): New buy/sell and split-order regression at zero reference stock.
- Interim ruling used in code: Reuse the one-unit denominator floor in the §3.2 target-price formula. Compute the average over the resulting normalized interval for both sides, equivalently integrating and averaging in quantity units.
- Status: OPEN

## 2026-12-16 Bankruptcy condition cannot be met as written
- GDD section: §8.2 `- **Phá sản:** vàng < 0 liên tục 300 tick (5 phút).`
- Problem: Contradiction. Sinks never take gold below zero (wage ruling R9 lays workers off instead), so `gold < 0` never happens.
- Evidence: `npm run sweep -- --seeds 100 --ticks 10800 --bot lazy` ended with median gold 0.000 and `Bankrupt: 0/100`.
- Affected test/assertion (if any): none; new `tests/bankruptcy.test.ts`.
- Interim ruling used in code: A tick is broke when gold is below one worker's wage per tick. `lose_conditions.bankrupt_ticks` consecutive broke ticks end the sweep run as bankrupt.
- Status: OPEN

## 2026-12-16 T5 - Integer-mg rounding for cumulative trades
- GDD section: §3.3: `**Tính chất tích phân:** nếu chia một lệnh bán lớn thành nhiều lệnh nhỏ, tổng tiền nhận bằng lệnh bán một cục (tích phân là cộng dồn). **Chia lệnh không được rẻ hơn bán cục.**`
- Problem: The GDD requires exact cumulative order invariance but does not define how fractional milli-gold is rounded between orders.
- Evidence: T5 regression `tests/oris-trade.test.ts` compares whole and split sells/buys within one tick exactly; GDD v0.5 does not specify how fractional milli-gold is assigned to individual orders.
- Affected test/assertion (if any): `tests/slippage.test.ts` sell whole/split used `toBeCloseTo(..., 0)`; changed to exact `toBe` under the requested integer-mg rule.
- Interim ruling used in code: At fixed `P_display`, cumulative sell proceeds are `floor(F_sell(Q+q))-floor(F_sell(Q))`; cumulative buy cost is `ceil(F_buy(Q+q))-ceil(F_buy(Q))`. Sell and buy use separate per-port/item window counters (`oris:<item>` and `oris:<item>:buy`) so each side's volume is tracked independently.
- Status: OPEN

## 2026-12-16 T5 - Oris treasury spend fraction
- GDD section: §4.5: `Ngân sách của Oris: ngân khố thành phố (100,000 vàng khởi đầu), được nạp lại từ thuế dân cư mỗi ngày game.`
- Problem: The GDD sets the treasury source but does not bound how much the market maker may spend in one tick.
- Evidence: T5 requires deterministic market-maker sizing and explicitly specifies a maximum fraction.
- Affected test/assertion (if any): none.
- Interim ruling used in code: `MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK = 0.1`; default buy-policy actions may use at most 10% of current treasury per tick. The validator independently clamps against available treasury.
- Status: OPEN

## 2026-12-16 T5 - Ship profitability cargo threshold and Oris sale action
- GDD section: §6: `**Kết luận:** chuyến tàu khứ hồi 600 ticks tại giá gốc có lãi ≥ 20% với tải 50, sau khi tính phí giữ tàu và chi phí sản xuất.`; §3.3: `**Bán cho cảng:**`; §1: `11–14 | Bán hàng, xem giá & trust, nhận hợp đồng đầu tiên từ Oris.`
- Problem: The GDD gives a 50-unit profitable cargo example but does not define the bot's minimum profitable load.
- Evidence: T5 replaces the hardcoded 40-unit bot threshold with a named fraction of configured ship capacity.
- Affected test/assertion (if any): `tests/bot-ship.test.ts` previously expected `SEND_SHIP_HOME` immediately at Oris with cargo; changed to require a `SELL_AT_ORIS` action first per the new trade command flow.
- Interim ruling used in code: Bot minimum cargo is `floor(obs.playerShipCapacity * SHIP_MIN_CARGO_RATIO)` with `SHIP_MIN_CARGO_RATIO = 0.8` (`SHIP_MIN_CARGO = 40` at default capacity 50). Home bread reserve is `max(ceil(demand * lo_banh.cycle_ticks * SHIP_SAFETY_CYCLES), max(0, demand - staffedBreadRate) * round_trip_ticks)` with `SHIP_SAFETY_CYCLES = 6` (180 ticks when staffed, falling back to full 600-tick drain when unstaffed so home transition shortages never increase).
- Status: OPEN

## 2026-12-16 T5 correction - Market maker uses Oris stock with mean-reverting direction
- GDD section: §4.5: `nếu S[c][g] > 2 × S_ref[c][g]:   Oris mua vào ở P_min (giá sàn)` and `nếu S[c][g] < 0.5 × S_ref[c][g]: Oris bán ra ở P_max (giá trần)`; §R6 interim ruling defines Oris stock and its market-maker inventory cap.
- Problem: The literal §4.5 buy/sell directions only make economic sense if `S` is the player's home stock. Under the T5 privacy ruling the Oris policy observes only Oris stock, so those directions would buy when Oris is already glutted and sell when it is scarce.
- Evidence: T5 correction, 2026-12-16: policy observation must not expose player inventory; the market maker now monitors `npcs[oris].inventory`.
- Affected test/assertion (if any): `tests/oris-market-maker.test.ts`: old observation `obs.homeStock.banh_mi` and assertions `expect(result.state.player.inventory.banh_mi).toBeLessThan(100)`, `expect(result.state.city.inventory.banh_mi).toBeGreaterThan(200)`, and `expect(result.state.city.inventory.banh_mi).toBe(2)` (market-maker trades home/player inventory) -> new privacy assertion omitting private fields and assertions for Oris stock / ship-cargo transfers in the mean-reverting directions; `tests/oris-trade.test.ts`: Oris cap assertion source `city.inventory` -> `npcs[oris].inventory`.
- Interim ruling used in code: Under the observation-privacy ruling, buy from docked ship cargo when Oris stock is below `0.5 × S_ref_oris`, and sell Oris stock to docked ship space when it is above `2 × S_ref_oris`. All fills are clamped by the sim validator.
- Status: REJECTED (by owner) — Owner quyết định giữ đúng chiều GDD §4.5 (MUA khi `S > 2 × S_ref`, BÁN khi `S < 0.5 × S_ref`), không đảo chiều vì lý do kinh tế; market maker tuyệt đối không tự giao dịch với tàu hoặc kho người chơi. Các assertion bị đảo trong `tests/oris-market-maker.test.ts` đã được khôi phục về đúng chiều GDD §4.5.

## 2026-12-16 T5 - Đối tác giao dịch của market maker chưa định nghĩa
- GDD section: §4.5: `nếu S[c][g] > 2 × S_ref[c][g]:   Oris mua vào ở P_min (giá sàn)`, `nếu S[c][g] < 0.5 × S_ref[c][g]: Oris bán ra ở P_max (giá strop)`, và `Ngân sách của Oris: ngân khố thành phố (100,000 vàng khởi đầu), được nạp lại từ thuế dân cư mỗi ngày game.`; §R6 (phán quyết chủ dự án: phía bán chỉ bán từ kho Oris, không tạo hàng/vàng từ hư không).
- Problem: gap — GDD §4.5 quy định điều kiện kích hoạt của market maker (`S > 2 × S_ref` mua ở `P_min`, `S < 0.5 × S_ref` bán ở `P_max`) nhưng không định nghĩa đối tác giao dịch của market maker; trong slice không có AI đối tác nào ngoài người chơi, R6 cấm tạo hàng/vàng từ hư không, và phán quyết chủ dự án cấm market maker tự khởi xướng giao dịch với người chơi/tàu/kho người chơi.
- Evidence: T5 patch review & `tests/oris-patch-regression.test.ts` (P1a–P1d).
- Affected test/assertion (if any):
  - `tests/oris-market-maker.test.ts:61`: `expect(actionBefore).toEqual({ type: 'market_maker_buy', item: 'banh_mi', qty: expectedQty })` -> `expect(actionBefore).toEqual({ type: 'market_maker_sell', item: 'banh_mi', qty: expectedQty })` (với `expectedQty = Math.min(Math.ceil(sell_trigger_ratio * sRef - orisBread), orisBread)` đúng chiều §4.5).
  - `tests/oris-market-maker.test.ts:78-102`: test cũ `'buys scarce Oris stock from docked ship cargo and clamps by treasury/cargo'` (assert `oris.inventory.banh_mi === 201`, `ship.cargo.banh_mi === 1`, `city.gold === 92_000`, `player.gold === BALANCE.start_gold + 8_000`, và bút toán `market_maker_buy` với tàu/người chơi) -> khôi phục theo §4.5 & phán quyết owner: kiểm tra `DefaultOrisPolicy.act` trả `market_maker_buy` khi `S > buy_trigger_ratio * S_ref` bị chặn bởi `MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK` ở `m_min * p_base`, và `step()` không thực hiện bất kỳ chuyển hàng/vàng tự động nào với tàu/người chơi kể cả khi tàu cập cảng Oris và policy được tiêm trả về `market_maker_buy`.
  - `tests/oris-market-maker.test.ts:104-124`: test cũ `'sells Oris oversupply only into docked ship space and clamps to player gold'` (assert `action` là `market_maker_sell` khi tồn kho dư `3_000`, `ship.cargo.banh_mi === capacity`, `after.inventory.banh_mi === 3_000 - capacity`, `player.gold < 5_000_000`, và bút toán `oris -> ship`) -> khôi phục theo §4.5 & phán quyết owner: kiểm tra `DefaultOrisPolicy.act` trả `market_maker_sell` khi `S < sell_trigger_ratio * S_ref` bị chặn theo tồn kho `orisStock` (và `wait` khi `orisStock === 0`), và `step()` không thực hiện bất kỳ chuyển hàng/vàng tự động nào với tàu/người chơi kể cả khi tàu cập cảng Oris với sức chứa trống và đủ vàng.
- Interim ruling used in code: Market maker KHÔNG tự khởi xướng giao dịch; vai trò của nó chỉ hiện ở (i) policy trả về ý định đúng chiều §4.5 (phục vụ quan sát/ghi log T6) và (ii) giá/ngưỡng sàn-trần áp lên lệnh hợp lệ của người chơi (`SELL_AT_ORIS`, `BUY_AT_ORIS`) theo mô hình giá có sẵn. Không thêm nguồn hàng, nguồn vàng hay cơ chế mới.
- Status: OPEN

## 2026-12-16 T5 - Trust-price band sampling within a tick
- GDD section: §3.3: `nếu chia một lệnh bán lớn thành nhiều lệnh nhỏ, tổng tiền nhận bằng lệnh bán một cục (tích phân là cộng dồn)`; §5.4: `[60, 80) | Thân thiết | −10% giá mua` and `[80, 100] | Liên minh | −15% giá mua`.
- Problem: Gap. The cumulative-price invariant is defined at fixed `P_display` (`docs/GDD_ISSUES.md` T5 Integer-mg rounding), but neither the GDD nor balance data says whether a buy's trust-price modifier is sampled once per tick or re-evaluated after each command when trust changes during that tick.
- Evidence: At Oris trust 59, buying 50 bread in one command costs 1,068,230 mg, while commands of 10 + 40 cost 982,480 mg: the first command raises trust across the 60 band boundary, and the next command receives the `-10%` modifier. `data/balance.json` defines the band modifiers; `src/sim/step.ts` reads the current trust band for each command.
- Affected test/assertion (if any): T5 regression comparing whole and split buys across a trust-band boundary.
- Interim ruling used in code: Owner ruling (2026-12-16): snapshot each instantiated NPC's trust-price modifier before processing commands. All trades in that tick, including queued commands, use the same applicable modifier. Trust changes apply immediately per event and affect pricing from the next tick. Slippage, inventory, treasury, cargo capacity, and daily trust caps still update per command. Snapshot only the required scalar modifiers in tick-local context; do not snapshot the full state or add persistent pricing state.
- Status: RESOLVED (owner ruling)

## 2026-12-17 ECON-FIX C3 — Fractional trade trust
- GDD section: §5.2: `Giao dịch thành công | +1.0 mỗi 100 vàng | tính theo trị giá giao dịch thực`
- Problem: The prior regression assertion assumed trust changes only in whole points, although the GDD calculates trade trust from actual transaction value.
- Evidence: `tests/oris-trade.test.ts` sells one unit at Oris and previously asserted trust `0`; the actual 18,993-mg (18.993-gold) transaction now yields `0.18` trust.
- Affected test/assertion (if any): `tests/oris-trade.test.ts`: trust after the successful non-dumping sale, `0` -> `0.18`.
- Interim ruling used in code: Convert cumulative trade value to centi-trust using integer arithmetic, and store trust at two decimal places. This follows §5.2's transaction-value formula.
- Status: OPEN

## 2026-12-17 ECON-FIX C4 — Trust discount versus spread and round-trip pricing
- GDD section: §3.3: `P_sell_unit(Q) = P_display × (1 - spread) × slippage_sell(Q_cum, Q_cum + Q)`; §5.4: `[60, 80) | Thân thiết | −10% giá mua` and `[80, 100] | Liên minh | −15% giá mua`.
- Problem: The configured trust discounts make the buy-side trust multiplier cheaper than the sell-side spread floor, allowing same-port round-trip arbitrage. Enforcing no same-tick round-trip profit caps both discounts at the level implied by spread; the GDD does not say whether this cap is intended.
- Evidence: With `spread=0.05`, the trust-modifier floor is `(1 - spread) / (1 + spread) - 1 = -0.095238095...`. Before the clamp, the trust/spread buy factor was `0.90 × 1.05 = 0.945` for Thân thiết and `0.85 × 1.05 = 0.8925` for Liên minh, while the sell factor was `0.95`. After the clamp, both buy factors are `0.95` before slippage and rounding.

  | Band | Trust modifier before | Buy factor before | Sell factor | Effective modifier after | Buy factor after |
  |---|---:|---:|---:|---:|---:|
  | Thân thiết | -10% | 0.945 | 0.950 | -9.5238% | 0.950 |
  | Liên minh | -15% | 0.8925 | 0.950 | -9.5238% | 0.950 |

  Owner case: seed 805, tick 1, Oris bread inventory 200, player gold and city treasury 10,000,000 mg, trust 80, empty ship cargo, buy 40 then sell 40 in the same step. Before C4 this earned `25,527 mg` (buy `723,917`, sell `749,444`) and trust moved `80 -> 94`. After C4 it lost `21,112 mg` (buy `770,556`, sell `749,444`) and trust moved `80 -> 95.20`.
- Affected test/assertion (if any): New `tests/oris-buy-sell-arbitrage.test.ts`; no old pricing assertion was changed.
- Interim ruling used in code: Clamp only the buy trust modifier to `(1 - spread) / (1 + spread) - 1`; smaller discounts remain effective. This is the conservative no-arbitrage interpretation pending an owner decision.
- Owner options: increase spread; change trust-band modifiers; or define a separate cost-basis/round-trip rule. No option is selected here.
- Additional measured issue, not patched: Buying 40 bread at tick 1 and selling after `k` ticks remained profitable because `P_display` changes after the purchase. Before C4 / after C4 net gold changes were `k=1: +83,817 / +37,178 mg`, `k=10: +405,775 / +359,136 mg`, and `k=300: +668,594 / +621,955 mg`. This is a separate cross-tick price movement effect.
- Additional measured issue, not patched: Six same-tick buy-40/sell-40 cycles at trust 60 cost `734,002 mg` before C4 and `760,001 mg` after C4 while gaining the available `40` trust (trust `60 -> 100`). At trust 80 the same cycles cost `461,002 mg` before and `760,001 mg` after, gaining `20` trust before reaching the trust maximum. These results include cumulative slippage; they do not establish that the general wash-trading cost is zero.
- Status: OPEN

## 2026-12-17 TRUST-WASH — Net daily trade trust
- GDD section: §5.2: `| Giao dịch thành công | +1.0 mỗi 100 vàng | tính theo trị giá giao dịch thực |`; §5.3: `### 5.3 Chặn lỗ hổng & wash trading`, `- **Cap mỗi sự kiện:** |Δtrust| ≤ 20 (một sự kiện không thể lanza trust quá 20 điểm).`, and `- **Cap mỗi ngày game/NPC:** |Δtrust| ≤ 40 (chặn spam giao dịch nhỏ để rửa trust trong 1 ngày).`
- Problem: Gap — “trị giá giao dịch thực” does not define whether buying then selling the same goods should earn trust in both directions. Interim ruling: trust value is net quantity by game-day/NPC/item. For each item, when `B>S`, value is `floor(boughtMg × (B−S) / B)`; when `S>B`, value is `floor(soldMg × (S−B) / S)`; equal quantities yield zero. Sum item values, then desired centi-trust is `floor((carry + valueMg × gainUnits) / denom)`. Reversals reclaim only actual trade trust granted that day; dumping penalties remain independent.
- Evidence: Seed 805, tick 1, six buy-40/sell-40 bread cycles (12 commands), starting trust 60/80. Before: total cost `760,001 mg`; trust `60 -> 100` and `80 -> 100`. After: same trade values/cost, trust remains `60` and `80`. Tests also cover a buy-40/sell-40 pair separated by seven ticks and a sell-40/buy-40 pair separated by seven ticks in the same game-day; both return to starting trust. Partial resale (buy 40, sell 10) is credited from the 30-unit net value in integer centi-trust.
- Affected test/assertion (if any): New `tests/trust-wash.test.ts`; owner-approved updates to `tests/oris-t5-correctness.test.ts` (same-item buy/sell returns trust to 95 with +5/-5 reversal events) and `tests/oris-patch-regression.test.ts` (recognizes and audits `trade_reversal` allowance refunds). Existing 526-gold sale test remains `526,000 mg` and `+5.26` trust.
- Interim ruling used in code: Keep daily item volumes (`boughtQty`, `boughtMg`, `soldQty`, `soldMg`), desired centi-trust, and actually granted centi-trust in serializable state. Update the trust target after every order; increases use the existing event/day/max caps, decreases reverse actual grants without the negative event cap and return day allowance. At day boundary, store the remainder as carry and clear the day's ledger. Dumping never grants positive trade trust and its penalty is not reversed.
- Additional measured issue, not patched: Cross-day wash remains possible. Seed 805, 40 bread bought at tick 1 and resold at tick 3600 (one trade on each side of the game-day boundary): buy `851,667 mg`, sale revenue `749,444 mg`, net spend `102,223 mg`; trust `0 -> 8.51 -> 16.01`, or `6.385 gold spent per trust`. Day ledgers intentionally reset, so the two sides are counted in separate days.
- Additional measured issue, not patched: Same-item net-zero trading once per day still refreshes `lastInteractionTick` and prevents forgetting. Seed 805, balanced one-unit `go` buy/sell on ticks 1 and 3601, observed through tick 7201: trust stayed `50`, last interaction tick `3601`, and no `daily_forget` events were logged (the tick-7200 boundary was 3599 ticks after the last trade).
- Status: OPEN
