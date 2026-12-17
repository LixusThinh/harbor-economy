import { describe, expect, it } from 'vitest';
import { BALANCE } from '@/sim/balance.js';
import { getDemand } from '@/sim/population.js';
import { newExtendedState } from '@/sim/state.js';
import { DEFAULT_STEPS, step } from '@/sim/step.js';
import { buyPrice, sellPrice } from '@/sim/trade.js';

describe('Oris buy/sell round-trip pricing', () => {
  it('does not profit from buying and selling the same goods at trust 80 in one tick', () => {
    const state = newExtendedState(805);
    state.player.ship.atHome = false;
    state.player.ship.atOris = true;
    state.player.ship.cargo = {};
    state.player.gold = 10_000_000;
    state.city.gold = 10_000_000;
    const oris = state.npcs.find((npc) => npc.id === 'oris')!;
    oris.trust = 80;
    oris.inventory.banh_mi = 200;
    const initialGold = state.player.gold;

    const result = step(state, [
      { id: 1, type: 'BUY_AT_ORIS', item: 'banh_mi', qty: 40 },
      { id: 2, type: 'SELL_AT_ORIS', item: 'banh_mi', qty: 40 },
    ], [DEFAULT_STEPS[0]]).state;

    expect(result.player.ship.cargo.banh_mi).toBe(0);
    expect(result.player.gold).toBeLessThanOrEqual(initialGold);
    expect(result.player.portSaleRevenue).toBeLessThanOrEqual(result.player.portBuySpend);
  });

  it('prices every configured trust band, Oris item, reference stock, display and sample quantity without a round-trip profit', () => {
    const capacity = BALANCE.city_levels[0]!.cap_per_good;
    const quantities = [...new Set([1, Math.ceil(capacity / 4), capacity])];
    for (const item of BALANCE.items) {
      const demandSRef = getDemand(item.id, 200) * BALANCE.day_ticks;
      const baseSRef = demandSRef > 0 ? demandSRef : item.default_sref;
      const references = [...new Set([
        Math.max(1, baseSRef * 0.5),
        Math.max(1, baseSRef),
        Math.max(1, baseSRef * 2),
      ])];
      const displays = [0.4, 1, 2].map((multiplier) => item.p_base * multiplier);
      for (const band of BALANCE.trust_bands) {
        for (const sRef of references) {
          for (const display of displays) {
            const context = {
              port: 'oris' as const,
              item: item.id,
              stock: 200,
              sRef,
              display,
            };
            for (const qty of quantities) {
              const buy = buyPrice(context, qty, 0, band.price_modifier);
              const sell = sellPrice(context, qty, 0);
              expect(buy.total, `${band.label}, ${item.id}, qty=${qty}, sRef=${sRef}, display=${display}`)
                .toBeGreaterThanOrEqual(sell.total);
            }
          }
        }
      }
    }
  });

  it('keeps discounts smaller than the no-arbitrage floor effective', () => {
    const context = {
      port: 'oris' as const,
      item: 'banh_mi' as const,
      stock: 200,
      sRef: 720,
      display: 20_000,
    };
    const undiscounted = buyPrice(context, 40, 0, 0).total;

    expect(buyPrice(context, 40, 0, -0.05).total).toBeLessThan(undiscounted);
    expect(buyPrice(context, 40, 0, -0.02).total).toBeLessThan(undiscounted);
  });
});
