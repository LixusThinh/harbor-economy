// Controlled T3 diagnostic fixtures; this is not the official CLI builder/lazy sweep.
import { buildInitialState } from '../src/cli/run';
import { step } from '../src/sim/step';
import type { ExtendedState } from '../src/sim/state';
import { checkInvariants, snapshotBalances } from '../src/sim/invariants';
import { getBuilding } from '../src/sim/balance';

interface Scenario {
  name: string;
  setup: (state: ExtendedState) => void;
  ticks: number;
}

function runScenario(scenario: Scenario): void {
  let state = buildInitialState(700);
  scenario.setup(state);
  state.invariantCheckpoint = snapshotBalances(state);
  state.invariantPeriod = scenario.ticks + 1;
  const initialPopulation = state.city.population;
  const initialLevel = state.city.level;
  const initialSatisfiedStreak = state.city.popSatisfiedTicks ?? 0;
  const initialShortageStreak = state.city.popShortageTicks ?? 0;
  const initialInventory = { ...state.player.inventory };

  for (let i = 0; i < scenario.ticks; i++) {
    const result = step(state, []);
    state = result.state;
  }

  const productionQty = state.ledger.items
    .filter((e) => e.from === 'world' && e.to === 'player')
    .reduce((sum, e) => sum + e.qty, 0);
  const consumptionQty = state.ledger.items
    .filter((e) => e.reason === 'consumption')
    .reduce((sum, e) => sum + e.qty, 0);
  const householdFaucetRevenue = state.ledger.gold
    .filter((e) => e.reason === 'consumer_payment')
    .reduce((sum, e) => sum + e.amount, 0);
  const wages = state.ledger.gold
    .filter((e) => e.reason === 'wage')
    .reduce((sum, e) => sum + e.amount, 0);
  const invariantViolations = checkInvariants({
    seed: state.seed,
    tick: state.tick,
    start: state.invariantCheckpoint,
    end: snapshotBalances(state),
    itemEntries: state.ledger.items,
    goldEntries: state.ledger.gold,
    cityLevel: state.city.level,
    populationChanges: state.city.populationChanges,
    shipCapacity: state.player.ship.capacity,
    buildings: state.player.buildings.map((b) => ({ id: b.id, workerCount: b.workerCount })),
    playerWorkerCount: state.player.workerCount,
  });
  console.log(JSON.stringify({
    scenario: scenario.name,
    initialPopulation,
    finalPopulation: state.city.population,
    initialCityLevel: initialLevel,
    finalCityLevel: state.city.level,
    initialSatisfiedStreak,
    initialShortageStreak,
    satisfiedStreak: state.city.popSatisfiedTicks,
    shortageStreak: state.city.popShortageTicks,
    transitions: state.city.populationChanges.map(({ tick, cause, prevPop, newPop }) =>
      ({ tick, cause, prevPop, newPop })),
    productionQty,
    consumptionQty,
    initialInventory,
    inventory: state.player.inventory,
    householdFaucetRevenue,
    wages,
    totalGold: state.player.gold,
    invariantViolations,
  }));
}

const scenarios: Scenario[] = [
  {
    name: 'A adequate bread supply at level 1',
    ticks: 5,
    setup: (s) => { s.player.inventory.banh_mi = 100; },
  },
  {
    name: 'B bread shortage at level 1',
    ticks: 5,
    setup: () => {},
  },
  {
    name: 'C adequate bread but missing fish at level 2',
    ticks: 5,
    setup: (s) => {
      s.city.population = 500;
      s.city.level = 2;
      s.player.inventory.banh_mi = 100;
    },
  },
  {
    name: 'D adequate bread and fish at level 2',
    ticks: 5,
    setup: (s) => {
      s.city.population = 500;
      s.city.level = 2;
      s.player.inventory.banh_mi = 100;
      s.player.inventory.ca = 100;
    },
  },
  {
    name: 'E upstream input interruption',
    ticks: getBuilding('lo_banh').cycle_ticks,
    setup: (s) => {
      s.city.population = 0;
      s.player.buildings = [{ id: 'lo_banh', tileX: 0, tileY: 0, progress: 0, workerCount: 0 }];
      s.player.workerCount = 2;
    },
  },
  {
    name: 'F production restored after interruption',
    ticks: getBuilding('lo_banh').cycle_ticks + 1,
    setup: (s) => {
      s.city.population = 0;
      s.player.buildings = [{ id: 'lo_banh', tileX: 0, tileY: 0, progress: 0, workerCount: 0 }];
      s.player.workerCount = 2;
      s.player.inventory.bot_mi = 1;
    },
  },
];

console.log('Controlled T3 scenarios (not official builder/lazy sweep):');
for (const scenario of scenarios) runScenario(scenario);
