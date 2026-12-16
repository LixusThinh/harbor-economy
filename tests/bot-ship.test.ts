// The bots must never strand a partial load: the ship only sails with >= 40 units,
// and loading used to happen only while the hold was empty.
import { describe, it, expect } from 'vitest';
import { newExtendedState } from '@/sim/state.js';
import { BuilderBot, LazyBot, PolicyObservation } from '@/sim/policy.js';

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
    const a = bot.act(obs({ playerShipCargo: bread(40) }));
    expect(a.type).toBe('SEND_SHIP_TO_ORIS');
  });

  it('comes home from Oris instead of staying there', () => {
    const a = bot.act(obs({ playerShipAtHome: false, playerShipAtOris: true, playerShipCargo: bread(40) }));
    expect(a.type).toBe('SEND_SHIP_HOME');
  });
});
