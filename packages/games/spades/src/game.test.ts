import { describe, expect, it } from 'vitest';
import { parseCard } from '@ace/engine-core';
import { applyAction, getPlayerView, legalActions, setupSpades } from './game';
import { chooseAction } from './ai';

describe('a round of Spades', () => {
  it('deals 13 each; the player after the dealer bids and leads first', () => {
    const s = setupSpades({ seed: 'x', firstDealer: 1 });
    expect(s.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(s.hands.flat()).size).toBe(52);
    expect(s.turn).toBe(2);
    expect(s.phase).toBe('bidding');
  });

  it('bids 0 (Nil) to 13 in turn, then the first bidder leads', () => {
    let s = setupSpades({ seed: 'y' });
    expect(legalActions(s, 0).map((a) => (a.type === 'bid' ? a.value : -1))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(() => applyAction(s, 1, { type: 'bid', value: 3 })).toThrow();
    for (const [seat, value] of [
      [0, 3],
      [1, 0],
      [2, 4],
      [3, 2],
    ] as const) {
      s = applyAction(s, seat, { type: 'bid', value });
    }
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(0);
    expect(s.bids).toEqual([3, 0, 4, 2]);
  });

  it('without Nil, the lowest bid is 1', () => {
    const s = setupSpades({
      seed: 'y',
      config: { ...setupSpades({ seed: 'y' }).config, nil: false },
    });
    expect(getPlayerView(s, 0).bidOptions[0]).toBe(1);
  });

  it('hides other hands; plays out 13 tricks and scores both teams', () => {
    let s = setupSpades({ seed: 'z' });
    const view = getPlayerView(s, 1);
    expect(view.hand).toEqual(s.hands[1]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(s.hands[0]));
    let broken = false;
    while (s.phase === 'bidding' || s.phase === 'playing') {
      const seat = s.turn as number;
      const before = s;
      s = applyAction(s, seat, chooseAction(getPlayerView(s, seat))!);
      // Spades break the moment one is played.
      const last = s.played[s.played.length - 1];
      if (last && before.played.length < s.played.length && parseCard(last).suit === 'S')
        broken = true;
      expect(s.spadesBroken).toBe(broken);
    }
    expect(s.phase).toBe('roundOver');
    const result = s.results[0]!;
    expect(result.tricks.reduce((a, b) => a + b, 0)).toBe(13);
    expect(s.scores).toEqual([result.teams[0].score, result.teams[1].score]);
    s = applyAction(s, 0, { type: 'continue' });
    expect(s.round).toBe(2);
    expect(s.dealer).toBe(0);
    expect(s.turn).toBe(1);
  });

  it('refuses illegal plays', () => {
    let s = setupSpades({ seed: 'w' });
    for (const seat of [0, 1, 2, 3]) s = applyAction(s, seat, { type: 'bid', value: 3 });
    const hand = s.hands[0]!;
    const notInHand = s.hands[1]![0]!;
    expect(() => applyAction(s, 0, { type: 'play', card: notInHand })).toThrow();
    const spade = hand.find((c) => c.endsWith('S'));
    const other = hand.find((c) => !c.endsWith('S'));
    if (spade && other) expect(() => applyAction(s, 0, { type: 'play', card: spade })).toThrow();
  });
});

describe('computer player speed', () => {
  it('hard decisions stay quick on average', () => {
    // A game round to warm up, then a measured one. Only the average is checked, and with a
    // lot of room (it is about a millisecond): shared machines such as GitHub's have slow moments.
    let total = 0;
    let count = 0;
    for (const seed of ['warm-up', 'speed']) {
      let s = setupSpades({ seed });
      while (s.phase === 'bidding' || s.phase === 'playing') {
        const seat = s.turn as number;
        const t = performance.now();
        const action = chooseAction(getPlayerView(s, seat), 'hard');
        if (seed === 'speed') {
          total += performance.now() - t;
          count++;
        }
        s = applyAction(s, seat, action!);
      }
    }
    expect(total / count).toBeLessThan(20);
  });
});
