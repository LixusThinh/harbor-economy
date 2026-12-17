// src/sim/ledger.ts
// Authoritative double-entry ledger. This is the ONLY module that mutates
// gold, inventory, cargo, money remainders, item-demand remainders, and the
// ledger entry lists / tx counter stored in state.
//
// Item entries:  { tick, item, from, to, qty, reason }  (qty non-negative int)
// Gold entries:  { tick, from, to, amount, reason, kind, txId } (amount positive int)
//
// Item accounts:  player, ship, oris (reserved/untracked), world (creation), void (destruction)
// Gold accounts:  player, oris_treasury, world, void
//
// world -> X is creation (faucet for gold, production for items).
// X -> void is destruction (sink for gold, consumption/loss for items).

import type {
  ExtendedState,
  GoldAccountId,
  GoldKind,
  ItemAccountId,
  ItemId,
  ItemLedgerEntry,
  ItemReason,
  GoldLedgerEntry,
} from './state';
import { getCityLevel } from './balance';

interface GoldRef {
  get(): number;
  set(v: number): void;
}

export class Ledger {
  constructor(private state: ExtendedState) {}

  // ================= item operations =================

  /** Create `qty` of `item` out of thin air into `account` (world -> account). */
  produce(
    tick: number,
    account: ItemAccountId,
    item: ItemId,
    qty: number,
    reason: ItemReason = 'production'
  ): void {
    this.assertItemQty(qty);
    const stock = this.itemStock(account);
    if (stock) {
      if (account === 'oris') this.checkItemCap(item, account, stock[item] || 0, qty);
      stock[item] = (stock[item] || 0) + qty;
    }
    this.state.ledger.items.push({ tick, item, from: 'world', to: account, qty, reason });
  }

  /** Destroy `qty` of `item` from `account` (account -> void). Never goes negative. */
  consume(
    tick: number,
    account: ItemAccountId,
    item: ItemId,
    qty: number,
    reason: ItemReason
  ): void {
    this.assertItemQty(qty);
    const stock = this.itemStock(account);
    if (!stock) {
      throw new Error(`ledger.consume: account "${account}" has no item stock`);
    }
    const have = stock[item] || 0;
    if (have < qty) {
      throw new Error(
        `ledger.consume: insufficient ${item} at ${account} (have ${have}, need ${qty})`
      );
    }
    stock[item] = have - qty;
    this.state.ledger.items.push({ tick, item, from: account, to: 'void', qty, reason });
  }

  /**
   * Record a recipe transformation: consume `inputQty` of `inputItem`, produce
   * `outputQty` of `outputItem`, both as reason 'transformation'.
   */
  transform(
    tick: number,
    account: ItemAccountId,
    inputItem: ItemId,
    inputQty: number,
    outputItem: ItemId,
    outputQty: number
  ): void {
    this.consume(tick, account, inputItem, inputQty, 'transformation');
    this.produce(tick, account, outputItem, outputQty, 'transformation');
  }

  /** Move `qty` of `item` from `from` to `to` (balanced transfer). */
  transferItem(
    tick: number,
    item: ItemId,
    from: ItemAccountId,
    to: ItemAccountId,
    qty: number
  ): void {
    this.assertItemQty(qty);
    const fromStock = this.itemStock(from);
    const toStock = this.itemStock(to);
    if (!fromStock || !toStock) {
      throw new Error(`ledger.transferItem: unsupported item accounts "${from}" -> "${to}"`);
    }
    const have = fromStock[item] || 0;
    if (have < qty) {
      throw new Error(
        `ledger.transferItem: insufficient ${item} at ${from} (have ${have}, need ${qty})`
      );
    }
    this.checkItemCap(item, to, toStock[item] || 0, qty);
    fromStock[item] = have - qty;
    toStock[item] = (toStock[item] || 0) + qty;
    this.state.ledger.items.push({ tick, item, from, to, qty, reason: 'transfer' });
  }

  /** Destroy `qty` of `item` via decay (account -> void, reason 'loss'). */
  loss(tick: number, account: ItemAccountId, item: ItemId, qty: number): void {
    this.consume(tick, account, item, qty, 'loss');
  }

  /**
   * Fractional item demand stream: accumulate `pop * demandTenths` (in units of
   * 1/10000 item) and consume whole items when a full unit accumulates.
   * Keeps state integer-only. Returns the whole-item count consumed this tick.
   */
  consumeStream(
    tick: number,
    account: ItemAccountId,
    item: ItemId,
    demandTenths: number,
    pop: number,
    reason: ItemReason
  ): number {
    if (!Number.isSafeInteger(demandTenths) || demandTenths < 0) {
      throw new Error(`ledger.consumeStream: demandTenths must be a non-negative integer`);
    }
    if (!Number.isSafeInteger(pop) || pop < 0) {
      throw new Error(`ledger.consumeStream: pop must be a non-negative integer`);
    }
    const key = account === 'player' ? item : `${account}:${item}`;
    let rem = (this.state.itemDemandRemainder[key] || 0) + pop * demandTenths;
    const consumeQty = Math.floor(rem / 10000);
    rem -= consumeQty * 10000;
    this.state.itemDemandRemainder[key] = rem;
    if (consumeQty > 0) this.consume(tick, account, item, consumeQty, reason);
    return consumeQty;
  }

  // ================= gold operations =================

  /** Create gold out of thin air into `to` (world -> to, kind faucet). */
  faucet(
    tick: number,
    to: GoldAccountId,
    amountMg: number,
    reason: string,
    item?: ItemId,
    commandId?: number
  ): void {
    this.assertGoldAmount(amountMg);
    const acc = this.goldOf(to);
    if (acc) acc.set(acc.get() + amountMg);
    this.bumpFaucetTotal(to, amountMg);
    this.pushGold(tick, 'world', to, amountMg, reason, 'faucet', item, commandId);
  }

  /** Destroy gold from `from` (from -> void, kind sink). Never goes negative. */
  sink(
    tick: number,
    from: GoldAccountId,
    amountMg: number,
    reason: string,
    commandId?: number
  ): void {
    this.assertGoldAmount(amountMg);
    const acc = this.goldOf(from);
    if (!acc) {
      throw new Error(`ledger.sink: account "${from}" has no gold`);
    }
    const have = acc.get();
    if (have < amountMg) {
      throw new Error(
        `ledger.sink: insufficient gold at ${from} (have ${have}, need ${amountMg})`
      );
    }
    acc.set(have - amountMg);
    this.bumpSinkTotal(from, amountMg);
    this.pushGold(tick, from, 'void', amountMg, reason, 'sink', undefined, commandId);
  }

  /** Move gold between two real accounts (kind internal_transfer). */
  internalTransfer(
    tick: number,
    from: GoldAccountId,
    to: GoldAccountId,
    amountMg: number,
    reason: string,
    commandId?: number,
    item?: ItemId
  ): void {
    this.assertGoldAmount(amountMg);
    const fromAcc = this.goldOf(from);
    const toAcc = this.goldOf(to);
    if (!fromAcc || !toAcc) {
      throw new Error(
        `ledger.internalTransfer: unsupported gold accounts "${from}" -> "${to}"`
      );
    }
    const have = fromAcc.get();
    if (have < amountMg) {
      throw new Error(
        `ledger.internalTransfer: insufficient gold at ${from} (have ${have}, need ${amountMg})`
      );
    }
    fromAcc.set(have - amountMg);
    toAcc.set(toAcc.get() + amountMg);
    this.pushGold(tick, from, to, amountMg, reason, 'internal_transfer', item, commandId);
  }

  /**
   * Fractional faucet stream (R10): accumulate `rawTenthsMg` (integer tenths of
   * mg) per tick, paying `floor(acc/10)` whole mg. Remainder stays in state,
   * hashed. Returns the whole mg paid this tick.
   */
  faucetStream(
    tick: number,
    to: GoldAccountId,
    item: ItemId,
    rawTenthsMg: number,
    reason: string
  ): number {
    if (!Number.isSafeInteger(rawTenthsMg) || rawTenthsMg < 0) {
      throw new Error(`ledger.faucetStream: rawTenthsMg must be a non-negative integer`);
    }
    const key = `${to}:${item}:${reason}`;
    let acc = (this.state.moneyRemainder[key] || 0) + rawTenthsMg;
    const pay = Math.floor(acc / 10);
    acc -= pay * 10;
    this.state.moneyRemainder[key] = acc;
    if (pay > 0) this.faucet(tick, to, pay, reason, item);
    return pay;
  }

  // ================= accessors =================

  getItems(): ItemLedgerEntry[] {
    return [...this.state.ledger.items];
  }

  getGold(): GoldLedgerEntry[] {
    return [...this.state.ledger.gold];
  }

  /** Clear the accumulated entry lists (used by the invariant checker reset). */
  clearEntries(): void {
    this.state.ledger.items = [];
    this.state.ledger.gold = [];
  }

  // ================= internals =================

  private itemStock(account: ItemAccountId): Record<ItemId, number> | null {
    switch (account) {
      case 'player':
        return this.state.player.inventory;
      case 'ship':
        return this.state.player.ship.cargo;
      case 'oris':
        return this.state.npcs.find((npc) => npc.id === 'oris')!.inventory;
      case 'world':
      case 'void':
        return null;
    }
  }

  private checkItemCap(item: ItemId, to: ItemAccountId, current: number, qty: number): void {
    let cap: number;
    if (to === 'ship') {
      const used = Object.values(this.state.player.ship.cargo).reduce((a, b) => a + b, 0);
      cap = this.state.player.ship.capacity;
      if (used + qty > cap) {
        throw new Error(`ledger.transferItem: ship cargo cap ${cap} exceeded`);
      }
      return;
    }
    if (to === 'player') {
      cap = getCityLevel(this.state.city.level).cap_per_good;
      if (current + qty > cap) {
        throw new Error(
          `ledger.transferItem: player cap ${cap} for ${item} exceeded (have ${current}, +${qty})`
        );
      }
      return;
    }
    if (to === 'oris') {
      cap = getCityLevel(1).cap_per_good;
      if (current + qty > cap) {
        throw new Error(
          `ledger.transferItem: Oris cap ${cap} for ${item} exceeded (have ${current}, +${qty})`
        );
      }
    }
  }

  private goldOf(account: GoldAccountId): GoldRef | null {
    switch (account) {
      case 'player':
        return {
          get: () => this.state.player.gold,
          set: (v) => {
            this.state.player.gold = v;
          },
        };
      case 'oris_treasury':
        return {
          get: () => this.state.city.gold,
          set: (v) => {
            this.state.city.gold = v;
          },
        };
      case 'world':
      case 'void':
        return null;
    }
  }

  private pushGold(
    tick: number,
    from: GoldAccountId,
    to: GoldAccountId,
    amount: number,
    reason: string,
    kind: GoldKind,
    item?: ItemId,
    commandId?: number
  ): void {
    this.state.ledger.gold.push({
      tick,
      from,
      to,
      amount,
      reason,
      kind,
      txId: this.nextTxId(),
      item,
      commandId,
    });
  }

  private nextTxId(): number {
    const id = this.state.ledger.nextTxId;
    this.state.ledger.nextTxId += 1;
    return id;
  }

  private bumpFaucetTotal(account: GoldAccountId, amount: number): void {
    if (account === 'player') this.state.player.faucetTotal += amount;
    else if (account === 'oris_treasury') this.state.city.faucetTotal += amount;
  }

  private bumpSinkTotal(account: GoldAccountId, amount: number): void {
    if (account === 'player') this.state.player.sinkTotal += amount;
    else if (account === 'oris_treasury') this.state.city.sinkTotal += amount;
  }

  private assertItemQty(qty: number): void {
    if (!Number.isSafeInteger(qty) || qty < 0) {
      throw new Error(`ledger: item qty must be a non-negative safe integer, got ${qty}`);
    }
  }

  private assertGoldAmount(amount: number): void {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error(`ledger: gold amount must be a positive safe integer, got ${amount}`);
    }
  }
}
