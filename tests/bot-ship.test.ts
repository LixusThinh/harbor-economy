// The bots must never strand a partial load: the ship only sails with >= 40 units,
// and loading used to happen only while the hold was empty.
import { describe, it, expect } from 'vitest';
import { BALANCE, getBuilding } from '@/sim/balance.js';
import { SHIP_MIN_CARGO_RATIO, SHIP_SAFETY_CYCLES } from '@/sim/config.js';
import { newExtendedState } from '@/sim/state.js';
import {
  BuilderBot,
  LazyBot,
  PolicyObservation,
  SHIP_MIN_CARGO,
  computeBreadReserve,
} from '@/sim/policy.js';
import { getDemand } from '@/sim/population.js';

function obs(over: Partial<PolicyObservation>): PolicyObservation {
  const s = newExtendedState(1);
  return {
    tick: 0, playerGold: 0, playerInventory: s.player.inventory,
    playerBuildings: [], playerWorkerCount: 0, playerWorkerSlotsUsed: 0,
    playerShipCargo: s.player.ship.cargo, playerShipCapacity: s.player.ship.capacity,
    playerShipAtHome: true, playerShipAtOris: false,
    orisStock: s.player.inventory, orisDisplayPrice: s.player.inventory, trust: 0,
    cityLevel: 1, cityPop: 200, demands: s.player.inventory, ...over,
  };
}
const bread = (n: number) => ({ ...newExtendedState(1).player.inventory, banh_mi: n });
// Home demand over one round trip at pop 200: 0.2 per tick * 600 ticks.
const RESERVE = 120;

const STAFFED_L1_BREAD_CHAIN: PolicyObservation['playerBuildings'] = [
  { id: 'nong_tra_lua', count: 3 },
  { id: 'coi_xay', count: 2 },
  { id: 'lo_banh', count: 3 },
];
const STAFFED_L1_WORKERS = STAFFED_L1_BREAD_CHAIN.reduce(
  (sum, b) => sum + b.count * getBuilding(b.id).worker_slots,
  0
);

describe.each([['builder', new BuilderBot()], ['lazy', new LazyBot()]])('%s bot ship', (_name, bot) => {
  it('does not load a shipment too small to sail', () => {
    const a = bot.act(obs({ playerInventory: bread(RESERVE + 2) }));
    expect(a.type).not.toBe('LOAD_SHIP');
  });

  it('keeps one round trip of home demand when loading', () => {
    const a = bot.act(obs({ playerInventory: bread(RESERVE + 45) }));
    expect(a).toMatchObject({ type: 'LOAD_SHIP', item: 'banh_mi', qty: 45 });
  });

  it('tops up a partial load until it can sail', () => {
    const cargo = bread(2);
    const a = bot.act(obs({ playerShipCargo: cargo, playerInventory: bread(RESERVE + 100) }));
    expect(a).toMatchObject({ type: 'LOAD_SHIP', qty: 48 });
  });

  it('sails with a full enough hold', () => {
    const a = bot.act(obs({ playerShipCargo: bread(SHIP_MIN_CARGO) }));
    expect(a.type).toBe('SEND_SHIP_TO_ORIS');
  });

  it('does not sail below the profitability threshold', () => {
    const a = bot.act(obs({ playerShipCargo: bread(SHIP_MIN_CARGO - 1) }));
    expect(a.type).not.toBe('SEND_SHIP_TO_ORIS');
  });

  it('sells Oris bread cargo before sending the ship home', () => {
    const a = bot.act(obs({ playerShipAtHome: false, playerShipAtOris: true, playerShipCargo: bread(40) }));
    expect(a).toMatchObject({ type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 40 });
  });

  it('sends the ship home from Oris once bread cargo is empty', () => {
    const a = bot.act(obs({ playerShipAtHome: false, playerShipAtOris: true, playerShipCargo: bread(0) }));
    expect(a).toMatchObject({ type: 'SEND_SHIP_HOME' });
  });

  it('computes minimum cargo threshold from ship capacity', () => {
    const customCapacity = BALANCE.ship.capacity * 2;
    const expectedMinCargo = Math.floor(customCapacity * SHIP_MIN_CARGO_RATIO);
    expect(expectedMinCargo).toBeGreaterThan(SHIP_MIN_CARGO);

    const below = bot.act(obs({ playerShipCapacity: customCapacity, playerShipCargo: bread(expectedMinCargo - 1) }));
    expect(below.type).not.toBe('SEND_SHIP_TO_ORIS');

    const atThreshold = bot.act(obs({ playerShipCapacity: customCapacity, playerShipCargo: bread(expectedMinCargo) }));
    expect(atThreshold.type).toBe('SEND_SHIP_TO_ORIS');
  });

  it('uses bakery-cycle safety reserve when bread chain is staffed, and full round-trip reserve when unstaffed', () => {
    const staffedObs = obs({
      playerBuildings: STAFFED_L1_BREAD_CHAIN,
      playerWorkerCount: STAFFED_L1_WORKERS,
    });
    const unstaffedObs = obs({
      playerBuildings: STAFFED_L1_BREAD_CHAIN,
      playerWorkerCount: 0,
    });
    const expectedSafetyReserve = Math.ceil(
      getDemand('banh_mi', 200) * getBuilding('lo_banh').cycle_ticks * SHIP_SAFETY_CYCLES
    );
    expect(computeBreadReserve(staffedObs)).toBe(expectedSafetyReserve);
    expect(computeBreadReserve(unstaffedObs)).toBe(RESERVE);

    const stock = expectedSafetyReserve + SHIP_MIN_CARGO;
    expect(stock).toBeLessThan(RESERVE + SHIP_MIN_CARGO);

    const staffedAction = bot.act({ ...staffedObs, playerInventory: bread(stock) });
    expect(staffedAction).toMatchObject({ type: 'LOAD_SHIP', item: 'banh_mi', qty: SHIP_MIN_CARGO });

    const unstaffedAction = bot.act({ ...unstaffedObs, playerInventory: bread(stock) });
    expect(unstaffedAction.type).not.toBe('LOAD_SHIP');
  });
});
