// Oris market-maker policy. The policy sees only immutable observation data;
// execution and all state mutation remain in the simulation.

import type { ItemId } from '../balance';
import { BALANCE, getCityLevel, getItem } from '../balance';
import { MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK } from '../config';
import type { ReadonlyState } from '../state';
import { getDemand } from '../population';
import { TrustResult, applyTrustChange } from '../trust';

export interface OrisObservation {
  tick: number;
  orisGold: number;
  orisStock: Record<ItemId, number>;
  orisPrices: Record<ItemId, number>;
  trust: number;
  shipDockedAtOris: boolean;
}

export interface OrisAction {
  type: 'market_maker_buy' | 'market_maker_sell' | 'wait';
  item?: ItemId;
  qty?: number;
}

export interface OrisPolicy {
  act(obs: OrisObservation): OrisAction;
}

/** Build the policy view from Oris-public state only. */
export function buildOrisObservation(state: ReadonlyState): OrisObservation {
  const oris = state.npcs.find((npc) => npc.id === 'oris')!;
  return {
    tick: state.tick,
    orisGold: state.city.gold,
    orisStock: { ...oris.inventory },
    orisPrices: Object.fromEntries(BALANCE.items.map((item) => [
      item.id,
      state.orisPrices[item.id]?.display ?? item.p_base,
    ])) as Record<ItemId, number>,
    trust: oris.trust,
    shipDockedAtOris: state.player.ship.atOris && state.player.ship.ticksToArrival === 0,
  };
}

export class DefaultOrisPolicy implements OrisPolicy {
  act(obs: OrisObservation): OrisAction {
    const { buy_trigger_ratio, sell_trigger_ratio } = BALANCE.market_maker;
    const orisPop = getCityLevel(1).pop;
    for (const item of BALANCE.consumable_items) {
      const def = getItem(item);
      const sRef = def.demand_baseline > 0
        ? getDemand(item, orisPop) * BALANCE.day_ticks
        : def.default_sref;
      // With no reference demand there is no defined surplus/shortage trigger.
      if (sRef <= 0) continue;
      const orisStock = obs.orisStock[item] || 0;
      if (orisStock > buy_trigger_ratio * sRef) {
        const excess = Math.ceil(orisStock - buy_trigger_ratio * sRef);
        const pMin = BALANCE.m_min * def.p_base;
        const affordable = pMin > 0
          ? Math.floor((obs.orisGold * MARKET_MAKER_MAX_TREASURY_SPEND_PER_TICK) / pMin)
          : 0;
        const qty = Math.min(excess, affordable);
        if (qty >= 1) return { type: 'market_maker_buy', item, qty };
      }
      if (orisStock < sell_trigger_ratio * sRef) {
        const deficit = Math.ceil(sell_trigger_ratio * sRef - orisStock);
        const qty = Math.min(deficit, orisStock);
        if (qty >= 1) return { type: 'market_maker_sell', item, qty };
      }
    }
    return { type: 'wait' };
  }
}

const defaultPolicy: OrisPolicy = new DefaultOrisPolicy();
let activePolicy: OrisPolicy = defaultPolicy;

export function setOrisPolicy(policy: OrisPolicy): void {
  activePolicy = policy;
}

export function getOrisPolicy(): OrisPolicy {
  return activePolicy;
}

export function resetOrisPolicy(): void {
  activePolicy = defaultPolicy;
}

export function applyOrisContractReward(
  trust: number,
  completed: boolean,
  dayChangeSoFar: number
): TrustResult {
  const delta = completed ? BALANCE.trust.contract_complete : -BALANCE.trust.break_contract;
  return applyTrustChange('oris', trust, delta, dayChangeSoFar);
}
