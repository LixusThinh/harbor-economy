import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AdapterError,
  adaptReplayDocument,
  NA_LABEL,
  parseAndAdaptReplay,
  resolveTrustBand,
  SUPPORTED_FORMAT_VERSION,
} from '../src/adapter';
import { renderOverviewHtml } from '../src/ui/panels';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtureRaw = readFileSync(resolve(__dirname, 'fixtures/sample-frames.json'), 'utf8');

describe('versioned state adapter', () => {
  it('adapts a valid v1 frames fixture with price trends, tiers, and trust bands', () => {
    const doc = parseAndAdaptReplay(fixtureRaw);
    expect(doc.formatVersion).toBe(SUPPORTED_FORMAT_VERSION);
    expect(doc.frames).toHaveLength(4);
    expect(doc.meta.seed).toBe(7);
    expect(doc.meta.goldScale).toBe(1000);
    expect(doc.allEvents).toHaveLength(4);

    // Frame 0: no previous frame -> trend is na
    const f0Bread = doc.frames[0].prices.find((p) => p.itemId === 'banh_mi')!;
    expect(f0Bread.displayMg).toBe(20000);
    expect(f0Bread.trend).toBe('na');
    expect(f0Bread.tier).toBe('good');

    // Frame 1: bread rose from 20000 -> 28500 (up, good), fish fell 10000 -> 7500 (down, low)
    const f1Bread = doc.frames[1].prices.find((p) => p.itemId === 'banh_mi')!;
    const f1Fish = doc.frames[1].prices.find((p) => p.itemId === 'ca')!;
    const f1Flour = doc.frames[1].prices.find((p) => p.itemId === 'bot_mi')!;
    expect(f1Bread.trend).toBe('up');
    expect(f1Bread.tier).toBe('good');
    expect(f1Fish.trend).toBe('down');
    expect(f1Fish.tier).toBe('low');
    expect(f1Flour.trend).toBe('flat');

    // NPC trust bands resolved from meta.trustBands
    const f0Oris = doc.frames[0].npcs.find((n) => n.id === 'oris')!;
    const f0Vela = doc.frames[0].npcs.find((n) => n.id === 'vela')!;
    const f1Oris = doc.frames[1].npcs.find((n) => n.id === 'oris')!;
    const f2Oris = doc.frames[2].npcs.find((n) => n.id === 'oris')!;

    expect(f0Oris.trustBandLabel).toBe('Binh thuong');
    expect(f0Vela.trustBandLabel).toBe('Can than');
    expect(f0Vela.nearThresholdWarning).toBe(true); // -28 is within 5 of -30
    expect(f1Oris.trustBandLabel).toBe('Than thiet');
    expect(f2Oris.trustBandLabel).toBe('Lien minh');
  });

  it('resolves trust band labels dynamically from meta without hardcoding', () => {
    const customBands = [
      { min: -50, max: 0, label: 'Custom Hostile', priceModifier: 0.2 },
      { min: 0, max: 50, label: 'Custom Neutral', priceModifier: 0 },
      { min: 50, max: 100, label: 'Custom Partner', priceModifier: -0.2 },
    ];
    expect(resolveTrustBand(-10, customBands).label).toBe('Custom Hostile');
    expect(resolveTrustBand(25, customBands).label).toBe('Custom Neutral');
    expect(resolveTrustBand(75, customBands).label).toBe('Custom Partner');
    expect(resolveTrustBand(null, customBands).label).toBe(NA_LABEL);
    expect(resolveTrustBand(10, []).label).toBe(NA_LABEL);
  });

  it('tolerates deleted Oris inventory field and displays n/a without crashing (Acceptance 6)', () => {
    const clone = JSON.parse(fixtureRaw);
    for (const frame of clone.frames) {
      delete frame.view.oris.inventory;
    }
    const doc = adaptReplayDocument(clone);
    expect(doc.frames[0].oris.inventory).toBeNull();
    expect(doc.frames[0].oris.treasuryGoldMg).toBe(100000000);

    const html = renderOverviewHtml(doc.frames[0], doc.meta);
    expect(html).toContain(`data-oris-inventory="${NA_LABEL}"`);
    expect(html).toContain(NA_LABEL);
  });

  it('tolerates completely missing view fields (oris, ship, prices, npcs, city, inventory)', () => {
    const minimal = {
      formatVersion: 1,
      meta: {},
      frames: [{ tick: 0, view: {} }],
    };
    const doc = adaptReplayDocument(minimal);
    const f = doc.frames[0];
    expect(f.playerGoldMg).toBeNull();
    expect(f.cityPopulation).toBeNull();
    expect(f.cityLevel).toBeNull();
    expect(f.inventory).toBeNull();
    expect(f.ship).toBeNull();
    expect(f.oris.inventory).toBeNull();
    expect(f.oris.treasuryGoldMg).toBeNull();
    expect(f.buildings).toEqual([]);
    expect(f.npcs).toEqual([]);
    expect(f.hash).toBe(NA_LABEL);

    const html = renderOverviewHtml(f, doc.meta);
    expect(html).toContain(NA_LABEL);
  });

  it('rejects missing or unsupported formatVersion and corrupt files with clear AdapterError', () => {
    expect(() => parseAndAdaptReplay('{not json')).toThrowError(AdapterError);

    try {
      adaptReplayDocument({ frames: [{ tick: 0, view: {} }] });
      expect.unreachable('should throw MISSING_VERSION');
    } catch (err) {
      expect(err).toBeInstanceOf(AdapterError);
      expect((err as AdapterError).code).toBe('MISSING_VERSION');
    }

    try {
      adaptReplayDocument({ formatVersion: 99, frames: [{ tick: 0, view: {} }] });
      expect.unreachable('should throw UNSUPPORTED_VERSION');
    } catch (err) {
      expect(err).toBeInstanceOf(AdapterError);
      expect((err as AdapterError).code).toBe('UNSUPPORTED_VERSION');
      expect((err as AdapterError).message).toContain('99');
    }

    try {
      adaptReplayDocument({ formatVersion: 1, frames: [] });
      expect.unreachable('should throw MISSING_FRAMES');
    } catch (err) {
      expect(err).toBeInstanceOf(AdapterError);
      expect((err as AdapterError).code).toBe('MISSING_FRAMES');
    }
  });
});
