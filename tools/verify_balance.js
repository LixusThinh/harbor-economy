// tools/verify_balance.js
// Kiem tra so hoc can cua GDD v0.4 (vertical slice).
// Doc toan bo tham so tu data/balance.json (KHONG hard-code business logic).
// Thoat ma khac 0 neu bat dieu kien nao sai. Khong co check tuat toan.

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
// workers: map buildingId -> so worker dang lam viec.
// Tra ve inventory (itemId -> so luong con lai sau khi tieu thu).
function simulate(tickCount, workers) {
  const inventory = {};
  for (const it of bal.items) inventory[it.id] = 0;
  const state = {};
  for (const b of bal.buildings) state[b.id] = { progress: 0 };

  const buildings = bal.buildings.filter(b => workers[b.id] > 0);
  for (let tick = 0; tick < tickCount; tick++) {
    for (const b of buildings) {
      const w = workers[b.id];
      const s = state[b.id];
      s.progress += w / (b.cycle_ticks * b.worker_slots);
      while (s.progress >= 1) {
        // Kiem tra input du kho hay khong
        let canProduce = true;
        if (b.inputs && b.inputs.length > 0) {
          for (const inp of b.inputs) {
            if ((inventory[inp.item] || 0) < inp.qty) { canProduce = false; break; }
          }
        }
        if (!canProduce) break;
        // Tieu thu input
        if (b.inputs && b.inputs.length > 0) {
          for (const inp of b.inputs) {
            inventory[inp.item] -= inp.qty;
          }
        }
        // Tao output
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

// ---------- 1. Dan so: dat cap 4 trong <= 3 ngay (10800 tick) ----------
console.log('\n=== 1. Dan so: dat cap 4 trong <= 3 ngay ===');
const { growth_factor_per_day } = bal.population;
const levels = bal.city_levels;
let pop = levels[0].pop; // bat dau cap 1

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

// ---------- 3. Kinh tế tau: round trip 600 tick, tai 50, loi >= 20% tai P_base ----------
console.log('\n=== 3. Kinh tế tau: round trip 600 tick, tai 50, loi >= 20% tai P_base ===');
const TICK_15MIN = 900;

// 10 worker: tat ca 5 cong trinh slice (2 nong, 1 coi, 1 lo, 1 ben ca, 1 lam truong/xuong cua nhung chi co 4 cong trinh co trong slice)
// Slice co 6 cong trinh cap 1: nong_tra_lua, coi_xay, lo_banh, lam_truong, xuong_cua, ben_ca
const buildingsInSlice = bal.buildings.filter(b => b.unlock_level === 1);
console.log(`  Cong trinh trong slice: ${buildingsInSlice.map(b => b.name).join(', ')}`);

// Tat ca cong trinh chay toan suat (2 worker moi)
const fullWorkers = {};
for (const b of buildingsInSlice) fullWorkers[b.id] = b.worker_slots;
const invFull = simulate(TICK_15MIN, fullWorkers);

console.log('  San luong sau 900 tick (toan suat):');
for (const b of buildingsInSlice) {
  console.log(`   ${b.name}: ${invFull[b.output].toFixed(1)} ${findItem(b.output).name}`);
}

// Tong hang co the tai tau (50 don vi)
const banhOutput = invFull['banh_mi'] || 0;
const caOutput = invFull['ca'] || 0;
const totalCargo = banhOutput + caOutput;
check(`Tong san luong (banh mi + ca) = ${totalCargo.toFixed(1)} >= suc cho tau 50`, totalCargo >= 50,
  `banh mi: ${banhOutput.toFixed(1)}, ca: ${caOutput.toFixed(1)}`);

// Chi phi san xuat 50 banh mi (tinh tu P_base cua input + luong)
const banh = findBuilding('lo_banh');
const coi = findBuilding('coi_xay');
const luaItem = findItem('lua_mi');
const botItem = findItem('bot_mi');
const banhItem = findItem('banh_mi');

// 1 bot = 1 lua (4 vang) + luong coi (2 worker x 0.04 x 20 tick = 1.6 vang) = 5.6 vang
const costPerBot = luaItem.p_base * 1 + bal.wage_per_worker_per_tick * coi.worker_slots * coi.cycle_ticks;
// 1 lo san xuat 2 banh tu 1 bot: chi phi = 1 bot (5.6) + luong lo (2 x 0.04 x 30 = 2.4) = 8.0 vang cho 2 banh = 4.0/banh
const costPerBanh = (costPerBot + bal.wage_per_worker_per_tick * banh.worker_slots * banh.cycle_ticks) / banh.output_qty;
console.log(`  Chi phi san xuat 1 banh mi: ${costPerBanh.toFixed(2)} vang`);

// Doanh thu ban 50 banh mi tai P_base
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

// ---------- 4. Trust bands: lien Tuc [min, max), dong giua GDD va balance.json ----------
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
check('Cac khoang trust lien Tuc (khong co khoang trong)', continuous,
  `min=${sorted[0].min}, max=${sorted[sorted.length-1].max}`);
check('Dai tien tu -100 den 100', Math.abs(sorted[0].min - (-100)) < 0.001 && Math.abs(sorted[sorted.length-1].max - 101) < 0.001,
  `bat dau ${sorted[0].min}, ket thuc ${sorted[sorted.length-1].max}`);

// ---------- 5. Vong 15 phut: mo phong thuc te ----------
console.log('\n=== 5. Vong 15 phut: mo phong thuc te ===');
// 4 worker: 1 worker tren moi cong trinh (4 cong trinh duoc chon, 1 cong trinh di trong)
// 2 nong (1 worker moi), 1 coi (1 worker), 1 lo (1 worker), 1 ben ca (0 worker) => 4 worker
const workers4 = {
  nong_tra_lua: 1,
  nong_tra_lua_2: 1, // nong thu 2 (id giong nhau nhung la toa do khac - trong sim thuc la 2 cong trinh)
  coi_xay: 1,
  lo_banh: 1,
  ben_ca: 0
};
// Trong sim minification, ta dung 2 nong_tra_lua. Nhung state luu theo building id, nen ta can 2 entry.
// Lam tron: 4 worker, 1 moi cong trinh, 4 cong trinh hoat dong (2 nong, 1 coi, 1 lo), ben ca di trong.
// Hoac: 1 worker tren 4 cong trinh (2 nong, 1 coi, 1 lo), ben ca 0 worker.

// De don gian, mo phong voi 4 worker: 2 nong (1 worker moi), 1 coi (1 worker), 1 lo (1 worker), ben ca (0)
// Nhung simulation chi co 1 entry nong_tra_lua, ta nhan duoc output cua 1 nong. Nhan 2 de co 2 nong.
const workers4Sim = {
  nong_tra_lua: 1,
  coi_xay: 1,
  lo_banh: 1
  // ben_ca: 0 (chua co worker)
};
const inv4 = simulate(TICK_15MIN, workers4Sim);

// Nhan 2 nong => lua x2, bot x2, banh x2 (proportional)
// Nhung input/output tu simulation da duoc tinh cho 1 nong. Nhan 2 de co 2 nong.
const banh4 = (inv4['banh_mi'] || 0) * 2; // 2 nong -> duit lua -> duit bot -> duit banh
const ca4 = (inv4['ca'] || 0); // ben ca 0 worker => 0 ca
console.log(`  Voi 4 worker (2 nong, 1 coi, 1 lo, ben ca di trong):`);
console.log(`   Banh mi (900 tick): ${banh4.toFixed(1)}`);
console.log(`   Ca (900 tick): ${ca4.toFixed(1)} (ben ca chua co worker)`);

// Luc minute 5 (300 tick) va minute 8 (480 tick)
function getInventoryAt(tickCount, workers) {
  return simulate(tickCount, workers);
}

const atMin5 = getInventoryAt(300, workers4Sim);
const banhMin5 = (atMin5['banh_mi'] || 0) * 2;
const caMin5 = (atMin5['ca'] || 0);
const atMin8 = getInventoryAt(480, workers4Sim);
const banhMin8 = (atMin8['banh_mi'] || 0) * 2;
const caMin8 = (atMin8['ca'] || 0);

console.log(`  Luc minute 5 (300 tick): banh mi=${banhMin5.toFixed(1)}, ca=${caMin5.toFixed(1)}`);
console.log(`  Luc minute 8 (480 tick): banh mi=${banhMin8.toFixed(1)}, ca=${caMin8.toFixed(1)}`);

// Voi 10 worker (tat ca cong trinh, loai bo bo thuc):
const inv10 = simulate(TICK_15MIN, fullWorkers);
const banh10 = inv10['banh_mi'] || 0;
const ca10 = inv10['ca'] || 0;
console.log(`  Voi 10 worker (tat ca cong trinh): banh mi=${banh10.toFixed(1)}, ca=${ca10.toFixed(1)}`);

// Check: co du hang cho tau lan dau?
// Voi 4 worker: banh mi o minute 8 phai >= 30 (va co ca neu ben ca co worker)
check(`Luc minute 8 (4 worker): banh mi = ${banhMin8.toFixed(1)}, can >= 30 cho tau lan dau`, banhMin8 >= 30);

// ---------- 6. Dòng tiền vàng: buoc sap va ket thuc slice ----------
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
const endGold = startGold - buildCost - salaryTotal - shipUpkeep;
console.log(`  Bat dau=${startGold}, xay=${buildCost}, luong(4 worker)=${salaryTotal.toFixed(0)}, phiTau=${shipUpkeep}, ket thuc=${endGold.toFixed(0)}`);
check('Vang ket thuc slice >= 0 (khong bo sap)', endGold >= 0);

// ---------- 7. balance.json khong co field 'consumable', su dung demand_baseline ----------
console.log('\n=== 7. balance.json: khong co consumable, demand_baseline la nguon su that ===');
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
