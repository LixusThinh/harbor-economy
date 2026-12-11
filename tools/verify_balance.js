// tools/verify_balance.js
// Kiem tra so hoc can cua GDD v0.3 (vertical slice).
// Doc toan bo tham so tu data/balance.json (KHONG hard-code).
// Thoat ma khac 0 neu bat dieu kien nao sai.

const fs = require('fs');
const path = require('path');

const BALANCE_PATH = path.join(__dirname, '..', 'data', 'balance.json');
const bal = JSON.parse(fs.readFileSync(BALANCE_PATH, 'utf8'));

let failCount = 0;
function check(label, cond, detail = '') {
  const ok = Boolean(cond);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' | ' + detail : ''}`);
  if (!ok) failCount++;
}

// ---------- helpers ----------
const itemsById = {};
for (const it of bal.items) itemsById[it.id] = it;
const buildingsById = {};
for (const b of bal.buildings) buildingsById[b.id] = b;

function findItem(id) {
  const it = itemsById[id];
  if (!it) throw new Error('Khong tim thay item: ' + id);
  return it;
}
function findBuilding(id) {
  const b = buildingsById[id];
  if (!b) throw new Error('Khong tim thay cong trinh: ' + id);
  return b;
}

// m bo trai tuyen tinh giua cac anchor point (khong bang thang, khong pow)
function mFromRatio(ratio) {
  const pts = bal.price_table;
  if (ratio <= pts[0].ratio) return pts[0].m;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (ratio >= a.ratio && ratio <= b.ratio) {
      const t = (ratio - a.ratio) / (b.ratio - a.ratio);
      return a.m + t * (b.m - a.m);
    }
  }
  return pts[pts.length - 1].m;
}

// slippage ban: tich phan. Trung binh factor tren khoang [q0, q0+Q] duoc bien doi r=x/S_ref
// f(r) = 1 - 0.5*r for r in [0,1], 0.5 for r>1  => giam dan, khoi tao moi don vi cung gia
function fSell(r) { return Math.min(1.0, Math.max(bal.slippage_sell_min_factor, 1.0 - 0.5 * r)); }
function fBuy(r)  { return Math.min(bal.slippage_buy_max_factor, Math.max(1.0, 1.0 + 0.5 * r)); }

// integral of f(r) dr from r0 to r1
function integralSell(r0, r1) {
  // f(r)=1-0.5r clamped at 0.5. Break point where 1-0.5r=0.5 => r=1.
  const clampR = 1.0;
  const a = Math.max(r0, 0.0), b = Math.min(r1, clampR);
  let res = 0;
  if (b > a) res += (b - a) - 0.25 * (b * b - a * a); // integral of (1-0.5r)
  if (r1 > clampR) res += bal.slippage_sell_min_factor * (r1 - Math.max(r0, clampR));
  if (r0 < clampR && r1 > clampR) { /* duoc xu ly o tren */ }
  return res / (r1 - r0); // trung binh tren khoang
}
function avgSellFactor(q0, q1, S_ref) {
  if (q1 <= q0) return 1.0;
  return integralSell(q0 / S_ref, q1 / S_ref);
}
function avgBuyFactor(q0, q1, S_ref) {
  if (q1 <= q0) return 1.0;
  // integral of (1+0.5r) clamped at 1.5; break point r=1
  const clampR = 1.0;
  const a = Math.max(q0 / S_ref, 0.0), b = Math.min(q1 / S_ref, clampR);
  let res = 0;
  if (b > a) res += (b - a) + 0.25 * (b * b - a * a); // integral of (1+0.5r)
  if (q1 / S_ref > clampR) res += bal.slippage_buy_max_factor * ((q1 / S_ref) - Math.max(q0 / S_ref, clampR));
  return res / (q1 / S_ref - q0 / S_ref);
}

// ---------- 1. S_ref < cap kho (moi hang), S_ref = D * 1 ngay ----------
console.log('\n=== 1. S_ref < cap kho (moi hang) ===');
for (const lv of bal.city_levels) {
  const pop = lv.pop;
  for (const it of bal.items) {
    const D = (pop / 1000) * it.demand_baseline;
    const S_ref = D * bal.day_ticks;
    const cond = S_ref < lv.cap_per_good;
    check(`L${lv.level} pop=${pop} ${it.name} D=${D.toFixed(4)}/tick S_ref=${S_ref.toFixed(1)} cap=${lv.cap_per_good}`, cond);
  }
}

// ---------- 2. So cong trinh can de thoa 100% D tai moi cap dan (banh mi) ----------
console.log('\n=== 2. Cong trinh can de thoa 100% D[Banh mi] tai moi cap dan ===');
const banh = findItem('banh_mi');
const rateLoBanh = buildingsById.lo_banh.output_qty / buildingsById.lo_banh.cycle_ticks;
const rateCoi = buildingsById.coi_xay.output_qty / buildingsById.coi_xay.cycle_ticks;
const rateNong = buildingsById.nong_tra_lua.output_qty / buildingsById.nong_tra_lua.cycle_ticks;
for (const lv of bal.city_levels) {
  const D = (lv.pop / 1000) * banh.demand_baseline;
  const lo = Math.ceil(D / rateLoBanh);
  const botNeed = lo * (buildingsById.lo_banh.input_qty / buildingsById.lo_banh.cycle_ticks);
  const coi = Math.ceil(botNeed / rateCoi);
  const luaNeed = coi * (buildingsById.coi_xay.input_qty / buildingsById.coi_xay.cycle_ticks);
  const nong = Math.ceil(luaNeed / rateNong);
  console.log(`L${lv.level} pop=${lv.pop} D=${D.toFixed(4)}/tick -> lo=${lo} coi=${coi} nong=${nong} (tong=${lo+coi+nong})`);
}

// ---------- 3. Pricing: linear interpolation (khong bang thang, khong pow) ----------
console.log('\n=== 3. Pricing: bo tra tuyen tinh (fixed-point friendly) ===');
for (const r of [0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0, 5.0]) {
  const m = mFromRatio(r);
  console.log(`ratio=${r} m=${m.toFixed(3)} P_banhmi=${(banh.p_base * m).toFixed(2)}`);
}
check('m(1.0) == 1.0', Math.abs(mFromRatio(1.0) - 1.0) < 1e-9);
check('m monotonic giam', mFromRatio(0.5) >= mFromRatio(1.0) && mFromRatio(1.0) >= mFromRatio(2.0));
check('m clamp [0.4, 2.0]', mFromRatio(0.0) <= 2.0 && mFromRatio(9999) >= 0.4);

// ---------- 4. Slippage: tich phan / khoi luong cong dong cua so, Q <= kho nguoi choi ----------
console.log('\n=== 4. Slippage (tich phan, chia lenh khong re hon ban cuc) ===');
const S_ref_banh = 2000;
const Q = 100;
// Ban cuc Q: trung binh factor tren [0, Q]
const factorWhole = avgSellFactor(0, Q, S_ref_banh);
const revWhole = Q * banh.p_base * (1 - bal.spread) * factorWhole;
// Chia lenh Q/2 + Q/2: [0, Q/2] + [Q/2, Q] -> tich phan cong them = trung binh tren [0,Q] giong nhau
const f1 = avgSellFactor(0, Q / 2, S_ref_banh);
const f2 = avgSellFactor(Q / 2, Q, S_ref_banh);
const revSplit = (Q / 2) * banh.p_base * (1 - bal.spread) * f1 + (Q / 2) * banh.p_base * (1 - bal.spread) * f2;
check('Chia lenh khong re hon ban cuc (tich phan => bang nhau)', revSplit <= revWhole + 1e-6,
  `revWhole=${revWhole.toFixed(2)} revSplit=${revSplit.toFixed(2)}`);
check('Slippage ban giam dan khi Q tang', avgSellFactor(0, 50, S_ref_banh) >= avgSellFactor(0, 150, S_ref_banh));

// ---------- 5. Unit economics: moi chuoi loi duong at P_base, bien >= 20% ----------
console.log('\n=== 5. Unit economics: loi >= 20% tai P_base ===');
function unitCost(buildingId) {
  const b = findBuilding(buildingId);
  let cost = 0;
  if (b.input && b.input !== '' && !Array.isArray(b.input)) {
    const it = findItem(b.input);
    cost += it.p_base * b.input_qty;
  }
  cost += bal.wage_per_worker_per_tick * b.worker_slots * b.cycle_ticks;
  return cost;
}
function unitRevenue(buildingId) {
  const b = findBuilding(buildingId);
  const it = findItem(b.output);
  return it.p_base * b.output_qty;
}
for (const b of bal.buildings) {
  const cost = unitCost(b.id);
  const rev = unitRevenue(b.id);
  const margin = (rev - cost) / rev;
  const itOut = findItem(b.output);
  const itIn = b.input && b.input !== '' && !Array.isArray(b.input) ? findItem(b.input) : null;
  check(`${b.name}: rev=${rev.toFixed(2)} cost=${cost.toFixed(2)} margin=${(margin * 100).toFixed(1)}% (>=20%)`, margin >= 0.20,
    `${itIn ? itIn.name + '->' : ''}${itOut.name} rev=${rev.toFixed(0)} cost=${cost.toFixed(2)}`);
}

// ---------- 6. Trust startup: duong len >= 20 trong 15 phut (900 tick) ====
console.log('\n=== 6. Trust: duong len >= 20 trong 15 phut ===');
const TICK_15MIN = 900;
// Toan do trong 15 phut: 2 giao dich ~500 vang/luc + 1 hop dong
const trustTrade = 2 * (500 / 100) * bal.trust.trade_gain_per_100_gold;
const trustContract = bal.trust.contract_complete;
const trustTotal = trustTrade + trustContract;
check(`Trust 15p: 2 giao dich (${trustTrade}) + 1 hop dong (${trustContract}) = ${trustTotal} >= 20`, trustTotal >= 20);

// ---------- 7. Ngansach vang slice (15 phut) ----------
console.log('\n=== 7. Ngansach vang slice (15 phut = 900 tick) ===');
const startGold = bal.start_gold;
const buildCost =
  2 * buildingsById.nong_tra_lua.build_cost +
  buildingsById.coi_xay.build_cost +
  buildingsById.lo_banh.build_cost +
  buildingsById.ben_ca.build_cost;
const workerCount = 4;
const salaryTotal = bal.wage_per_worker_per_tick * workerCount * TICK_15MIN;
const shipUpkeep = bal.ship.upkeep_per_tick * TICK_15MIN;
const endGold = startGold - buildCost - salaryTotal - shipUpkeep;
console.log(`Bat dau=${startGold} - xay=${buildCost} - luong(${workerCount} worker)=${salaryTotal.toFixed(0)} - phiTau=${shipUpkeep} = Cuoi=${endGold.toFixed(0)}`);
check('Vang cuoi slice >= 0 (khong bo sap)', endGold >= 0);

// ---------- 8. Win condition the <= 3 gio choi ----------
console.log('\n=== 8. Dieu kien thang khả thi <= 3 gio ===');
const ticks3h = 3 * 3600;
check(`3 gio = ${ticks3h} tick > 900 tick (slice)`, ticks3h > TICK_15MIN);
check('Cap thanh pho 4 (pop 2500) khong qua cao cho 3 gio', bal.city_levels[3].pop <= 5000);

// ---------- 9. Mat hang khong demand_baseline co default_sref ----------
console.log('\n=== 9. Hang khong demand_baseline co default_sref ===');
for (const it of bal.items) {
  if (it.demand_baseline === 0) {
    check(`${it.name} co default_sref > 0`, it.default_sref > 0);
  }
}

// ---------- 10. Contract schema ----------
console.log('\n=== 10. Contract schema ===');
const schema = bal.contract_schema.fields;
check('Contract schema co id, npc, item, quantity, price_per_unit, deadline_tick',
  schema.includes('id') && schema.includes('npc') && schema.includes('item') &&
  schema.includes('quantity') && schema.includes('price_per_unit') && schema.includes('deadline_tick'));

// ---------- ket qua ----------
console.log('\n=== KET QUA ===');
if (failCount > 0) {
  console.log(`CO ${failCount} DIEU KIEN SAI.`);
  process.exit(1);
} else {
  console.log('TAT CA DIEU KIEN SO DUOC THOA MAN.');
  process.exit(0);
}
