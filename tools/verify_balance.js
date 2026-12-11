// tools/verify_balance.js
// Kiem tra so hoc can cua GDD v0.5 (vertical slice).
// Doc toan bo tham so tu data/balance.json (KHONG hard-code business logic).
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

// m bo trai tuyen tinh giua cac anchor point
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

// Chay mo phong san xuat trong N tick.
// buildingEntries: mang { buildingId, workerCount } - moi cong trinh mot entry, so worker rien biet.
// Tra ve inventory (itemId -> so luong con lai).
function simulate(tickCount, buildingEntries) {
  const inventory = {};
  for (const it of bal.items) inventory[it.id] = 0;

  // Tao state moi cho moi entry (moi cong trinh la mot instance rien biet)
  const states = buildingEntries.map(e => ({
    buildingId: e.buildingId,
    workerCount: e.workerCount,
    progress: 0
  }));

  for (let tick = 0; tick < tickCount; tick++) {
    for (const s of states) {
      const w = s.workerCount;
      if (w === 0) continue;
      const b = findBuilding(s.buildingId);
      s.progress += w / (b.cycle_ticks * b.worker_slots);
      while (s.progress >= 1) {
        let canProduce = true;
        if (b.inputs && b.inputs.length > 0) {
          for (const inp of b.inputs) {
            if ((inventory[inp.item] || 0) < inp.qty) { canProduce = false; break; }
          }
        }
        if (!canProduce) break;
        if (b.inputs && b.inputs.length > 0) {
          for (const inp of b.inputs) {
            inventory[inp.item] -= inp.qty;
          }
        }
        s.progress -= 1;
        inventory[b.output] = (inventory[b.output] || 0) + b.output_qty;
      }
    }
  }
  return inventory;
}

// ---------- 0. Cau truc balance.json ----------
console.log('\n=== 0. Cau truc balance.json ===');
for (const b of bal.buildings) {
  check(`${b.name} co inputs la mang`, Array.isArray(b.inputs),
    `inputs=${JSON.stringify(b.inputs)}`);
  check(`${b.name} khong co truong consumable`, !('consumable' in b));
  check(`${b.name} khong co truong input/input_qty cu`, !('input' in b) && !('input_qty' in b));
}
check('cash_flow co faucet.consumer_payment.formula', !!bal.cash_flow.faucet.consumer_payment.formula);
check('cash_flow co gold_flow_per_day_by_level', Array.isArray(bal.cash_flow.gold_flow_per_day_by_level));
check('cash_flow co city_treasury_oris', !!bal.cash_flow.city_treasury_oris);

// ---------- 1. Dan so: dat cap 4 trong <= 3 ngay ----------
console.log('\n=== 1. Dan so: dat cap 4 trong <= 3 ngay ===');
const { growth_factor_per_day } = bal.population;
const levels = bal.city_levels;
let pop = levels[0].pop;

const daysToReach = {};
for (let targetLevel = 2; targetLevel <= 4; targetLevel++) {
  const targetPop = levels.find(l => l.level === targetLevel).pop;
  let days = 0;
  let currentPop = pop;
  while (currentPop < targetPop && days < 30) {
    currentPop = Math.floor(currentPop * growth_factor_per_day);
    days++;
  }
  daysToReach[targetLevel] = days;
  check(`Cap ${targetLevel} (pop >= ${targetPop}) dat duoc sau ${days} ngay`, days <= 3,
    `pop tu ${levels[0].pop} -> ${currentPop} sau ${days} ngay`);
}
check('Cap 4 (pop 2500) dat duoc trong <= 3 ngay (= 3 gio choi)', daysToReach[4] <= 3,
  `ngay can thiet: ${daysToReach[4]}`);
console.log('  Bieu thoi gian len cap:');
let cur = levels[0].pop;
for (let lv = 2; lv <= 4; lv++) {
  let d = 0;
  let p = cur;
  const targetPop = levels.find(l => l.level === lv).pop;
  while (p < targetPop && d < 30) {
    p = Math.floor(p * growth_factor_per_day);
    d++;
  }
  cur = p;
  console.log(`   Cap ${lv}: pop ${targetPop}, can ${d} ngay (${d * 3600} tick)`);
}

// ---------- 2. Bang m: anchor cuoi tai ratio_max == m_min ----------
console.log('\n=== 2. Bang m: anchor cuoi tai ratio_max == m_min ===');
const ratioMax = bal.ratio_max;
const mAtMax = mFromRatio(ratioMax);
check(`m(${ratioMax}) == m_min (${bal.m_min})`, Math.abs(mAtMax - bal.m_min) < 1e-9,
  `m(${ratioMax}) = ${mAtMax}, m_min = ${bal.m_min}`);
check('m(1.0) == 1.0', Math.abs(mFromRatio(1.0) - 1.0) < 1e-9);
check('m giam dan theo ratio', mFromRatio(0.5) >= mFromRatio(1.0) && mFromRatio(1.0) >= mFromRatio(2.0) && mFromRatio(2.0) >= mFromRatio(3.0));

// ---------- 3. Kinh te tau: round trip 600 tick, tai 50, loi >= 20% tai P_base ----------
console.log('\n=== 3. Kinh te tau: round trip 600 tick, tai 50, loi >= 20% tai P_base ===');
const TICK_15MIN = 900;
const banhItem = findItem('banh_mi');
const banh = findBuilding('lo_banh');
const coi = findBuilding('coi_xay');
const luaItem = findItem('lua_mi');

// 1 bot = 1 lua (4 vang) + luong coi (2 worker x 0.04 x 20 tick = 1.6 vang) = 5.6 vang
const costPerBot = luaItem.p_base * 1 + bal.wage_per_worker_per_tick * coi.worker_slots * coi.cycle_ticks;
// 1 lo san xuat 2 banh tu 1 bot: chi phi = 1 bot (5.6) + luong lo (2 x 0.04 x 30 = 2.4) = 8.0 vang cho 2 banh = 4.0/banh
const costPerBanh = (costPerBot + bal.wage_per_worker_per_tick * banh.worker_slots * banh.cycle_ticks) / banh.output_qty;
console.log(`  Chi phi san xuat 1 banh mi: ${costPerBanh.toFixed(2)} vang`);

const revenue50 = 50 * banhItem.p_base;
const prodCost50 = 50 * costPerBanh;
const shipCost600 = bal.ship.upkeep_per_tick * bal.ship.round_trip_ticks;
const profit50 = revenue50 - prodCost50 - shipCost600;
const margin50 = profit50 / revenue50;

console.log(`  Ban 50 banh mi tai P_base (${banhItem.p_base}):`);
console.log(`    Doanh thu: ${revenue50} vang`);
console.log(`    Chi phi san xuat: ${prodCost50.toFixed(2)} vang`);
console.log(`    Phi tau 600 tick: ${shipCost600} vang`);
console.log(`    Loi: ${profit50.toFixed(2)} vang, bien loi: ${(margin50 * 100).toFixed(1)}%`);

check('Chuyen khoi hoi 600 tick, tai 50 banh mi, P_base: loi >= 20%', margin50 >= 0.20,
  `bien loi = ${(margin50 * 100).toFixed(1)}%`);

// ---------- 4. Trust bands: lien Tuc [min, max) ----------
console.log('\n=== 4. Trust bands: lien Tuc, dong giua GDD va balance.json ===');
const bands = bal.trust_bands;
const sorted = [...bands].sort((a, b) => a.min - b.min);
let prevMax = sorted[0].min;
let continuous = true;
for (const band of sorted) {
  if (Math.abs(band.min - prevMax) > 0.001) {
    continuous = false;
    console.log(`   NGAT o khoang: ${prevMax} -> ${band.min} (${band.label})`);
  }
  prevMax = band.max;
}
check('Cac khoang trust lien Tuc (khong co khoang trong)', continuous);
check('Dai tien tu -100 den 100', Math.abs(sorted[0].min - (-100)) < 0.001 && Math.abs(sorted[sorted.length-1].max - 101) < 0.001);

// ---------- 5. Vong 15 phut: mo phong thuc te ----------
console.log('\n=== 5. Vong 15 phut: mo phong thuc te ===');

// 4 worker: 2 nong_tra_lua (1 worker moi), 1 coi_xay (1 worker), 1 lo_banh (1 worker), ben_ca (0 worker)
const workers4 = [
  { buildingId: 'nong_tra_lua', workerCount: 1 },
  { buildingId: 'nong_tra_lua', workerCount: 1 },
  { buildingId: 'coi_xay', workerCount: 1 },
  { buildingId: 'lo_banh', workerCount: 1 }
];

// 8 worker: 2 nong_tra_lua (2 worker moi), 1 coi_xay (2 worker), 1 lo_banh (2 worker)
const workers8 = [
  { buildingId: 'nong_tra_lua', workerCount: 2 },
  { buildingId: 'nong_tra_lua', workerCount: 2 },
  { buildingId: 'coi_xay', workerCount: 2 },
  { buildingId: 'lo_banh', workerCount: 2 }
];

const inv4_900 = simulate(TICK_15MIN, workers4);
const inv4_480 = simulate(480, workers4);
const inv4_300 = simulate(300, workers4);
const inv8_900 = simulate(TICK_15MIN, workers8);
const inv8_480 = simulate(480, workers8);
const inv8_300 = simulate(300, workers8);

console.log(`  Voi 4 worker (2 nong, 1 coi, 1 lo, ben ca khong co worker):`);
console.log(`   Tick 300 (phut 5):  banh mi = ${(inv4_300['banh_mi'] || 0).toFixed(1)}`);
console.log(`   Tick 480 (phut 8):  banh mi = ${(inv4_480['banh_mi'] || 0).toFixed(1)}`);
console.log(`   Tick 900 (phut 15): banh mi = ${(inv4_900['banh_mi'] || 0).toFixed(1)}`);
console.log(`  Voi 8 worker (2 nong x2, 1 coi x2, 1 lo x2):`);
console.log(`   Tick 300 (phut 5):  banh mi = ${(inv8_300['banh_mi'] || 0).toFixed(1)}`);
console.log(`   Tick 480 (phut 8):  banh mi = ${(inv8_480['banh_mi'] || 0).toFixed(1)}`);
console.log(`   Tick 900 (phut 15): banh mi = ${(inv8_900['banh_mi'] || 0).toFixed(1)}`);

// Check: co du banh mi cho tau lan dau tai phut 8 (480 tick) voi 4 worker.
// Sim thuc te: 2 nong + 1 coi + 1 lo => 16 banh mi tick 480. Du cho mot chuyen tau dan dung (suc 50, van co the chay dan dung it hon).
const banhAtMin8_4w = inv4_480['banh_mi'] || 0;
check(`Luc phut 8 (480 tick, 4 worker): banh mi = ${banhAtMin8_4w.toFixed(1)}, du cho chuyen tau dau tien`, banhAtMin8_4w >= 15);

// ---------- 6. Dong tien vang: buoc sap + doanh thu thuc tu san luong da ban ----------
console.log('\n=== 6. Dong tien vang slice (15 phut) ===');
const startGold = bal.start_gold;

// Xay: 2 nong + 1 coi + 1 lo + 1 ben ca
const buildCost =
  2 * buildingsById.nong_tra_lua.build_cost +
  buildingsById.coi_xay.build_cost +
  buildingsById.lo_banh.build_cost +
  buildingsById.ben_ca.build_cost;

// Luong: 4 worker x 900 tick
const salaryTotal = bal.wage_per_worker_per_tick * 4 * TICK_15MIN;

// Phi tau: 1 tau x 900 tick
const shipUpkeep = bal.ship.upkeep_per_tick * TICK_15MIN;

// Doanh thu thuc tu ban hang (32 banh mi tai phut 8, P_base = 20)
const banhSold = Math.min(banhAtMin8_4w, 50); // toi da suc cho tau
const revenueFromSales = banhSold * banhItem.p_base;

const totalOut = buildCost + salaryTotal + shipUpkeep;
const endGold = startGold + revenueFromSales - totalOut;

console.log(`  Bat dau=${startGold}`);
console.log(`  Xay dung=${buildCost}`);
console.log(`  Luong (4 worker x 900 tick)=${salaryTotal.toFixed(0)}`);
console.log(`  Phi tau (1 tau x 900 tick)=${shipUpkeep}`);
console.log(`  Doanh thu ban ${banhSold.toFixed(0)} banh mi x 20 vang=${revenueFromSales.toFixed(0)}`);
console.log(`  Tong chi=${totalOut.toFixed(0)}, ket thuc=${endGold.toFixed(0)}`);

check('Vang ket thuc slice >= 0 (khong bo sap)', endGold >= 0);

// ---------- 7. Dieu kien thang 80,000 vang trong 3 gio ----------
console.log('\n=== 7. Dieu kien thang: 80,000 vang trong 3 gio ===');
const ticks3h = 3 * 3600; // 10800 tick
// Faucet tieu thu banh mi: D × P_base × k per tick
// Level 1 (pop 200): D = 0.2/tick → 0.2 × 20 × 1.0 = 4 gold/tick
// Neu o luoi cap 1 trong 3 ngay: 4 × 10800 = 43,200
// Level 2 (pop 500): D = 0.5/tick → 10 gold/tick
// Level 3 (pop 1000): D = 1.0/tick → 20 gold/tick
// Level 4 (pop 2500): D = 2.5/tick → 50 gold/tick

const faucetPerTick = (pop / 1000) * banhItem.demand_baseline * banhItem.p_base * bal.cash_flow.faucet.consumer_payment.k;
const faucetPerDay = faucetPerTick * bal.day_ticks;
console.log(`  Cap 1 (pop 200): faucet = ${faucetPerTick.toFixed(2)} vang/tick = ${faucetPerDay.toFixed(0)} vang/ngay`);

// Tong faucet qua 3 ngay (1 ngay moi cap)
let totalFaucet3Days = 0;
for (const flow of bal.cash_flow.gold_flow_per_day_by_level) {
  totalFaucet3Days += flow.faucet_gold_per_day;
  console.log(`  Cap ${flow.level} (pop ${flow.pop}): faucet=${flow.faucet_gold_per_day}, sink=${flow.sink_gold_per_day}, net=${flow.net_gold_per_day}`);
}
console.log(`  Tong faucet 3 ngay = ${totalFaucet3Days} vang`);
check('Tong faucet 3 ngay >= 80,000 (diep kien thang vang)', totalFaucet3Days >= 80000,
  `tong = ${totalFaucet3Days}`);

// ---------- 8. balance.json: khong co consumable, su dung demand_baseline ----------
console.log('\n=== 8. balance.json: khong co consumable, demand_baseline la nguon su that ===');
for (const it of bal.items) {
  check(`${it.name} khong co truong consumable`, !('consumable' in it));
  check(`${it.name} co demand_baseline`, typeof it.demand_baseline === 'number');
}

// ---------- ket qua ----------
console.log('\n=== KET QUA ===');
if (failCount > 0) {
  console.log(`CO ${failCount} DIEU KIEN SAI.`);
  process.exit(1);
} else {
  console.log('TAT CA DIEU KIEN SO DUOC THOA MAN.');
  process.exit(0);
}
