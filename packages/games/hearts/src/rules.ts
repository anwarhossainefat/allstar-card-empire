/**
 * Pure Hearts rule helpers: legal plays, trick winners and points.
 */
import { RANKS, type Card, type CardId, type Seat } from '@ace/engine-core';
import { QUEEN_OF_SPADES, QUEEN_POINTS } from './config';

export interface PlayedCard {
  seat: Seat;
  card: CardId;
}

const RANK_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  RANKS.map((rank, i) => [rank, i]),
);

/** 0 for a 2 up to 12 for an ace. Called a lot by the computer players, so kept cheap. */
export function rankValue(card: Card | CardId): number {
  const rank = typeof card === 'string' ? card.charAt(0) : card.rank;
  return RANK_INDEX[rank] ?? -1;
}

export const suitOf = (card: CardId): Card['suit'] => card.charAt(1) as Card['suit'];

/** 1 for a heart, 13 for the queen of spades, 0 otherwise. */
export function cardPoints(card: CardId): number {
  if (card === QUEEN_OF_SPADES) return QUEEN_POINTS;
  return suitOf(card) === 'H' ? 1 : 0;
}

export const isPointCard = (card: CardId): boolean => cardPoints(card) > 0;

export function trickPoints(cards: readonly CardId[]): number {
  return cards.reduce((sum, c) => sum + cardPoints(c), 0);
}

/** No trumps: the highest card of the suit led wins. */
export function currentWinner(trick: readonly PlayedCard[]): PlayedCard | null {
  const first = trick[0];
  if (!first) return null;
  const led = suitOf(first.card);
  let best = first;
  for (const play of trick.slice(1)) {
    if (suitOf(play.card) === led && rankValue(play.card) > rankValue(best.card)) best = play;
  }
  return best;
}

export interface PlayContext {
  /** No trick has been finished yet this round. */
  firstTrick: boolean;
  heartsBroken: boolean;
  /** The card that must lead the first trick (2♣, or 3♣ if the 2♣ is out). */
  firstLead: CardId;
}

/**
 * Cards `hand` may play.
 * - The first trick is led with the lowest club.
 * - Hearts can't be led until a heart has been played, unless you hold only hearts.
 * - Follow the suit led if you can.
 * - On the first trick nobody may play a heart or the queen of spades. A player holding
 *   only hearts (and maybe the queen) may play a heart, but the queen never goes on it.
 */
export function legalPlays(
  hand: readonly CardId[],
  trick: readonly PlayedCard[],
  ctx: PlayContext,
): CardId[] {
  const first = trick[0];
  if (!first) {
    if (ctx.firstTrick && hand.includes(ctx.firstLead)) return [ctx.firstLead];
    if (ctx.heartsBroken) return [...hand];
    const nonHearts = hand.filter((c) => suitOf(c) !== 'H');
    return nonHearts.length > 0 ? nonHearts : [...hand];
  }
  const led = suitOf(first.card);
  const inSuit = hand.filter((c) => suitOf(c) === led);
  if (inSuit.length > 0) return inSuit;
  if (ctx.firstTrick) {
    const safe = hand.filter((c) => !isPointCard(c));
    if (safe.length > 0) return safe;
    // Only hearts (and maybe the queen) left: a heart may go, but never the queen.
    const hearts = hand.filter((c) => suitOf(c) === 'H');
    if (hearts.length > 0) return hearts;
  }
  return [...hand];
}

/**
 * Points each player adds this round. Taking every point in play ("shooting the moon")
 * scores 0, and everyone else gets the round's full points instead.
 */
export function scoreRound(
  taken: readonly number[],
  maxPoints: number,
): { points: number[]; moon: Seat | null } {
  const moon = taken.findIndex((p) => p === maxPoints);
  if (moon >= 0) return { points: taken.map((_, s) => (s === moon ? 0 : maxPoints)), moon };
  return { points: taken.slice(), moon: null };
}

/**
 * The winner once someone reaches the target: the single lowest score.
 * Null if nobody has reached it yet, or if two players share the lowest score (play on).
 */
export function decideWinner(scores: readonly number[], target: number): Seat | null {
  if (!scores.some((s) => s >= target)) return null;
  const low = Math.min(...scores);
  const lowest = scores.flatMap((s, seat) => (s === low ? [seat] : []));
  return lowest.length === 1 ? (lowest[0] as Seat) : null;
}
