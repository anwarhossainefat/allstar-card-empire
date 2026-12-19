import { describe, expect, it } from 'vitest';
import { allUnique, parseCard } from '@ace/engine-core';
import { makeConfig, tricksPerRound, type CallBridgeConfig } from './config';
import { chooseAction } from './ai';
import {
  applyAction,
  getPlayerView,
  legalActions,
  setupCallBridge,
  winners,
  type CallBridgeState,
} from './game';
import { hasNoSpades } from './rules';

function start(config: CallBridgeConfig, seed = 'test-seed'): CallBridgeState {
  return setupCallBridge({ players: config.players, config, seed });
}

/** Plays the whole game with AI players for every seat, checking invariants as it goes. */
function playOut(state: CallBridgeState, maxSteps = 5000): CallBridgeState {
  for (let step = 0; step < maxSteps; step++) {
    if (state.phase === 'gameOver') return state;
    if (state.phase === 'roundOver') {
      state = applyAction(state, 0, { type: 'continue' });
      continue;
    }
    const seat = state.turn as number;
    const action = chooseAction(getPlayerView(state, seat));
    if (!action) throw new Error(`AI had no move in phase ${state.phase}`);
    state = applyAction(state, seat, action);
  }
  throw new Error('Game did not finish');
}

describe('setup', () => {
  it('deals every player the right number of unique cards', () => {
    for (let n = 3; n <= 8; n++) {
      const s = start(makeConfig('international', n));
      expect(s.hands).toHaveLength(n);
      for (const hand of s.hands) expect(hand).toHaveLength(tricksPerRound(n));
      expect(allUnique(s.hands.flat().map(parseCard))).toBe(true);
    }
  });

  it('the player after the dealer calls first', () => {
    const s = start(makeConfig('bangladesh'));
    expect(s.dealer).toBe(3);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('calling');
  });

  it('is reproducible from the seed', () => {
    const a = start(makeConfig('international'), 'same');
    const b = start(makeConfig('international'), 'same');
    expect(a.hands).toEqual(b.hands);
  });
});

describe('player views hide other hands', () => {
  it('shows only your own cards', () => {
    const s = start(makeConfig('international'));
    const view = getPlayerView(s, 1);
    expect(view.hand).toEqual(s.hands[1]);
    expect(view.handCounts).toEqual([13, 13, 13, 13]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(s.hands[0]));
  });

  it('announces side-offs only when the rule is on', () => {
    // Find a seed where someone other than seat 0 has a side off.
    let seed = 0;
    let s = start(makeConfig('bangladesh'), `so-${seed}`);
    while (!s.sideOff.slice(1).some(Boolean)) s = start(makeConfig('bangladesh'), `so-${++seed}`);
    const bdView = getPlayerView(s, 0);
    expect(bdView.sideOff).toEqual(s.sideOff);

    const intl = start(makeConfig('international'), `so-${seed}`);
    const intlView = getPlayerView(intl, 0);
    expect(intlView.sideOff.slice(1).every((x) => x === null)).toBe(true);
  });
});

describe('turn order and illegal moves', () => {
  it('rejects moves out of turn and illegal calls', () => {
    const s = start(makeConfig('bangladesh'));
    expect(() => applyAction(s, 1, { type: 'call', value: 3 })).toThrow();
    expect(() => applyAction(s, 0, { type: 'call', value: 1 })).toThrow(); // minimum is 2
    expect(() => applyAction(s, 0, { type: 'play', card: s.hands[0]![0]! })).toThrow();
  });

  it('only offers legal actions to the player whose turn it is', () => {
    const s = start(makeConfig('international'));
    expect(legalActions(s, 0).length).toBe(13); // calls 1..13
    expect(legalActions(s, 1)).toEqual([]);
  });

  it('rejects a card that breaks the follow-suit rule', () => {
    let s = start(makeConfig('bangladesh'), 'follow');
    for (let i = 0; i < 4; i++) s = applyAction(s, s.turn!, { type: 'call', value: 2 });
    const leader = s.turn!;
    const lead = s.hands[leader]![0]!;
    s = applyAction(s, leader, { type: 'play', card: lead });
    const nextSeat = s.turn!;
    const hand = s.hands[nextSeat]!;
    const ledSuit = lead.charAt(1);
    const canFollow = hand.some((c) => c.charAt(1) === ledSuit);
    const offSuit = hand.find((c) => c.charAt(1) !== ledSuit);
    if (canFollow && offSuit) {
      expect(() => applyAction(s, nextSeat, { type: 'play', card: offSuit })).toThrow();
    }
  });
});

describe('redeals', () => {
  it('redeals until everyone has a spade when the rule is on', () => {
    const config = { ...makeConfig('international', 6), redealNoSpades: true };
    for (let i = 0; i < 30; i++) {
      const s = start(config, `spades-${i}`);
      expect(s.hands.some(hasNoSpades)).toBe(false);
    }
  });

  it('redeals when the total of calls is too low', () => {
    const config = { ...makeConfig('international'), redealLowCalls: true };
    let s = start(config, 'low');
    const firstHands = s.hands;
    for (let i = 0; i < 4; i++) s = applyAction(s, s.turn!, { type: 'call', value: 1 });
    expect(s.phase).toBe('calling');
    expect(s.redeals).toContain('low-calls');
    expect(s.hands).not.toEqual(firstHands);
    expect(s.calls.every((c) => c === null)).toBe(true);
  });
});

describe('full games (AI plays every seat)', () => {
  const presets = ['international', 'bangladesh'] as const;

  for (const preset of presets) {
    for (let n = 3; n <= 8; n++) {
      it(`${preset}, ${n} players: 40 games finish with consistent scores`, () => {
        for (let g = 0; g < 40; g++) {
          const config = makeConfig(preset, n, 3);
          const end = playOut(start(config, `${preset}-${n}-${g}`));
          expect(end.phase).toBe('gameOver');
          expect(end.results).toHaveLength(3);
          for (const r of end.results) {
            expect(r.tricks.reduce((a, b) => a + b, 0)).toBe(tricksPerRound(n));
          }
          const summed = end.totals.map((_, s) =>
            end.results.reduce((acc, r) => acc + (r.points[s] ?? 0), 0),
          );
          expect(end.totals).toEqual(summed);
          expect(winners(end).length).toBeGreaterThanOrEqual(1);
        }
      });
    }
  }

  it('custom rules with all redeals on still finish', () => {
    const config: CallBridgeConfig = {
      ...makeConfig('international', 5, 4),
      redealNoSpades: true,
      redealNoFaceCards: true,
      redealLowCalls: true,
      sideOffAnnouncement: true,
    };
    for (let g = 0; g < 30; g++)
      expect(playOut(start(config, `custom-${g}`)).phase).toBe('gameOver');
  });

  it('open-ended games continue until someone ends them', () => {
    let s = start(makeConfig('bangladesh', 4, null), 'open');
    for (let round = 0; round < 7; round++) {
      while (s.phase !== 'roundOver') {
        const seat = s.turn!;
        s = applyAction(s, seat, chooseAction(getPlayerView(s, seat))!);
      }
      s = applyAction(s, 0, { type: 'continue' });
    }
    expect(s.round).toBe(8);
    while (s.phase !== 'roundOver') {
      const seat = s.turn!;
      s = applyAction(s, seat, chooseAction(getPlayerView(s, seat))!);
    }
    s = applyAction(s, 0, { type: 'end' });
    expect(s.phase).toBe('gameOver');
  });
});

describe('AI quality (guards against accidental regressions)', () => {
  function makeRate(preset: 'international' | 'bangladesh'): number {
    let made = 0;
    let total = 0;
    for (let g = 0; g < 60; g++) {
      const end = playOut(start(makeConfig(preset, 4, 3), `quality-${preset}-${g}`));
      for (const r of end.results) {
        r.points.forEach((p) => {
          total++;
          if (p > 0) made++;
        });
      }
    }
    return made / total;
  }

  it('makes most of its calls in International (4 players)', () => {
    expect(makeRate('international')).toBeGreaterThan(0.75);
  });

  it('makes a majority of its calls in Bangladesh classic (4 players)', () => {
    expect(makeRate('bangladesh')).toBeGreaterThan(0.6);
  });
});
