/**
 * Decks: building, shuffling, dealing and sorting.
 */
import { RANKS, SUITS, cardId, type Card, type Rank, type Suit } from './cards';
import type { Rng } from './rng';

export interface DeckOptions {
  /** Which ranks to include. Defaults to all 13. */
  ranks?: readonly Rank[];
  /** Which suits to include. Defaults to all 4. */
  suits?: readonly Suit[];
}

/** 29 is played with 32 cards: 7 up to Ace in each suit. */
export const RANKS_7_TO_A: readonly Rank[] = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

/** Builds a fresh, ordered deck. */
export function createDeck(options: DeckOptions = {}): Card[] {
  const ranks = options.ranks ?? RANKS;
  const suits = options.suits ?? SUITS;
  const deck: Card[] = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

/** The standard 52-card deck used by Call Bridge, Spades and Hearts. */
export function standardDeck(): Card[] {
  return createDeck();
}

/** The 32-card deck used by 29. */
export function deck32(): Card[] {
  return createDeck({ ranks: RANKS_7_TO_A });
}

/**
 * Fisher–Yates shuffle. Returns a NEW array; the input is not changed.
 * Every ordering is equally likely (given a good RNG).
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = result[i] as T;
    result[i] = result[j] as T;
    result[j] = tmp;
  }
  return result;
}

/**
 * Deals cards one at a time, round-robin, like a real dealer.
 * - `players`: how many hands.
 * - `cardsEach`: how many cards per hand. Defaults to splitting the whole deck evenly.
 * Returns the hands plus whatever is left over (the "stock").
 */
export function deal(
  deck: readonly Card[],
  players: number,
  cardsEach?: number,
): { hands: Card[][]; rest: Card[] } {
  if (!Number.isInteger(players) || players < 1) {
    throw new Error(`deal() needs at least 1 player, got ${players}`);
  }
  const perHand = cardsEach ?? Math.floor(deck.length / players);
  const needed = perHand * players;
  if (needed > deck.length) {
    throw new Error(`Not enough cards: need ${needed}, deck has ${deck.length}`);
  }
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let i = 0; i < needed; i++) {
    (hands[i % players] as Card[]).push(deck[i] as Card);
  }
  return { hands, rest: deck.slice(needed) };
}

export interface SortOptions {
  /** Order the suits appear in. Default alternates colors: ♠ ♥ ♣ ♦. */
  suitOrder?: readonly Suit[];
  /** Ranks from LOWEST to HIGHEST. Default 2..A. Games like 29 pass their own order. */
  rankOrder?: readonly Rank[];
  /** Put high cards first within each suit (default true, like most players hold them). */
  highFirst?: boolean;
}

export const DEFAULT_SUIT_ORDER: readonly Suit[] = ['S', 'H', 'C', 'D'];

/** Sorts a hand for display. Returns a NEW array. */
export function sortHand(cards: readonly Card[], options: SortOptions = {}): Card[] {
  const suitOrder = options.suitOrder ?? DEFAULT_SUIT_ORDER;
  const rankOrder = options.rankOrder ?? RANKS;
  const highFirst = options.highFirst ?? true;
  return cards.slice().sort((a, b) => {
    const bySuit = suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
    if (bySuit !== 0) return bySuit;
    const byRank = rankOrder.indexOf(a.rank) - rankOrder.indexOf(b.rank);
    return highFirst ? -byRank : byRank;
  });
}

/** True if every card in the list is different. Handy for sanity checks. */
export function allUnique(cards: readonly Card[]): boolean {
  return new Set(cards.map(cardId)).size === cards.length;
}
