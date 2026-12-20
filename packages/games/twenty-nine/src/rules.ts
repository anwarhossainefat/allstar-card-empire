/**
 * Pure 29 rule helpers: who wins a trick, legal plays, points, the single-hand check.
 */
import type { CardId, Suit } from '@ace/engine-core';
import { DECK_29, SUITS_29, cardPoints, power, rankPower, suitOf } from './config';

export interface Play {
  seat: number;
  card: CardId;
  /**
   * The card counts as a trump: it is of the trump suit and trump had been shown
   * when it was played. A trump-suit card thrown before trump was shown never counts,
   * even if trump is shown later in the same trick.
   */
  trump: boolean;
}

/**
 * The winning play so far: the highest counting trump, otherwise the highest card of the
 * suit led. `reversed`: a reverse game once shown, where a seven is highest and a jack lowest.
 */
export function trickWinner(trick: readonly Play[], reversed = false): Play | null {
  const first = trick[0];
  if (!first) return null;
  const trumps = trick.filter((p) => p.trump);
  const pool =
    trumps.length > 0 ? trumps : trick.filter((p) => suitOf(p.card) === suitOf(first.card));
  return pool.reduce((best, p) =>
    rankPower(p.card, reversed) > rankPower(best.card, reversed) ? p : best,
  );
}

export const trickPoints = (trick: readonly { card: CardId }[]): number =>
  trick.reduce((sum, p) => sum + cardPoints(p.card), 0);

export interface FollowContext {
  /** The trump suit, if it has been shown (null while hidden, and in single hand). */
  trumpShown: Suit | null;
  /** This player asked for (or showed) the trump on this trick: they must play a trump if they can. */
  mustTrump: boolean;
}

/** Cards that may be played from `hand` (not counting a trump card set aside and still hidden). */
export function legalPlays(
  hand: readonly CardId[],
  trick: readonly Play[],
  ctx: FollowContext,
): CardId[] {
  const first = trick[0];
  if (!first) return [...hand];
  const led = suitOf(first.card);
  const inSuit = hand.filter((c) => suitOf(c) === led);
  if (inSuit.length > 0) return inSuit;
  if (ctx.mustTrump && ctx.trumpShown) {
    const trumps = hand.filter((c) => suitOf(c) === ctx.trumpShown);
    if (trumps.length > 0) return trumps;
  }
  return [...hand];
}

/** Whether the hand holds a card of the suit led (it must follow suit if so). */
export function canFollow(hand: readonly CardId[], trick: readonly Play[]): boolean {
  const first = trick[0];
  return !first || hand.some((c) => suitOf(c) === suitOf(first.card));
}

/**
 * True if the hand is certain to win all eight tricks with no trumps, leading from the
 * top. In each suit, every card it must lead while an opponent could still hold that
 * suit has to beat the best card it is missing (assuming the worst: one opponent holds
 * all the missing cards). A single hand may only be played with a hand that is NOT sure.
 */
export function isSureWin(hand: readonly CardId[]): boolean {
  for (const suit of SUITS_29) {
    const mine = hand
      .filter((c) => suitOf(c) === suit)
      .map(power)
      .sort((a, b) => b - a);
    if (mine.length === 0) continue;
    const missing = DECK_29.filter((c) => suitOf(c) === suit && !hand.includes(c)).map(power);
    if (missing.length === 0) continue;
    const best = Math.max(...missing);
    const leads = Math.min(mine.length, missing.length);
    for (let k = 0; k < leads; k++) if ((mine[k] as number) < best) return false;
  }
  return true;
}
