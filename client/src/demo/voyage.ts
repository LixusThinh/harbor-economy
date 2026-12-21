import type { FrameViewModel as Frame } from '../adapter/types';
import type { CreateSession, DemoSession, Order } from './contract';

export type Phase = 'home' | 'outbound' | 'oris' | 'returning' | 'finished';
export const speeds = [1, 5, 10, 30];

export class Voyage {
  readonly session: DemoSession;
  readonly start: Frame;
  frame: Frame;
  previous: Frame;
  phase: Phase = 'home';
  speed = 10;
  paused = true;
  fraction = 0;
  sold = 0;
  salesMg: number | null = 0;
  log: string[] = [];

  constructor(
    create: CreateSession,
    readonly seed = 42,
  ) {
    this.session = create(seed);
    this.start = this.frame = this.previous = this.session.snapshot();
    if (!this.frame.ship?.atHome) throw new Error('Chưa có tàu ở cảng nhà.');
    this.note('Sẵn sàng tại cảng nhà');
  }

  get settlement() {
    const a = this.start.playerGoldMg;
    const b = this.frame.playerGoldMg;
    const netMg = a == null || b == null ? null : b - a;
    const salesMg = this.salesMg;
    const townMg = netMg == null || salesMg == null ? null : netMg - salesMg;
    return { salesMg, townMg, netMg };
  }

  get item() {
    return this.session.commodity;
  }
  get stock() {
    return this.frame.inventory?.[this.item] ?? 0;
  }
  get cargo() {
    return this.frame.ship?.cargo[this.item] ?? 0;
  }
  get limit() {
    const ship = this.frame.ship!;
    return Math.max(0, Math.min(this.stock, (ship.capacity ?? 0) - ship.cargoTotal));
  }
  get sailing() {
    return this.phase === 'outbound' || this.phase === 'returning';
  }

  private note(message: string, tick = this.frame.tick) {
    this.log.unshift('T' + tick + ' · ' + message);
    this.log.length = Math.min(60, this.log.length);
  }

  private step(order?: Order) {
    const before = this.frame;
    const next = this.session.advance(1, order);
    this.previous = before;
    this.frame = next;
    // Engine events remain available for replay. The player journal uses confirmed actions.
    if (this.sailing && (this.phase === 'outbound' ? next.ship?.atOris : next.ship?.atHome)) {
      this.phase = this.phase === 'outbound' ? 'oris' : 'finished';
      this.paused = true;
      this.fraction = 0;
      this.note(this.phase === 'oris' ? 'Đã cập cảng Oris' : 'Đã trở về cảng nhà');
    }
  }

  trade(type: 'LOAD_SHIP' | 'UNLOAD_SHIP' | 'SELL_AT_ORIS', qty: number) {
    const load = type === 'LOAD_SHIP';
    const sell = type === 'SELL_AT_ORIS';
    if (this.phase !== (sell ? 'oris' : 'home')) throw new Error('Tàu chưa ở đúng cảng.');
    if (!Number.isSafeInteger(qty) || qty < 1 || qty > (load ? this.limit : this.cargo))
      throw new Error('Kiểm tra số lượng, hàng trong kho và sức chứa tàu.');
    const prior = this.frame;
    const before = this.cargo;
    this.step({ type, item: this.item, qty });
    const changed = Math.abs(this.cargo - before);
    if (!changed) throw new Error('Giao dịch chưa thực hiện được. Hãy kiểm tra hàng trên tàu và trong kho.');
    if (sell) {
      this.sold += changed;
      // The sale tick also pays wages and domestic income.
      const domesticAdjusted = (f: Frame) =>
        f.playerGoldMg == null || f.playerFaucetTotalMg == null || f.playerSinkTotalMg == null
          ? null : f.playerGoldMg - f.playerFaucetTotalMg + f.playerSinkTotalMg;
      const a = domesticAdjusted(prior);
      const b = domesticAdjusted(this.frame);
      this.salesMg = a == null || b == null || this.salesMg == null ? null : this.salesMg + b - a;
    }
    this.note((load ? 'Đã chất ' : sell ? 'Đã bán ' : 'Đã dỡ ') + changed);
  }

  depart() {
    const home = this.phase === 'home';
    if (!home && this.phase !== 'oris') throw new Error('Tàu chưa sẵn sàng.');
    if (home && !this.cargo) throw new Error('Hãy chất hàng trước khi đi.');
    this.step({ type: home ? 'SEND_SHIP_TO_ORIS' : 'SEND_SHIP_HOME' });
    if (!(this.frame.ship?.ticksToArrival ?? 0)) throw new Error('Tàu chưa rời bến.');
    this.phase = home ? 'outbound' : 'returning';
    this.note(home ? 'Xuất bến đi Oris' : 'Rời Oris về nhà');
    this.fraction = 0;
    this.paused = false;
  }

  update(seconds: number) {
    if (!this.sailing || this.paused) return;
    this.fraction += seconds * this.speed;
    // Retain backlog after a slow frame. Never run past a port decision.
    for (let n = 0; n < 12 && this.fraction >= 1; n++) {
      this.step();
      if (this.paused) break;
      this.fraction -= 1;
    }
  }
}
