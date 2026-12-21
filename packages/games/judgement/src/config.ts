/**
 * Judgement (also called Oh Hell) settings.
 *
 * Everyone plays for themselves. Each round everyone gets the same number of cards
 * (one fewer each round), bids exactly how many tricks they will take, and scores only
 * if they take exactly that many. The host picks the table size, how many cards the
 * first round has, whether the rounds come back up, how trump is chosen, the dealer's
 * restriction and the scoring.
 */
import { cardId, standardDeck, type CardId, type Suit } from '@ace/engine-core';

/** Trump goes ♠ ♦ ♣ ♥ round by round, or the card after the deal is turned up. */
export type TrumpRule = 'rotate' | 'turnUp';
/** Down to one card, or down to one and back up again. */
export type HandSequence = 'down' | 'downUp';
/** Exact bid: 10 + the bid, or 10 × the bid (a bid of 0 scores 10). A miss scores 0. */
export type JudgementScoring = 'tenPlusBid' | 'tenTimesBid';

export interface JudgementConfig {
  /** Players at the table. */
  players: number;
  /** Cards each in the first round. */
  startCards: number;
  sequence: HandSequence;
  trump: TrumpRule;
  /**
   * The dealer's restriction ("hook"): the dealer, bidding last, may not make the bids
   * add up to the number of cards, so at least one player must miss.
   */
  hook: boolean;
  scoring: JudgementScoring;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 7;

/** First-round sizes the host can pick (only those that fit the table are offered). */
export const START_OPTIONS: readonly number[] = [5, 7, 10, 13];

/** Trump order for the 'rotate' rule: spades, diamonds, clubs, hearts, then again. */
export const TRUMP_ROTATION: readonly Suit[] = ['S', 'D', 'C', 'H'];

export const DEFAULT_JUDGEMENT_CONFIG: JudgementConfig = {
  players: 4,
  startCards: 7,
  sequence: 'down',
  trump: 'rotate',
  hook: true,
  scoring: 'tenPlusBid',
};

/** The full 52-card deck, ace high. */
export const DECK: readonly CardId[] = Object.freeze(standardDeck().map(cardId));

/** The most cards each player can get at this table. */
export function maxCards(players: number): number {
  return Math.floor(52 / players);
}

/** First-round sizes that fit this table. */
export function startOptionsFor(players: number): number[] {
  return START_OPTIONS.filter((n) => n <= maxCards(players));
}

/** Cards each player gets, round by round: e.g. 7 6 5 4 3 2 1 (and 2 … 7 back up). */
export function handSizes(config: JudgementConfig): number[] {
  const down = Array.from({ length: config.startCards }, (_, i) => config.startCards - i);
  if (config.sequence === 'down') return down;
  const up = down.slice(0, -1).reverse();
  return [...down, ...up];
}

export function validateJudgementConfig(c: JudgementConfig): void {
  const ok =
    Number.isInteger(c.players) &&
    c.players >= MIN_PLAYERS &&
    c.players <= MAX_PLAYERS &&
    Number.isInteger(c.startCards) &&
    c.startCards >= 1 &&
    c.startCards <= maxCards(c.players) &&
    (c.sequence === 'down' || c.sequence === 'downUp') &&
    (c.trump === 'rotate' || c.trump === 'turnUp') &&
    typeof c.hook === 'boolean' &&
    (c.scoring === 'tenPlusBid' || c.scoring === 'tenTimesBid');
  if (!ok) throw new Error('Invalid Judgement settings');
}

/** Reads untrusted settings (from a browser), keeping only known, valid fields. */
export function parseJudgementConfig(value: unknown): JudgementConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const config = {
    players: v.players,
    startCards: v.startCards,
    sequence: v.sequence,
    trump: v.trump,
    hook: v.hook,
    scoring: v.scoring,
  } as JudgementConfig;
  try {
    validateJudgementConfig(config);
    return config;
  } catch {
    return null;
  }
}
