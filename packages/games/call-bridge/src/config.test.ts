import { describe, expect, it } from 'vitest';
import { allUnique, cardId } from '@ace/engine-core';
import {
  bigCallThreshold,
  deckFor,
  detectPreset,
  makeConfig,
  minTotalCalls,
  removedCards,
  tricksPerRound,
} from './config';

describe('deck by number of players', () => {
  const table: [players: number, each: number, removed: string[], big: number][] = [
    [3, 17, ['2C'], 11],
    [4, 13, [], 8],
    [5, 10, ['2C', '2D'], 6],
    [6, 8, ['2C', '2D', '2H', '2S'], 5],
    [7, 7, ['2C', '2D', '2H'], 5],
    [8, 6, ['2C', '2D', '2H', '2S'], 4],
  ];

  it.each(table)(
    '%i players: %i cards each, removes %j, big call at %i+',
    (n, each, removed, big) => {
      const deck = deckFor(n);
      expect(deck.length).toBe(n * each);
      expect(allUnique(deck)).toBe(true);
      expect(removedCards(n)).toEqual(removed);
      for (const id of removed) expect(deck.map(cardId)).not.toContain(id);
      expect(tricksPerRound(n)).toBe(each);
      expect(bigCallThreshold(n)).toBe(big);
    },
  );

  it('never removes a spade other than the 2', () => {
    for (let n = 3; n <= 8; n++) {
      const spades = deckFor(n).filter((c) => c.suit === 'S');
      expect(spades.length).toBeGreaterThanOrEqual(12);
    }
  });

  it('rejects unsupported player counts', () => {
    expect(() => deckFor(2)).toThrow();
    expect(() => deckFor(9)).toThrow();
  });

  it('scales the low-calls redeal limit (10 with 4 players)', () => {
    expect(minTotalCalls(4)).toBe(10);
    expect(minTotalCalls(6)).toBe(7);
  });
});

describe('presets', () => {
  it('recognises presets and custom changes', () => {
    expect(detectPreset(makeConfig('international'))).toBe('international');
    expect(detectPreset(makeConfig('bangladesh', 6, null))).toBe('bangladesh');
    expect(detectPreset({ ...makeConfig('bangladesh'), mustBeat: true })).toBe('custom');
  });

  it('Bangladesh classic: exact-or-one-more, min call 2, free play, side-off on, no redeals', () => {
    const c = makeConfig('bangladesh');
    expect(c.scoring).toBe('exact-or-one-more');
    expect(c.minCall).toBe(2);
    expect(c.mustBeat).toBe(false);
    expect(c.mustTrump).toBe(false);
    expect(c.sideOffAnnouncement).toBe(true);
    expect(c.redealNoSpades || c.redealNoFaceCards || c.redealLowCalls).toBe(false);
  });
});
