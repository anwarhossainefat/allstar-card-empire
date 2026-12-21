/**
 * Pure Judgement rule helpers: trick winners, legal plays, the dealer's restriction
 * and scoring.
 */
import { RANKS, type CardId, type Seat, type Suit } from '@ace/engine-core';
import type { JudgementScoring } from './config';

export interface PlayedCard {
  seat: Seat;
  card: CardId;
}

const RANK_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  RANKS.map((rank, i) => [rank, i]),
);

/** 0 for a 2 up to 12 for an ace. */
export function rankValue(card: CardId): number {
  return RANK_INDEX[card.charAt(0)] ?? -1;
}

export const suitOf = (card: CardId): Suit => card.charAt(1) as Suit;

/** The winning play so far: the highest trump, otherwise the highest card of the suit led. */
export function trickWinner(trick: readonly PlayedCard[], trump: Suit | null): PlayedCard | null {
  const first = trick[0];
  if (!first) return null;
  let best = first;
  for (const play of trick.slice(1)) {
    const suit = suitOf(play.card);
    if (suit === suitOf(best.card)) {
      if (rankValue(play.card) > rankValue(best.card)) best = play;
    } else if (trump !== null && suit === trump) {
      best = play; // The first trump played to a trick led in another suit.
    }
  }
  return best;
}

/** Follow the suit led if you can; otherwise play anything (trumps included). */
export function legalPlays(hand: readonly CardId[], trick: readonly PlayedCard[]): CardId[] {
  const first = trick[0];
  if (!first) return [...hand];
  const led = suitOf(first.card);
  const inSuit = hand.filter((c) => suitOf(c) === led);
  return inSuit.length > 0 ? inSuit : [...hand];
}

/**
 * The bid the dealer may not make: the one that would make all bids add up to the
 * number of cards. Null when there is no such bid (the others already bid too many).
 */
export function hookedBid(otherBids: readonly number[], cards: number): number | null {
  const value = cards - otherBids.reduce((a, b) => a + b, 0);
  return value >= 0 && value <= cards ? value : null;
}

/** Points for one round: only an exact bid scores. */
export function roundScore(bid: number, won: number, scoring: JudgementScoring): number {
  if (bid !== won) return 0;
  if (scoring === 'tenPlusBid') return 10 + bid;
  return bid === 0 ? 10 : bid * 10;
}

/** Everyone with the highest score (several if they tie). */
export function leaders(scores: readonly number[]): Seat[] {
  const best = Math.max(...scores);
  return scores.flatMap((s, seat) => (s === best ? [seat] : []));
}
