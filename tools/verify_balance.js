// tools/verify_balance.js
// Kiem tra so hoc can cua GDD v0.2 (vertical slice)
// Chay: node tools/verify_balance.js

const TICK_PER_DAY = 3600; // 1 ngay game = 3600 tick (1 tick = 1s real)
const SPREAD = 0.05;

const P_BASE = {
  'Lúa mì': 4, 'Bột mì': 8, 'Bánh mì': 20, 'Gỗ': 5, 'Ván gỗ': 12,
  'Cá': 10, 'Bông': 8, 'Vải': 25, 'Mía': 6, 'Rum': 35
};
const BASELINE = {
  'Lúa mì': 0.5, 'Bột mì': 0, 'Bánh mì': 1.0, 'Gỗ': 0.3, 'Ván gỗ': 0.4,
  'Cá': 0.8, 'Bông': 0, 'Vải': 0.5, 'Mía': 0, 'Rum': 0.6
};

// City levels: pop & cap PER GOOD
const LEVELS = [
  {level:1, pop:200,  cap:5000},
  {level:2, pop:500,  cap:10000},
  {level:3, pop:1000, cap:15000},
  {level:4, pop:2500, cap:20000},
  {level:5, pop:5000, cap:25000},
];

let allOk = true;
function check(label, cond){
  console.log(`${cond?'OK  ':'FAIL'} ${label}`);
  if(!cond) allOk=false;
}

console.log('=== 1. S_ref < cap kho (moi hang), S_ref = D * 1 ngay ===');
for (const lv of LEVELS){
  const D_bread = (lv.pop/1000) * BASELINE['Bánh mì'];
  const S_ref = D_bread * TICK_PER_DAY;
  check(`L${lv.level} pop=${lv.pop} D_banh=${D_bread.toFixed(3)}/tick S_ref=${S_ref.toFixed(0)} cap=${lv.cap}`, S_ref < lv.cap);
}

console.log('\n=== 2. So cong trinh can de thoa 100% D[Banh mi] tai moi cap dan ===');
const rate_lo = 2/30;   // banh/tick (1 lo, 2 worker, chu ky 30)
const rate_coi = 1/20;  // bot/tick
const rate_nong = 1/30; // lua/tick
// 1 lo can 1/30 bot/tick -> (1/30)/(1/20) = 2/3 coi ; 1 coi can 1/20 lua -> 1.5 nong ; 1 lo <=> 1 nong
for (const lv of LEVELS){
  const D = (lv.pop/1000)*BASELINE['Bánh mì'];
  const lo = Math.ceil(D/rate_lo);
  const coi = Math.ceil(lo*(2/3));
  const nong = Math.ceil(lo*1.0);
  console.log(`L${lv.level} pop=${lv.pop} D=${D.toFixed(3)}/tick -> lo=${lo} coi=${coi} nong=${nong} (tong=${lo+coi+nong})`);
}

console.log('\n=== 3. Pricing bang tra (khong pow) : stock_ratio -> m ===');
function mFromRatio(ratio){
  if (ratio<=0.25) return 2.0;
  if (ratio<=0.5)  return 1.5;
  if (ratio<=1.0)  return 1.0;
  if (ratio<=2.0)  return 0.7;
  return 0.4;
}
for (const r of [0.1,0.25,0.5,1.0,2.0,5.0]){
  console.log(`ratio=${r} m=${mFromRatio(r)} P_banhmi=${20*mFromRatio(r)}`);
}

console.log('\n=== 4. Slippage ban : P_sell = Pdisplay*(1-spread)*slip, slip=clamp(1-0.5*Q/S,0.5,1) ===');
function sellPrice(Pdisplay, Q, S){
  const slip = Math.min(1, Math.max(0.5, 1.0 - 0.5*(Q/Math.max(S,1))));
  return Pdisplay*(1-SPREAD)*slip;
}
const p1 = sellPrice(20,150,200);
console.log(`TH1: Q=150 S=200 Pdisplay=20 -> P_sell_unit=${p1.toFixed(3)} (nguong 0.7*20=14) ${p1<14?'PHA GIA (=> trust -)':'khong pha gia'}`);
console.log(`   Tong tien nhan = ${(150*p1).toFixed(0)} vang`);
const p6 = sellPrice(35,160,300);
console.log(`TH6: Q=160 rum S=300 Pdisplay=35 -> P_sell_unit=${p6.toFixed(3)} (nguong 0.7*35=24.5) ${p6<24.5?'PHA GIA':'khong pha gia'}`);
console.log(`   Tong tien nhan = ${(160*p6).toFixed(0)} vang`);

console.log('\n=== 5. Duong tin trust trong 15 phut (900 tick) ===');
let trust=0;
trust += 3*5;  // 3 giao dich ~1000 vang/luc -> +5/luc
trust += 10;   // 1 hop dong hoan thanh
console.log(`Trust sau 15 phut (3 giao dich + 1 hop dong): ${trust}  (co duong len toi lien minh 80)`);

console.log('\n=== 6. Ngansach vang slice (15 phut = 900 tick) ===');
const startGold=5000;
const buildCost = 2*200 + 300 + 400;  // 2 nong + 1 coi + 1 lo
const salaryPerTick = 6*0.2;          // 6 worker, 0.2/tick
const salaryTotal = salaryPerTick*900;
const shipUpkeep = 2*900;             // 1 tau
const endGold = startGold - buildCost - salaryTotal - shipUpkeep;
console.log(`Bat dau ${startGold} - xayDung ${buildCost} - luong ${salaryTotal} - phiTau ${shipUpkeep} = Cuoi ${endGold} ${endGold>=0?'DUONG':'AM'}`);

console.log('\n=== KET QUẢ ===');
console.log(allOk ? 'Tat ca dieu kien so duoc thoa man' : 'CO DIEU KIEN CHUA DUOC');
