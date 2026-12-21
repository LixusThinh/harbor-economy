import './game.css';
import { MapRenderer } from '../render/mapRenderer';
import type { CreateSession } from './contract';
import { Voyage, speeds, type Phase } from './voyage';

const labels: Record<Phase, string> = {
  home: 'Cảng nhà',
  outbound: 'Đi Oris',
  oris: 'Cảng Oris',
  returning: 'Về nhà',
  finished: 'Đã cập bến',
};
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const fmt = (n: number | null | undefined) => (n == null ? '—' : number.format(n));

export function mount(root: HTMLElement, create: CreateSession) {
  let run = new Voyage(create);
  root.innerHTML = `
    <header><div class="brand">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="22" fill="#fda77d"/>
        <path fill="#102944" d="M21 6v18H9zm3 4 10 14H24zM6 26h32l-6 7H12z"/>
        <path stroke="#102944" d="M12 36q5 -2 10 0t10 0" fill="none" stroke-width="2"/>
      </svg>Harbor Economy</div>
      <div class="metrics"><span>Vàng<b id="gold"></b></span><span>Dân số<b id="pop"></b></span>
      <span>Kho nhà<b id="stock"></b></span></div>
      <button id="reset">↺ Chơi lại</button>
    </header>
    <main>
      <section class="map" aria-label="Bản đồ và thời gian">
        <canvas aria-label="Tuyến hàng hải từ cảng nhà đến Oris"></canvas>
        <div class="controls"><button id="pause"></button>
        <div id="speeds" role="group" aria-label="Tốc độ mô phỏng"></div>
        <span id="clock"></span></div>
      </section>
      <aside>
        <small>CHUYẾN TÀU ĐẦU TIÊN</small>
        <h1 id="phase" aria-live="polite"></h1>
        <p id="guide"></p>
        <div class="manifest">
          <div class="line"><b id="item"></b><strong id="cargo"></strong></div>
          <progress id="space" aria-label="Sức chứa đã dùng"></progress>
          <div class="line"><span>Giá tham khảo tại Oris</span><b id="price"></b></div>
        </div>
        <p id="receipt"></p><div id="orders">
          <div class="line"><label for="qty">Số lượng</label><input type="number" id="qty" min="1" step="1" required></div>
          <input type="range" id="range" min="1" aria-label="Chọn số lượng">
          <div class="line"><button id="load">Chất hàng</button><button id="unload">Dỡ hàng</button></div>
          <button id="sell" class="primary">Bán tại Oris</button>
        </div>
        <div id="travel"><div class="line">Còn lại <b id="eta"></b></div>
          <progress id="distance" aria-label="Tiến độ chuyến đi"></progress></div>
        <div id="report">
          <dl class="ledger" aria-label="Thay đổi ngân khố">
            <div><dt>Thu từ bán hàng</dt><dd id="sales"></dd></div>
            <div><dt>Thu chi ròng tại cảng nhà</dt><dd id="town"></dd></div>
            <div><dt>Thay đổi ngân khố</dt><dd id="net"></dd></div>
          </dl>
          <div id="totals"></div>
        </div>
        <p id="error" role="alert"></p>
        <button id="go" class="primary"></button>
      </aside>
      <section class="journal"><div class="line"><h2>Nhật ký chuyến đi</h2><a href="?mode=replay">Mở bản ghi khác ↗</a></div>
        <ol id="log"></ol></section>
    </main>
    <dialog><h2>Chơi lại từ đầu?</h2><p>Chuyến hiện tại sẽ kết thúc. Cảng và hàng hóa sẽ trở về trạng thái ban đầu.</p>
    <form method="dialog" class="line"><button value="cancel">Tiếp tục</button><button value="reset" class="primary">Chơi lại</button></form></dialog>`;
  const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  const btn = (id: string) => el<HTMLButtonElement>(id);
  const qty = el<HTMLInputElement>('qty');
  const range = el<HTMLInputElement>('range');
  const canvas = root.querySelector('canvas')!;
  const renderer = new MapRenderer(canvas);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = root.querySelector('dialog')!;
  let history: { tick: number; pop: number | null }[] = [];
  let lastLog = '';
  let lastPhase: Phase | undefined;
  let last = performance.now();
  let previousResult = '';
  let lastTick = -1;

  function draw() {
    const f = run.frame;
    if (history.at(-1)?.tick !== f.tick) history.push({ tick: f.tick, pop: f.cityPopulation });
    const smooth = run.sailing && !reduced.matches;
    renderer.render({
      frame: smooth ? run.previous : f,
      nextFrame: f,
      alpha: smooth ? Math.min(1, run.fraction) : 0,
      meta: run.session.meta,
      populationSeries: history,
    });
  }

  function controls() {
    const n = qty.valueAsNumber;
    const valid = Number.isSafeInteger(n) && n > 0;
    btn('load').disabled = !valid || n > run.limit;
    btn('unload').disabled = btn('sell').disabled = !valid || n > run.cargo;
    btn('go').disabled = run.phase === 'home' && !run.cargo;
    btn('pause').disabled = !run.sailing;
    btn('pause').textContent = !run.sailing ? 'Đang neo' : run.paused ? '▶ Tiếp tục' : 'Ⅱ Tạm dừng';
    for (const node of Array.from(el('speeds').querySelectorAll('button')))
      node.setAttribute('aria-pressed', String(Number(node.value) === run.speed));
  }

  function refresh() {
    const { frame: f, phase, session, start, item } = run;
    const home = phase === 'home',
      oris = phase === 'oris',
      done = phase === 'finished';
    const ship = f.ship!;
    const scale = session.meta.goldScale;
    const gold = (mg?: number | null) => (mg == null ? '—' : fmt(mg / scale));
    const price = f.oris.displayMg?.[item];
    const name = session.meta.items.find((i) => i.id === item)?.name ?? item;
    el('item').textContent = name + ' trên tàu';
    el('stock').textContent = fmt(run.stock) + ' ' + name.toLowerCase();
    el('gold').textContent = gold(f.playerGoldMg);
    el('pop').textContent = fmt(f.cityPopulation);
    el('clock').textContent = 'Tick ' + fmt(f.tick);
    el('phase').textContent = labels[phase];
    el('cargo').textContent = fmt(run.cargo) + ' / ' + fmt(ship.capacity);
    const space = el<HTMLProgressElement>('space');
    space.max = ship.capacity || 1;
    space.value = ship.cargoTotal;
    el('price').textContent = gold(price) + ' vàng';
    el('receipt').textContent = oris && run.sold
      ? 'Đã bán ' + run.sold + ' · Thu ' + gold(run.salesMg) + ' vàng' : '';
    el('orders').hidden = !(home || (oris && run.cargo > 0));
    btn('load').hidden = btn('unload').hidden = !home;
    btn('sell').hidden = !oris;
    btn('go').hidden = run.sailing;
    btn('go').textContent = home ? 'Xuất bến →' : done ? 'Thử lại cùng điều kiện' : 'Trở về cảng nhà';
    btn('go').classList.toggle('primary', !oris || !run.cargo);
    el('travel').hidden = !run.sailing;
    const distance = el<HTMLProgressElement>('distance');
    distance.max = session.meta.portDistanceTicks;
    distance.value = distance.max - (ship.ticksToArrival ?? 0);
    el('eta').textContent = fmt(ship.ticksToArrival) + ' tick';
    const max = home ? Math.max(run.limit, run.cargo) : run.cargo;
    qty.max = range.max = String(Math.max(max, 1));
    if (phase !== lastPhase || qty.valueAsNumber > max) {
      qty.value = String(Math.max(1, oris ? run.cargo : Math.ceil(run.limit / 2)));
      range.value = qty.value;
    }
    el('guide').textContent = home
      ? run.cargo
        ? 'Có thể chất thêm ' +
          run.limit +
          ' hoặc dỡ tối đa ' +
          run.cargo +
          '. Xuất bến khi đã sẵn sàng.'
        : 'Chọn lượng hàng mang đi rồi nhấn Chất hàng. Hãy để lại đủ hàng cho dân ở nhà.'
      : oris
        ? run.cargo
          ? 'Giá thực nhận phụ thuộc lượng bán. Hàng chưa bán sẽ theo tàu về nhà.'
          : 'Hàng đã bán hết. Đưa tàu về để xem kết quả.'
        : done
          ? 'Tiền bán hàng cộng với thu chi tại cảng nhà là mức thay đổi ngân khố.'
          : 'Chọn tốc độ dưới bản đồ. Tàu tự dừng khi cập cảng.';
    el('report').hidden = !done;
    if (done && lastPhase !== 'finished') {
      const summary =
        'Chở đi ' +
        (run.sold + run.cargo) +
        ' · Bán ' +
        run.sold +
        ' · Vàng ' +
        gold(f.playerGoldMg) +
        ' · Dân ' +
        fmt(f.cityPopulation) +
        ' · Kho ' +
        fmt(run.stock) +
        ' · ' +
        (f.tick - start.tick) +
        ' tick';
      const { salesMg, townMg, netMg } = run.settlement;
      const signedGold = (mg: number | null) =>
        mg == null ? '—' : (mg > 0 ? '+' : '') + gold(mg) + ' vàng';
      el('sales').textContent = signedGold(salesMg);
      el('town').textContent = signedGold(townMg);
      el('net').textContent = signedGold(netMg);
      el('totals').innerText =
        'Vàng: ' +
        gold(start.playerGoldMg) +
        ' → ' +
        gold(f.playerGoldMg) +
        '\nDân số: ' +
        fmt(start.cityPopulation) +
        ' → ' +
        fmt(f.cityPopulation) +
        '\nKho nhà: ' +
        fmt(start.inventory?.[item]) +
        ' → ' +
        fmt(run.stock) +
        '\nChở đi: ' +
        (run.sold + run.cargo) +
        ' · Đã bán: ' +
        run.sold +
        '\nHàng mang về: ' +
        run.cargo +
        ' · Thời gian: ' +
        (f.tick - start.tick) +
        ' tick' +
        (previousResult ? '\n\nChuyến trước\n' + previousResult : '');
      previousResult = summary;
    }
    if (run.log[0] !== lastLog) {
      el('log').replaceChildren(
        ...run.log.map((text) => {
          const row = document.createElement('li');
          const split = text.indexOf(' · ');
          const tick = document.createElement('span');
          tick.textContent = text.slice(0, split);
          row.append(tick, text.slice(split + 3));
          return row;
        }),
      );
      lastLog = run.log[0];
    }
    lastPhase = phase;
    lastTick = f.tick;
    controls();
  }

  function attempt(fn: () => void) {
    el('error').textContent = '';
    try {
      fn();
    } catch (e) {
      run.paused = true;
      el('error').textContent = e instanceof Error ? e.message : String(e);
    }
    last = performance.now();
    refresh();
    draw();
  }
  function restart() {
    attempt(() => {
      run = new Voyage(create, run.seed);
      lastPhase = undefined;
      lastLog = '';
      history = [];
    });
  }
  qty.oninput = () => {
    range.value = qty.value;
    controls();
  };
  range.oninput = () => {
    qty.value = range.value;
    controls();
  };
  btn('load').onclick = () => attempt(() => run.trade('LOAD_SHIP', qty.valueAsNumber));
  btn('unload').onclick = () => attempt(() => run.trade('UNLOAD_SHIP', qty.valueAsNumber));
  btn('sell').onclick = () => attempt(() => run.trade('SELL_AT_ORIS', qty.valueAsNumber));
  btn('go').onclick = () => {
    if (run.phase === 'finished') restart();
    else attempt(() => run.depart());
    if (run.sailing) btn('pause').focus({ preventScroll: true });
  };
  btn('pause').onclick = () =>
    attempt(() => {
      run.paused = !run.paused;
    });
  btn('reset').onclick = () => dialog.showModal();
  dialog.onclose = () => {
    last = performance.now();
    if (dialog.returnValue === 'reset') restart();
    dialog.returnValue = '';
  };
  for (const speed of speeds) {
    const b = document.createElement('button');
    b.value = String(speed);
    b.textContent = speed + '×';
    b.onclick = () =>
      attempt(() => {
        run.speed = speed;
      });
    el('speeds').append(b);
  }
  new ResizeObserver(() => {
    renderer.resize();
    draw();
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });
  function loop(now: number) {
    if (!document.hidden && !dialog.open && !run.paused) {
      try {
        run.update(Math.max(0, now - last) / 1000);
        const changed = lastTick !== run.frame.tick;
        if (changed) {
          refresh();
          if (!run.sailing && document.activeElement === document.body)
            (run.phase === 'oris' && run.cargo ? qty : btn('go')).focus({ preventScroll: true });
        }
        if (!reduced.matches || run.paused || changed) draw();
      } catch (error) {
        attempt(() => {
          throw error;
        });
      }
    }
    last = now;
    requestAnimationFrame(loop);
  }
  renderer.resize();
  refresh();
  draw();
  requestAnimationFrame(loop);
}
