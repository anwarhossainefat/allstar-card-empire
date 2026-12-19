/**
 * Pure rule helpers: which cards may be played, who wins a trick, how a round scores.
 * No state, no randomness, so they're easy to test and reuse in the AI.
 */
import { RANKS, parseCard, type Card, type CardId, type Seat } from '@ace/engine-core';
import { BIG_CALL_POINTS, bigCallThreshold, type CallBridgeConfig } from './config';

export interface PlayedCard {
  seat: Seat;
  card: CardId;
}

export function rankValue(card: Card): number {
  return RANKS.indexOf(card.rank);
}

/** Does `a` beat `b`, given the suit that was led? Spades are always trump. */
export function beats(a: Card, b: Card, ledSuit: Card['suit']): boolean {
  if (a.suit === b.suit) return rankValue(a) > rankValue(b);
  if (a.suit === 'S') return true;
  if (b.suit === 'S') return false;
  // Neither is a spade and suits differ: only a card of the led suit can be winning.
  return a.suit === ledSuit && b.suit !== ledSuit;
}

/** The play currently winning the trick (or null for an empty trick). */
export function currentWinner(trick: readonly PlayedCard[]): PlayedCard | null {
  const first = trick[0];
  if (!first) return null;
  const ledSuit = parseCard(first.card).suit;
  let best = first;
  for (const play of trick.slice(1)) {
    if (beats(parseCard(play.card), parseCard(best.card), ledSuit)) best = play;
  }
  return best;
}

/**
 * Cards `hand` may legally play into `trick`.
 *
 * Always: follow the led suit if you can.
 * mustBeat:  when following suit, you must beat the current winner if you can
 *            (impossible if someone already trumped a non-spade lead).
 * mustTrump: when out of the led suit, you must play a spade that beats the trick
 *            if you have one; otherwise any card.
 */
export function legalPlays(
  hand: readonly CardId[],
  trick: readonly PlayedCard[],
  config: Pick<CallBridgeConfig, 'mustBeat' | 'mustTrump'>,
): CardId[] {
  const first = trick[0];
  if (!first) return [...hand];

  const ledSuit = parseCard(first.card).suit;
  const winner = parseCard((currentWinner(trick) as PlayedCard).card);
  const cards = hand.map((id) => ({ id, card: parseCard(id) }));

  const inSuit = cards.filter((c) => c.card.suit === ledSuit);
  if (inSuit.length > 0) {
    if (config.mustBeat && winner.suit === ledSuit) {
      const beaters = inSuit.filter((c) => rankValue(c.card) > rankValue(winner));
      if (beaters.length > 0) return beaters.map((c) => c.id);
    }
    return inSuit.map((c) => c.id);
  }

  if (config.mustTrump) {
    const winningSpades = cards.filter(
      (c) => c.card.suit === 'S' && (winner.suit !== 'S' || rankValue(c.card) > rankValue(winner)),
    );
    if (winningSpades.length > 0) return winningSpades.map((c) => c.id);
  }

  return [...hand];
}

/** True if the player is missing at least one suit. */
export function hasSideOff(hand: readonly CardId[]): boolean {
  const suits = new Set(hand.map((id) => id.charAt(1)));
  return suits.size < 4;
}

export function hasNoSpades(hand: readonly CardId[]): boolean {
  return !hand.some((id) => id.endsWith('S'));
}

export function hasNoFaceCards(hand: readonly CardId[]): boolean {
  return !hand.some((id) => 'AKQJ'.includes(id.charAt(0)));
}

export function isBigCall(call: number, config: CallBridgeConfig): boolean {
  return config.bigCallBonus && call >= bigCallThreshold(config.players);
}

export function madeCall(call: number, tricks: number, config: CallBridgeConfig): boolean {
  return config.scoring === 'callbreak' ? tricks >= call : tricks === call || tricks === call + 1;
}

/**
 * Points for one player's round, in TENTHS (so 4.2 is stored as 42).
 * Whole numbers avoid floating-point surprises like 0.1 + 0.2 = 0.30000000000000004.
 */
export function roundPoints(call: number, tricks: number, config: CallBridgeConfig): number {
  if (!madeCall(call, tricks, config)) return -call * 10;
  if (isBigCall(call, config)) return BIG_CALL_POINTS * 10;
  const extra = config.scoring === 'callbreak' ? tricks - call : 0;
  return call * 10 + extra;
}

/** 42 -> "4.2", -50 -> "-5", 130 -> "13". */
export function formatPoints(tenths: number): string {
  const value = tenths / 10;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
