import {
  createRng,
  deal,
  deck32,
  randomSeed,
  shuffle,
  sortHand,
  standardDeck,
  type Card,
  type Rank,
} from '@ace/engine-core';

export type DemoMode = 'bridge' | 'twentynine';

/** In 29, card strength from lowest to highest: 7 8 Q K 10 A 9 J. */
const RANK_ORDER_29: readonly Rank[] = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'];

/** Shuffles a fresh deck, deals four hands and returns the first one, sorted. */
export function dealDemo(mode: DemoMode): { cards: Card[]; seed: string; sortedFor: string } {
  const seed = randomSeed();
  const rng = createRng(seed);
  if (mode === 'twentynine') {
    const { hands } = deal(shuffle(deck32(), rng), 4);
    return { cards: sortHand(hands[0] ?? [], { rankOrder: RANK_ORDER_29 }), seed, sortedFor: '29' };
  }
  const { hands } = deal(shuffle(standardDeck(), rng), 4);
  return { cards: sortHand(hands[0] ?? []), seed, sortedFor: 'Bridge' };
}
