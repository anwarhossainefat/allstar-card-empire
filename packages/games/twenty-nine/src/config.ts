/**
 * Twenty-Nine (29) settings.
 *
 * Four players in two teams (seats 0 & 2, 1 & 3). 32 cards: J 9 A 10 K Q 8 7 in each
 * suit, ranked in that order. Jacks are worth 3, nines 2, aces and tens 1.
 *
 * The Bangladeshi preset is the default; International follows Pagat's main rules.
 */
import type { CardId, Suit } from '@ace/engine-core';

export type Direction = 'counterclockwise' | 'clockwise';
/** Duel: the Bangladeshi two-at-a-time bidding with ditto. Auction: open bidding until three passes. */
export type BiddingStyle = 'duel' | 'auction';
/** Optional: a player who can't follow suit may throw any card or ask. Must: they must ask. */
export type AskTrump = 'optional' | 'must';
export type MarriageRule = 'bangladeshi' | 'international' | 'off';
export type Doubling = 'off' | 'redouble' | 'fullSet';

export interface TwentyNineConfig {
  direction: Direction;
  minBid: number;
  /** The last trick is worth 1 point, so bids go up to 29. */
  lastTrickPoint: boolean;
  bidding: BiddingStyle;
  askTrump: AskTrump;
  marriage: MarriageRule;
  seventhCard: boolean;
  doubling: Doubling;
  /** The bidding team takes all eight tricks: 1 extra game point. */
  allTricksBonus: boolean;
  singleHand: boolean;
  /** The Bangladeshi cancel choices (no points, no trumps but the 7 and 8). */
  cancelChoices: boolean;
  /** Nobody sees how many points have been taken until the round ends. */
  hiddenPoints: boolean;
  /**
   * From the bidding team's score: at +5 the round is doubled automatically; at −4 an
   * opponents' double is redoubled automatically (no full set); at −5 there is no doubling.
   */
  endgameDoubles: boolean;
  /** The bidder may choose no trump (a Joker is the marker): the suit led wins. */
  joker: boolean;
  /**
   * The bidder may choose reverse (no trump, 7 high and J low; points unchanged). The
   * order turns over on the trick where it is shown, and stays for the rest of the round.
   */
  reverse: boolean;
}

export const PLAYERS = 4;
export const TARGET = 6;
export const CARDS_EACH = 8;

export const BANGLADESHI_CONFIG: TwentyNineConfig = {
  direction: 'counterclockwise',
  minBid: 16,
  lastTrickPoint: false,
  bidding: 'duel',
  askTrump: 'optional',
  marriage: 'bangladeshi',
  seventhCard: true,
  doubling: 'fullSet',
  allTricksBonus: true,
  singleHand: true,
  cancelChoices: true,
  hiddenPoints: true,
  endgameDoubles: true,
  joker: false,
  reverse: false,
};

export const INTERNATIONAL_CONFIG: TwentyNineConfig = {
  direction: 'clockwise',
  minBid: 15,
  lastTrickPoint: false,
  bidding: 'auction',
  askTrump: 'must',
  marriage: 'international',
  seventhCard: true,
  doubling: 'redouble',
  allTricksBonus: false,
  singleHand: true,
  cancelChoices: false,
  hiddenPoints: false,
  endgameDoubles: false,
  joker: false,
  reverse: false,
};

export const DEFAULT_TWENTY_NINE_CONFIG = BANGLADESHI_CONFIG;

export type TwentyNinePreset = 'bangladeshi' | 'international' | 'custom';

export const TWENTY_NINE_PRESETS: Readonly<
  Record<Exclude<TwentyNinePreset, 'custom'>, TwentyNineConfig>
> = {
  bangladeshi: BANGLADESHI_CONFIG,
  international: INTERNATIONAL_CONFIG,
};

export const TWENTY_NINE_PRESET_NAMES: Readonly<Record<TwentyNinePreset, string>> = {
  bangladeshi: 'Bangladeshi',
  international: 'International',
  custom: 'Custom',
};

/** Which preset these settings match exactly, or 'custom'. */
export function detectTwentyNinePreset(config: TwentyNineConfig): TwentyNinePreset {
  for (const id of ['bangladeshi', 'international'] as const) {
    const preset = TWENTY_NINE_PRESETS[id];
    const same = (Object.keys(preset) as (keyof TwentyNineConfig)[]).every(
      (key) => preset[key] === config[key],
    );
    if (same) return id;
  }
  return 'custom';
}

/** Card order within a suit, highest first. */
export const RANK_ORDER = ['J', '9', 'A', 'T', 'K', 'Q', '8', '7'] as const;
const POINTS: Readonly<Record<string, number>> = { J: 3, '9': 2, A: 1, T: 1 };

export const SUITS_29: readonly Suit[] = ['S', 'H', 'D', 'C'];

/** The 32 cards in play. */
export const DECK_29: readonly CardId[] = Object.freeze(
  SUITS_29.flatMap((suit) => RANK_ORDER.map((rank) => `${rank}${suit}` as CardId)),
);

export const suitOf = (card: CardId): Suit => card.charAt(1) as Suit;

/** 7 for a jack down to 0 for a seven (higher wins). */
export function power(card: CardId): number {
  return RANK_ORDER.length - 1 - RANK_ORDER.indexOf(card.charAt(0) as (typeof RANK_ORDER)[number]);
}

/** Power with the order turned over when `reversed` (reverse games: a seven is highest). */
export function rankPower(card: CardId, reversed: boolean): number {
  return reversed ? RANK_ORDER.length - 1 - power(card) : power(card);
}

export function cardPoints(card: CardId): number {
  return POINTS[card.charAt(0)] ?? 0;
}

export const hasPoints = (cards: readonly CardId[]): boolean =>
  cards.some((c) => cardPoints(c) > 0);

export function maxBid(config: TwentyNineConfig): number {
  return config.lastTrickPoint ? 29 : 28;
}

export const teamOf = (seat: number): 0 | 1 => (seat % 2) as 0 | 1;
export const partnerOf = (seat: number): number => (seat + 2) % PLAYERS;

/** The next player in playing order. Seat + 1 sits on your right at the table. */
export function nextSeat(seat: number, config: TwentyNineConfig): number {
  return config.direction === 'counterclockwise' ? (seat + 1) % PLAYERS : (seat + 3) % PLAYERS;
}

/**
 * The bidding team's target after a marriage.
 * Bangladeshi: bids of 16–20 drop to 16, higher bids drop by 4; never below 16.
 * International: down 4, never below the minimum bid.
 * Held by the opponents: up 4, never above the maximum.
 */
export function marriageTarget(
  bid: number,
  holderIsBidder: boolean,
  config: TwentyNineConfig,
): number {
  if (config.marriage === 'off') return bid;
  if (!holderIsBidder) return Math.min(maxBid(config), bid + 4);
  if (config.marriage === 'bangladeshi') return bid <= 20 ? Math.min(bid, 16) : bid - 4;
  return Math.max(config.minBid, bid - 4);
}

export function validateTwentyNineConfig(c: TwentyNineConfig): void {
  const ok =
    (c.direction === 'counterclockwise' || c.direction === 'clockwise') &&
    (c.minBid === 15 || c.minBid === 16) &&
    typeof c.lastTrickPoint === 'boolean' &&
    (c.bidding === 'duel' || c.bidding === 'auction') &&
    (c.askTrump === 'optional' || c.askTrump === 'must') &&
    ['bangladeshi', 'international', 'off'].includes(c.marriage) &&
    typeof c.seventhCard === 'boolean' &&
    ['off', 'redouble', 'fullSet'].includes(c.doubling) &&
    typeof c.allTricksBonus === 'boolean' &&
    typeof c.singleHand === 'boolean' &&
    typeof c.cancelChoices === 'boolean' &&
    typeof c.hiddenPoints === 'boolean' &&
    typeof c.endgameDoubles === 'boolean' &&
    typeof c.joker === 'boolean' &&
    typeof c.reverse === 'boolean';
  if (!ok) throw new Error('Invalid 29 settings');
}

/** Reads untrusted settings (from a browser), keeping only known, valid fields. */
export function parseTwentyNineConfig(value: unknown): TwentyNineConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const config = {
    direction: v.direction,
    minBid: v.minBid,
    lastTrickPoint: v.lastTrickPoint,
    bidding: v.bidding,
    askTrump: v.askTrump,
    marriage: v.marriage,
    seventhCard: v.seventhCard,
    doubling: v.doubling,
    allTricksBonus: v.allTricksBonus,
    singleHand: v.singleHand,
    cancelChoices: v.cancelChoices,
    hiddenPoints: v.hiddenPoints,
    endgameDoubles: v.endgameDoubles,
    // Added later: settings saved before then simply don't have them.
    joker: v.joker ?? false,
    reverse: v.reverse ?? false,
  } as TwentyNineConfig;
  try {
    validateTwentyNineConfig(config);
    return config;
  } catch {
    return null;
  }
}
