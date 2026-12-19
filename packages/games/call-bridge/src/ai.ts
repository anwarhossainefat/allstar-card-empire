/**
 * Call Bridge computer player.
 *
 * It only looks at its own CallBridgeView (its hand plus public information),
 * so it can never cheat. The strategy is rule-based:
 *  - Calling: estimate likely tricks from high cards, spade length and short suits.
 *  - Playing: if it still needs tricks, win as cheaply as possible; once it has
 *    enough, dump cards and avoid extra tricks (which matters most in
 *    "exact or one more" scoring).
 */
import { RANKS, SUITS, parseCard, type Card, type CardId, type Suit } from '@ace/engine-core';
import { bigCallThreshold, maxCall } from './config';
import type { CallBridgeAction, CallBridgeView } from './game';
import { beats, currentWinner, rankValue, type PlayedCard } from './rules';

const byRank = (a: Card, b: Card) => rankValue(a) - rankValue(b);

function suitCards(hand: readonly Card[], suit: Suit): Card[] {
  return hand.filter((c) => c.suit === suit).sort(byRank);
}

/** Rough number of tricks a hand should win. */
export function estimateTricks(handIds: readonly CardId[], players: number): number {
  const hand = handIds.map(parseCard);
  // More players means side-suit honors get trumped more often.
  const sideFactor = players <= 3 ? 1.05 : players === 4 ? 1 : players === 5 ? 0.88 : 0.78;
  const spades = suitCards(hand, 'S');
  let estimate = 0;

  // Spades: high spades are near-certain; length gives extra trumping power.
  for (const card of spades) {
    if (card.rank === 'A') estimate += 1;
    else if (card.rank === 'K') estimate += spades.length >= 2 ? 0.9 : 0.4;
    else if (card.rank === 'Q') estimate += spades.length >= 3 ? 0.6 : 0.2;
    else if (card.rank === 'J') estimate += spades.length >= 4 ? 0.4 : 0.1;
  }
  estimate += Math.max(0, spades.length - 3) * 0.7;

  let spareSpades = Math.max(0, spades.length - 2);
  for (const suit of SUITS) {
    if (suit === 'S') continue;
    const cards = suitCards(hand, suit);
    const len = cards.length;
    for (const card of cards) {
      if (card.rank === 'A') estimate += (len <= 5 ? 0.95 : 0.7) * sideFactor;
      else if (card.rank === 'K' && len >= 2) estimate += (len <= 4 ? 0.75 : 0.45) * sideFactor;
      else if (card.rank === 'Q' && len >= 3) estimate += (len <= 3 ? 0.4 : 0.2) * sideFactor;
    }
    // Short suits let spare spades win tricks by trumping.
    if (spareSpades > 0 && len === 0) {
      const use = Math.min(2, spareSpades);
      estimate += use * 0.75;
      spareSpades -= use;
    } else if (spareSpades > 0 && len === 1) {
      estimate += 0.5;
      spareSpades -= 1;
    }
  }
  return estimate;
}

/**
 * Correction measured from thousands of simulated rounds: with more players each
 * high card is worth less (more chances someone trumps it), with fewer it's worth more.
 * expected tricks ≈ slope × raw estimate + offset
 */
const CALIBRATION: Readonly<Record<number, readonly [slope: number, offset: number]>> = {
  3: [1.26, 0.97],
  4: [1.03, 0.52],
  5: [0.84, 0.32],
  6: [0.75, 0.29],
  7: [0.7, 0.25],
  8: [0.66, 0.22],
};

/** Expected tricks for this hand, calibrated for the number of players. */
export function expectedTricks(handIds: readonly CardId[], players: number): number {
  const [slope, offset] = CALIBRATION[players] ?? [1, 0];
  return slope * estimateTricks(handIds, players) + offset;
}

/** How far below the expectation to call in Call Break scoring (missing costs a lot, extras little). */
export const CALLBREAK_MARGIN = 0.6;

export function callFromExpectation(
  expected: number,
  view: Pick<CallBridgeView, 'config' | 'callOptions'>,
  margin = CALLBREAK_MARGIN,
): number {
  const { config } = view;
  // "Exact or one more" succeeds on call or call+1, so aim slightly below the expectation.
  let call =
    config.scoring === 'exact-or-one-more'
      ? Math.round(expected - 0.4)
      : Math.round(expected - margin);
  const threshold = bigCallThreshold(config.players);
  // Only go for a big call with a clearly strong hand.
  if (config.bigCallBonus && call >= threshold && expected < threshold + 0.8) call = threshold - 1;
  const options = view.callOptions;
  const min = options[0] ?? config.minCall;
  const max = options[options.length - 1] ?? maxCall(config.players);
  return Math.min(max, Math.max(min, call));
}

export function chooseCall(view: CallBridgeView): number {
  return callFromExpectation(expectedTricks(view.hand, view.config.players), view);
}

/** Cards of `suit` that have not been played and are not in our hand. */
function outstanding(view: CallBridgeView, suit: Suit): Card[] {
  const seen = new Set<CardId>([...view.played, ...view.hand, ...view.trick.map((p) => p.card)]);
  return RANKS.filter((rank) => !seen.has(`${rank}${suit}`)).map((rank) => ({ rank, suit }));
}

/** No unseen card of the same suit can beat this one. */
function isBoss(card: Card, view: CallBridgeView): boolean {
  return outstanding(view, card.suit).every((c) => rankValue(c) < rankValue(card));
}

function lowest(cards: Card[]): Card {
  return cards.slice().sort(byRank)[0] as Card;
}

function highest(cards: Card[]): Card {
  return cards.slice().sort(byRank)[cards.length - 1] as Card;
}

/** Prefer non-spades; among those, the lowest card from the shortest suit (to create a void). */
function cheapestDiscard(cards: Card[], hand: Card[]): Card {
  const nonSpades = cards.filter((c) => c.suit !== 'S');
  const pool = nonSpades.length > 0 ? nonSpades : cards;
  return pool.slice().sort((a, b) => {
    const lenDiff = suitCards(hand, a.suit).length - suitCards(hand, b.suit).length;
    return lenDiff !== 0 ? lenDiff : rankValue(a) - rankValue(b);
  })[0] as Card;
}

function chooseLead(view: CallBridgeView, hand: Card[], wantTricks: boolean): Card {
  if (wantTricks) {
    // 1. A boss card in a side suit is a likely winner.
    const sideBosses = hand.filter((c) => c.suit !== 'S' && isBoss(c, view));
    if (sideBosses.length > 0) return highest(sideBosses);
    // 2. The top spade, if we hold it.
    const spades = suitCards(hand, 'S');
    const topSpade = spades[spades.length - 1];
    if (topSpade && isBoss(topSpade, view)) return topSpade;
    // 3. Otherwise lead low from the shortest side suit, hoping to trump it later.
    return cheapestDiscard(hand, hand);
  }
  // Avoiding tricks: lead our lowest side card (spades are harder to lose with).
  const nonSpades = hand.filter((c) => c.suit !== 'S');
  return lowest(nonSpades.length > 0 ? nonSpades : hand);
}

function chooseFollow(
  view: CallBridgeView,
  hand: Card[],
  legal: Card[],
  wantTricks: boolean,
): Card {
  const trick = view.trick;
  const ledSuit = parseCard((trick[0] as PlayedCard).card).suit;
  const winning = parseCard((currentWinner(trick) as PlayedCard).card);
  const playersLeft = view.config.players - trick.length - 1;
  const winners = legal.filter((c) => beats(c, winning, ledSuit));
  const losers = legal.filter((c) => !beats(c, winning, ledSuit));

  if (wantTricks) {
    if (winners.length === 0) return cheapestDiscard(legal, hand);
    if (playersLeft === 0) return lowest(winners);
    // Players still to come: use a card that should hold up.
    const safe = winners.filter(
      (c) => (c.suit === ledSuit && ledSuit !== 'S' && isBoss(c, view)) || c.suit === 'S',
    );
    if (safe.length > 0) {
      // Trumping: the lowest spade that's enough. Following: the lowest boss.
      return lowest(safe);
    }
    return losers.length > 0 ? cheapestDiscard(losers, hand) : lowest(winners);
  }

  // We have enough tricks: lose this one, getting rid of our highest safe card.
  if (losers.length > 0) {
    const nonSpadeLosers = losers.filter((c) => c.suit !== 'S');
    return highest(nonSpadeLosers.length > 0 ? nonSpadeLosers : losers);
  }
  // Forced to win: at least spend our highest card while it's free.
  return highest(legal);
}

export function choosePlay(view: CallBridgeView): CardId {
  const hand = view.hand.map(parseCard);
  const legal = view.legal.map(parseCard);
  if (legal.length === 0) throw new Error('AI asked to play with no legal cards');
  if (legal.length === 1) return view.legal[0] as CardId;

  const call = view.calls[view.seat] ?? 0;
  const won = view.tricksWon[view.seat] ?? 0;
  const wantTricks = won < call;
  const card =
    view.trick.length === 0
      ? chooseLead(view, hand, wantTricks)
      : chooseFollow(view, hand, legal, wantTricks);
  return `${card.rank}${card.suit}`;
}

/** The AI's move for whatever phase the game is in (or null if it has nothing to do). */
export function chooseAction(view: CallBridgeView): CallBridgeAction | null {
  if (view.phase === 'calling' && view.callOptions.length > 0) {
    return { type: 'call', value: chooseCall(view) };
  }
  if (view.phase === 'playing' && view.legal.length > 0) {
    return { type: 'play', card: choosePlay(view) };
  }
  return null;
}
