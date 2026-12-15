// tests/money.test.ts
// Integer milli-gold (owner ruling R10): GOLD_SCALE=1000, toMg/toGold, and the
// fractional faucet stream that floors per tick and keeps the remainder in state.
import { describe, it, expect } from 'vitest';
import { GOLD_SCALE, toGold, toMg } from '@/sim/money.js';
import { newExtendedState } from '@/sim/state.js';
import { Ledger } from '@/sim/ledger.js';
import { computeFaucetTenthsMg, faucetTenthsMg } from '@/sim/step.js';
import { BALANCE } from '@/sim/balance.js';

describe('money (integer milli-gold)', () => {
  it('converts gold to mg and back to a display string', () => {
    expect(GOLD_SCALE).toBe(1000);
    expect(toMg(0.04)).toBe(40);
    expect(toMg(0.5)).toBe(500);
    expect(toMg(0.01)).toBe(10);
    expect(toMg(5000)).toBe(5_000_000);
    expect(toGold(5_000_000)).toBe('5000.000');
    expect(toGold(40)).toBe('0.040');
  });

  it('throws when a gold value is not whole milli-gold', () => {
    expect(() => toMg(0.0001)).toThrow(/milli-gold/);
  });

  it('loads balance money fields as integer mg', () => {
    expect(Number.isInteger(BALANCE.start_gold)).toBe(true);
    expect(BALANCE.start_gold).toBe(5_000_000);
    expect(BALANCE.wage_per_worker_per_tick).toBe(40);
    expect(BALANCE.ship.upkeep_per_tick).toBe(500);
    expect(BALANCE.cash_flow.city_treasury_oris.initial_gold).toBe(100_000_000);
    expect(BALANCE.items.find((i) => i.id === 'ca')!.p_base).toBe(10_000);
  });

  it('pop 499 fish faucets exactly 3992 mg per tick', () => {
    const rawTenths = computeFaucetTenthsMg('ca', 499);
    expect(rawTenths).toBe(39920);
    const state = newExtendedState(1);
    const ledger = new Ledger(state);
    const paid = ledger.faucetStream(1, 'player', 'ca', rawTenths, 'consumer_payment');
    expect(paid).toBe(3992);
  });

  it('faucetTenthsMg returns exact tenths for valid inputs', () => {
    expect(faucetTenthsMg(10000, 0.8, 499, 1.0)).toBe(39920);
    expect(faucetTenthsMg(20000, 1.0, 200, 1.0)).toBe(40000); // banh_mi pop 200
  });

  it('faucetTenthsMg throws on a pBaseMg that is not a whole number of gold', () => {
    expect(() => faucetTenthsMg(1234, 0.8, 499, 1.0)).toThrow(/whole number of gold/);
  });

  it('faucetTenthsMg throws on a demandBaseline with more than 1 decimal', () => {
    expect(() => faucetTenthsMg(10000, 0.123, 499, 1.0)).toThrow(/more than 1 decimal/);
  });

  it('faucetTenthsMg throws when the product would be fractional', () => {
    expect(() => faucetTenthsMg(1000, 0.1, 1, 1.5)).toThrow(/not an integer/);
  });

  it('1000-tick fractional stream: sum(recorded) + remainder == theoretical total', () => {
    // vai at pop 499: demand_baseline 0.5, p_base 25 gold => 6237.5 mg/tick.
    const rawTenths = computeFaucetTenthsMg('vai', 499);
    expect(rawTenths).toBe(62375);

    const state = newExtendedState(1);
    const ledger = new Ledger(state);
    const ticks = 1000;
    let totalPaid = 0;
    for (let i = 0; i < ticks; i++) {
      totalPaid += ledger.faucetStream(1, 'player', 'vai', rawTenths, 'consumer_payment');
    }
    const remainderTenths = state.moneyRemainder['player:vai:consumer_payment'] || 0;
    const theoreticalMg = (rawTenths * ticks) / 10;
    expect(totalPaid + remainderTenths / 10).toBe(theoreticalMg);
    // faucetTotal tracks exactly the whole mg recorded.
    expect(state.player.faucetTotal).toBe(totalPaid);
  });
});
