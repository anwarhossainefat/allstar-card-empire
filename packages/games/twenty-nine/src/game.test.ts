import { describe, expect, it } from 'vitest';
import type { CardId } from '@ace/engine-core';
import { BANGLADESHI_CONFIG, INTERNATIONAL_CONFIG } from './config';
import {
  applyAction,
  getPlayerView,
  setupTwentyNine,
  waitingSeats,
  type TwentyNineAction,
  type TwentyNineState,
} from './game';
import { withDeal } from './testing';

/*
 * A fixed deal. The dealer is seat 3, so seat 0 bids and leads first, then 1, 2, 3.
 * Seat 1 has no point cards at all; seat 3 has every club.
 */
const FIRST = ['JS 9S AS TS', 'KS QS 8S 7S', 'JD 9D AD TD', 'JC 9C AC TC'];
const SECOND = ['JH 9H 7D 8D', 'KH QH 8H 7H', 'AH TH KD QD', 'KC QC 8C 7C'];

const fresh = (config = BANGLADESHI_CONFIG) =>
  withDeal(setupTwentyNine({ config, seed: 'fixed' }), FIRST, SECOND);

function act(state: TwentyNineState, ...moves: [number, TwentyNineAction][]): TwentyNineState {
  for (const [seat, action] of moves) state = applyAction(state, seat, action);
  return state;
}
const bid = (value: number): TwentyNineAction => ({ type: 'bid', value });
const pass: TwentyNineAction = { type: 'pass' };
const ditto: TwentyNineAction = { type: 'ditto' };
const yes: TwentyNineAction = { type: 'decide', yes: true };
const no: TwentyNineAction = { type: 'decide', yes: false };
const play = (card: string): TwentyNineAction => ({ type: 'play', card: card as CardId });

/** Seat 0 wins the bid at 16 and chooses spades as trump. */
function toSecondDeal(state = fresh()): TwentyNineState {
  return act(
    state,
    [0, bid(16)],
    [1, pass],
    [3, pass],
    [2, pass],
    [0, { type: 'trump', suit: 'S' }],
    [1, no],
    [3, no],
  );
}

describe('dealing and the view', () => {
  it('deals four cards each, then the first bidder is the player after the dealer', () => {
    const state = setupTwentyNine({ seed: 'deal' });
    expect(state.hands.map((h) => h.length)).toEqual([4, 4, 4, 4]);
    expect(state.stock.map((h) => h.length)).toEqual([4, 4, 4, 4]);
    expect(state.dealer).toBe(3);
    expect(state.phase === 'bidding' || state.phase === 'deciding').toBe(true);
    const view = getPlayerView(state, 1);
    expect(view.hand).toEqual(state.hands[1]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(state.stock[1]));
  });
});

describe('Bangladeshi bidding', () => {
  it('two bid against each other; the earlier one may say ditto; partners take over', () => {
    let s = fresh();
    expect(waitingSeats(s)).toEqual([0]);
    s = act(s, [0, bid(16)], [1, bid(17)]);
    expect(getPlayerView(s, 0).bidOptions.ditto).toBe(true);
    s = act(s, [0, ditto]);
    expect(getPlayerView(s, 1).bidOptions.ditto).toBe(false);
    expect(getPlayerView(s, 1).bidOptions.bids[0]).toBe(18);
    // Seat 1 passes: their partner (seat 3) takes over against seat 0.
    s = act(s, [1, pass]);
    expect(waitingSeats(s)).toEqual([3]);
    s = act(s, [3, bid(18)], [0, pass]);
    // Seat 0 is out: their partner (seat 2) challenges seat 3.
    expect(waitingSeats(s)).toEqual([2]);
    s = act(s, [2, pass]);
    expect(s.phase).toBe('trump');
    expect(s.bidder).toBe(3);
    expect(s.bid).toBe(18);
  });

  it('the fourth player may bid over their own partner', () => {
    let s = act(fresh(), [0, bid(16)], [1, pass], [3, pass]);
    expect(waitingSeats(s)).toEqual([2]);
    s = act(s, [2, bid(17)], [0, ditto], [2, pass]);
    expect(s.bidder).toBe(0);
    expect(s.bid).toBe(17);
  });

  it('if the first three pass, the deal is cancelled and the next player deals', () => {
    let s = act(fresh(), [0, pass], [1, pass], [2, pass]);
    expect(s.phase).toBe('roundOver');
    expect(s.results[0]?.cancelled).toEqual({ kind: 'allPass' });
    s = act(s, [0, { type: 'continue' }]);
    expect(s.dealer).toBe(0);
    expect(s.round).toBe(2);
  });

  it('bids stop at 28', () => {
    const s = act(fresh(), [0, bid(27)], [1, bid(28)]);
    expect(getPlayerView(s, 0).bidOptions).toEqual({ bids: [], ditto: true, pass: true });
    const after = act(s, [0, ditto]);
    expect(getPlayerView(after, 1).bidOptions).toEqual({ bids: [], ditto: false, pass: true });
  });
});

describe('International bidding', () => {
  it('open auction until three passes; the dealer must bid if everyone passes', () => {
    let s = setupTwentyNine({ config: INTERNATIONAL_CONFIG, seed: 'auction' });
    // Clockwise: the dealer is seat 1, so seat 0 speaks first, then 3, 2, 1.
    expect(s.dealer).toBe(1);
    expect(waitingSeats(s)).toEqual([0]);
    s = act(s, [0, pass], [3, pass], [2, pass]);
    expect(getPlayerView(s, 1).bidOptions).toEqual({ bids: [15], ditto: false, pass: false });
    s = act(s, [1, bid(15)], [0, bid(16)], [3, pass], [2, pass], [1, pass]);
    expect(s.bidder).toBe(0);
    expect(s.bid).toBe(16);
  });
});

describe('trump and doubling', () => {
  it('the bidder chooses a suit (its 5 goes face down); only the bidder knows it', () => {
    const s = act(
      fresh(),
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
    );
    expect(s.hands[0]).toEqual(['JS', '9S', 'AS', 'TS']);
    expect(getPlayerView(s, 0).trump).toBe('S');
    expect(getPlayerView(s, 1).trump).toBeNull();
    expect(getPlayerView(s, 1).trumpCardDown).toBe(false);
    // The opponents may double.
    expect(s.window?.kind).toBe('double');
    expect(waitingSeats(s)).toEqual([1, 3]);
  });

  it('double, redouble and full set: one yes from the team is enough', () => {
    let s = act(
      fresh(),
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
    );
    s = act(s, [3, yes]);
    expect(s.level).toBe(1);
    expect(s.window?.kind).toBe('redouble');
    s = act(s, [2, yes]);
    expect(s.level).toBe(2);
    expect(s.window?.kind).toBe('fullSet');
    s = act(s, [1, no], [3, yes]);
    expect(s.level).toBe(3);
    expect(s.part).toBe(2);
  });

  it('at +5 the bidding team is doubled automatically, with nothing to ask', () => {
    const s = act(
      { ...fresh(), scores: [5, 0] },
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
    );
    expect(s.level).toBe(1);
    expect(s.autoDouble).toBe(true);
    expect(s.part).toBe(2);
  });

  it('at −4 a double is redoubled automatically, with no full set', () => {
    const s = act(
      { ...fresh(), scores: [-4, 0] },
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
      [1, yes],
    );
    expect(s.level).toBe(2);
    expect(s.autoDouble).toBe(true);
    expect(s.part).toBe(2);
    expect(s.window?.kind).not.toBe('fullSet');
  });

  it('at −4 without a double the round is worth 1, with no redouble question', () => {
    const s = act(
      { ...fresh(), scores: [-4, 0] },
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
      [1, no],
      [3, no],
    );
    expect(s.level).toBe(0);
    expect(s.part).toBe(2);
  });

  it('at −5 nobody is asked to double', () => {
    const s = act(
      { ...fresh(), scores: [-5, 0] },
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
    );
    expect(s.level).toBe(0);
    expect(s.part).toBe(2);
  });
});

describe('the seventh card', () => {
  it('is announced; the seventh card sets trump and goes back to the bidder when shown', () => {
    let s = act(fresh(), [0, bid(16)], [1, pass], [3, pass], [2, pass], [0, { type: 'seventh' }]);
    expect(getPlayerView(s, 1).seventh).toBe(true);
    expect(getPlayerView(s, 0).trump).toBeNull();
    s = act(s, [1, no], [3, no]);
    // Seat 0's seventh card is the 7 of diamonds (second four: JH 9H 7D 8D).
    expect(s.trump).toBe('D');
    expect(s.hands[0]).toHaveLength(7);
    expect(getPlayerView(s, 0).trumpCard).toBe('7D');
    expect(getPlayerView(s, 1).trumpCard).toBeNull();
    expect(getPlayerView(s, 1).trumpCardDown).toBe(true);
    // No point trump besides the seventh card (8D isn't worth points): the bidder may cancel.
    expect(s.window?.kind).toBe('cancel');
    expect(getPlayerView(s, 0).window?.myReasons).toEqual(['seventhNoPointTrump']);
  });
});

describe('after the second deal', () => {
  it('a player with no points in eight cards may cancel the deal', () => {
    const s = toSecondDeal();
    expect(s.hands.map((h) => h.length)).toEqual([8, 8, 8, 8]);
    expect(s.window?.kind).toBe('cancel');
    expect(waitingSeats(s)).toEqual([1]);
    expect(getPlayerView(s, 1).window?.myReasons).toEqual(['noPoints']);
    const cancelled = act(s, [1, yes]);
    expect(cancelled.results[0]?.cancelled).toEqual({ kind: 'noPoints', seats: [1] });
  });

  it('then players who could win all eight are asked about single hand', () => {
    const s = act(toSecondDeal(), [1, no]);
    expect(s.window?.kind).toBe('singleHand');
    // Seat 3 holds every club (a sure win, so not allowed); seat 1 has no jacks.
    expect(waitingSeats(s)).toEqual([0, 2]);
  });

  it('single hand: no trump, the declarer leads, the partner sits out', () => {
    let s = act(toSecondDeal(), [1, no], [0, no], [2, yes]);
    expect(s.singleHand).toBe(2);
    expect(s.trump).toBeNull();
    expect(s.turn).toBe(2);
    s = act(s, [2, play('JD')], [3, play('7C')]);
    // Seat 0 (the partner) is skipped.
    expect(s.turn).toBe(1);
    s = act(s, [1, play('7S')]);
    expect(s.tricks).toHaveLength(1);
    expect(s.turn).toBe(2);
  });

  it('a single hand that loses a trick ends at once: −3', () => {
    // Seat 1 now holds the 10 of hearts, which beats seat 2's 7.
    const deal = withDeal(setupTwentyNine({ seed: 'fixed' }), FIRST, [
      'JH 9H 7D 8D',
      'KH QH 8H TH',
      'AH 7H KD QD',
      'KC QC 8C 7C',
    ]);
    let s = act(
      deal,
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
      [1, no],
      [3, no],
    );
    expect(s.window?.kind).toBe('singleHand');
    s = act(s, [0, no], [2, yes]);
    s = act(s, [2, play('7H')], [3, play('7C')], [1, play('TH')]);
    expect(s.phase).toBe('roundOver');
    expect(s.results[0]?.singleHand).toEqual({ seat: 2, won: false });
    expect(s.scores).toEqual([-3, 0]);
  });
});

describe('play', () => {
  const playing = () => act(toSecondDeal(), [1, no], [0, no], [2, no]);

  it('a player who cannot follow may ask; trump is shown to everyone', () => {
    let s = playing();
    expect(s.turn).toBe(0);
    s = act(s, [0, play('JH')], [1, play('7H')], [2, play('TH')]);
    const view = getPlayerView(s, 3);
    expect(view.canAsk).toBe(true);
    expect(view.legal.length).toBe(8);
    s = act(s, [3, { type: 'ask' }]);
    expect(s.trumpShown).toBe(true);
    expect(getPlayerView(s, 2).trump).toBe('S');
    // Seat 3 has no spades, so any card will do.
    s = act(s, [3, play('7C')]);
    expect(s.lastTrick?.winner).toBe(0);
  });

  it('the opponents’ marriage raises the target by 4', () => {
    let s = playing();
    s = act(
      s,
      [0, play('JH')],
      [1, play('7H')],
      [2, play('TH')],
      [3, { type: 'ask' }],
      [3, play('7C')],
    );
    expect(getPlayerView(s, 1).canMarriage).toBe(true);
    s = act(s, [1, { type: 'marriage' }]);
    expect(getPlayerView(s, 2).target).toBe(20);
    expect(getPlayerView(s, 1).canMarriage).toBe(false);
  });

  it('points are hidden during the round', () => {
    const s = act(playing(), [0, play('JH')], [1, play('7H')], [2, play('TH')], [3, play('7C')]);
    expect(getPlayerView(s, 0).points).toBeNull();
    expect(getPlayerView(s, 0).tricksWon).toEqual([1, 0]);
  });

  it('if nobody ever asks for trump, the deal is cancelled', () => {
    // Everyone holds two cards of every suit, so nobody is ever unable to follow.
    const even = withDeal(
      setupTwentyNine({ seed: 'even' }),
      ['JS 9S JH 9H', 'AS TS AH TH', 'KS QS KH QH', '8S 7S 8H 7H'],
      ['JD 9D JC 9C', 'AD TD AC TC', 'KD QD KC QC', '8D 7D 8C 7C'],
    );
    let s = act(
      even,
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: 'trump', suit: 'S' }],
      [1, no],
      [3, no],
    );
    while (s.phase === 'deciding') s = act(s, [waitingSeats(s)[0] as number, no]);
    for (let guard = 0; guard < 40 && s.phase === 'playing'; guard++) {
      const seat = s.turn as number;
      s = act(s, [seat, play(getPlayerView(s, seat).legal[0] as string)]);
    }
    expect(s.results[0]?.cancelled).toEqual({ kind: 'trumpNeverShown' });
  });
});

describe('Joker (no trump) and reverse', () => {
  const EXTRAS = { ...BANGLADESHI_CONFIG, joker: true, reverse: true };
  /** Seat 0 wins at 16 and chooses `mode`; then nobody cancels or doubles. */
  const chosen = (mode: 'joker' | 'reverse') =>
    act(
      fresh(EXTRAS),
      [0, bid(16)],
      [1, pass],
      [3, pass],
      [2, pass],
      [0, { type: mode }],
      [1, no],
      [3, no],
      [1, no],
      [0, no],
      [2, no],
    );

  it('are off unless the host turns them on', () => {
    const s = act(fresh(), [0, bid(16)], [1, pass], [3, pass], [2, pass]);
    expect(() => act(s, [0, { type: 'joker' }])).toThrow();
    expect(() => act(s, [0, { type: 'reverse' }])).toThrow();
  });

  it('Joker: hidden like a trump; once asked, there is no trump and the suit led wins', () => {
    let s = chosen('joker');
    expect(getPlayerView(s, 0).mode).toBe('joker');
    expect(getPlayerView(s, 1).mode).toBeNull();
    s = act(s, [0, play('JH')], [1, play('7H')], [2, play('TH')], [3, { type: 'ask' }]);
    const view = getPlayerView(s, 3);
    expect(view.mode).toBe('joker');
    expect(view.trump).toBeNull();
    expect(view.legal.length).toBe(8); // No trump to play: any card.
    s = act(s, [3, play('7C')]);
    expect(s.lastTrick?.winner).toBe(0);
    expect(getPlayerView(s, 0).canMarriage).toBe(false);
  });

  it('reverse: from the trick where it is shown, a seven is highest; points stay the same', () => {
    let s = chosen('reverse');
    expect(getPlayerView(s, 2).reversed).toBe(false);
    s = act(s, [0, play('JH')], [1, play('7H')], [2, play('TH')], [3, { type: 'ask' }]);
    expect(getPlayerView(s, 2).reversed).toBe(true);
    s = act(s, [3, play('7C')]);
    // That trick is already reversed: the 7 of hearts beats the jack.
    expect(s.lastTrick?.winner).toBe(1);
    // And so is the next one: the 8 of spades beats the 10.
    s = act(s, [1, play('8S')], [2, play('QD')], [3, play('8C')], [0, play('TS')]);
    expect(s.lastTrick?.winner).toBe(1);
    expect(getPlayerView(s, 0).tricks.length).toBe(2);
  });

  it('Joker or reverse never shown: the deal is cancelled', () => {
    const even = withDeal(
      setupTwentyNine({ config: EXTRAS, seed: 'even' }),
      ['JS 9S JH 9H', 'AS TS AH TH', 'KS QS KH QH', '8S 7S 8H 7H'],
      ['JD 9D JC 9C', 'AD TD AC TC', 'KD QD KC QC', '8D 7D 8C 7C'],
    );
    let s = act(even, [0, bid(16)], [1, pass], [3, pass], [2, pass], [0, { type: 'reverse' }]);
    while (s.phase === 'deciding') s = act(s, [waitingSeats(s)[0] as number, no]);
    for (let guard = 0; guard < 40 && s.phase === 'playing'; guard++) {
      const seat = s.turn as number;
      s = act(s, [seat, play(getPlayerView(s, seat).legal[0] as string)]);
    }
    expect(s.results[0]?.cancelled).toEqual({ kind: 'trumpNeverShown' });
  });
});

describe('seventh card still hidden after seven tricks', () => {
  /** The seventh card is the jack of clubs; nobody asks for seven tricks. */
  function sevenTricks(): TwentyNineState {
    const even = withDeal(
      setupTwentyNine({ seed: 'even' }),
      ['JS 9S JH 9H', 'AS TS AH TH', 'KS QS KH QH', '8S 7S 8H 7H'],
      ['JD 9D JC 9C', 'AD TD AC TC', 'KD QD KC QC', '8D 7D 8C 7C'],
    );
    let s = act(even, [0, bid(16)], [1, pass], [3, pass], [2, pass], [0, { type: 'seventh' }]);
    while (s.phase === 'deciding') s = act(s, [waitingSeats(s)[0] as number, no]);
    for (let guard = 0; guard < 40 && s.phase === 'playing'; guard++) {
      const seat = s.turn as number;
      s = act(s, [seat, play(getPlayerView(s, seat).legal[0] as string)]);
    }
    return s;
  }

  it('the opponents are asked; if both cancel, the deal is off', () => {
    const s = sevenTricks();
    expect(s.tricks.length).toBe(7);
    expect(s.window?.kind).toBe('seventhHidden');
    expect(s.window?.seats).toEqual([1, 3]);
    const done = act(s, [1, yes], [3, yes]);
    expect(done.results[0]?.cancelled).toEqual({ kind: 'seventhHidden' });
  });

  it('if either plays on, the last trick is played and the bidder shows the trump', () => {
    let s = act(sevenTricks(), [1, no], [3, yes]);
    expect(s.phase).toBe('playing');
    for (let guard = 0; guard < 10 && s.phase === 'playing'; guard++) {
      const seat = s.turn as number;
      const view = getPlayerView(s, seat);
      s = act(s, [seat, view.mustAsk ? { type: 'ask' } : play(view.legal[0] as string)]);
    }
    expect(s.trumpShown).toBe(true);
    expect(s.results[0]?.cancelled).toBeNull();
    expect(s.results[0]?.trump).toBe('C');
  });
});

describe('computer player speed', () => {
  it('hard decisions are quick on average', async () => {
    const { createRng } = await import('@ace/engine-core');
    const { chooseAction } = await import('./ai');
    let total = 0;
    let count = 0;
    let worst = 0;
    for (const seed of ['warm-up', 'speed-1', 'speed-2']) {
      let s = setupTwentyNine({ seed });
      const rng = createRng(seed);
      for (
        let guard = 0;
        guard < 400 && s.phase !== 'roundOver' && s.phase !== 'gameOver';
        guard++
      ) {
        const seat = waitingSeats(s)[0] as number;
        const t = performance.now();
        const action = chooseAction(getPlayerView(s, seat), 'hard', () => rng.next());
        const ms = performance.now() - t;
        if (seed !== 'warm-up') {
          total += ms;
          count++;
          worst = Math.max(worst, ms);
        }
        s = applyAction(s, seat, action as TwentyNineAction);
      }
    }
    console.log(`hard: avg ${(total / count).toFixed(2)} ms, worst ${worst.toFixed(1)} ms`);
    // Only the average is checked, with lots of room: shared machines have slow moments.
    expect(total / count).toBeLessThan(20);
  });
});
