/**
 * Hearts settings.
 *
 * Everyone plays for themselves and tries to take as few points as possible:
 * each heart is 1 point and the queen of spades is 13. The host picks the table
 * size, how long the game lasts and how passing works.
 */
import { cardId, standardDeck, type CardId, type Seat } from '@ace/engine-core';

/** Which way cards are passed, round by round. */
export type PassCycle = 'left-right-none' | 'left-right' | 'left';
export type PassDirection = 'left' | 'right' | 'none';

export interface HeartsConfig {
  /** Players at the table. */
  players: number;
  /** The game ends when someone reaches this many points; the lowest score wins. */
  target: number;
  /** Cards each player passes before play (0 = no passing). */
  passCount: number;
  passCycle: PassCycle;
}

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
/** Table sizes offered in the app for now (the rules work up to 8). */
export const MAX_PLAYERS_IN_APP = 6;

export const TARGET_OPTIONS: readonly number[] = [50, 75, 100, 150, 200];
export const PASS_COUNT_OPTIONS: readonly number[] = [0, 1, 2, 3];
export const PASS_CYCLES: readonly PassCycle[] = ['left-right-none', 'left-right', 'left'];

export const QUEEN_OF_SPADES: CardId = 'QS';
export const QUEEN_POINTS = 13;

export const DEFAULT_HEARTS_CONFIG: HeartsConfig = {
  players: 4,
  target: 100,
  passCount: 3,
  passCycle: 'left-right-none',
};

/**
 * Cards taken out so the deck divides evenly, least important first:
 * the 2♦, then the 2♣ (the 3♣ leads instead), then the 2♥ (a round is worth 25),
 * then the 2♠.
 */
export const REMOVAL_ORDER: readonly CardId[] = ['2D', '2C', '2H', '2S'];

export function removedCards(players: number): CardId[] {
  return REMOVAL_ORDER.slice(0, 52 % players);
}

const decks = new Map<number, readonly CardId[]>();

/** The cards in play for this table size (built once per size; don't change it). */
export function deckFor(players: number): readonly CardId[] {
  let deck = decks.get(players);
  if (!deck) {
    const removed = new Set(removedCards(players));
    deck = Object.freeze(
      standardDeck()
        .map(cardId)
        .filter((id) => !removed.has(id)),
    );
    decks.set(players, deck);
  }
  return deck;
}

export function cardsEach(players: number): number {
  return Math.floor(52 / players);
}

/** All the points in one round: 26, or 25 without the 2♥. */
export function roundPoints(players: number): number {
  return 13 + QUEEN_POINTS - (removedCards(players).includes('2H') ? 1 : 0);
}

/** The card that leads the first trick: the lowest club in play. */
export function firstLeadCard(players: number): CardId {
  return removedCards(players).includes('2C') ? '3C' : '2C';
}

/** Which way cards go this round (rounds count from 1). */
export function passDirectionFor(config: HeartsConfig, round: number): PassDirection {
  if (config.passCount === 0) return 'none';
  const cycle: PassDirection[] =
    config.passCycle === 'left-right-none'
      ? ['left', 'right', 'none']
      : config.passCycle === 'left-right'
        ? ['left', 'right']
        : ['left'];
  return cycle[(round - 1) % cycle.length] as PassDirection;
}

/**
 * Who receives your cards. Play goes to the next seat, which sits on your right
 * at the table, so "left" is the seat before you.
 */
export function passTarget(seat: Seat, direction: PassDirection, players: number): Seat | null {
  if (direction === 'none') return null;
  return direction === 'right' ? (seat + 1) % players : (seat - 1 + players) % players;
}

export function validateHeartsConfig(config: HeartsConfig): void {
  const ok =
    Number.isInteger(config.players) &&
    config.players >= MIN_PLAYERS &&
    config.players <= MAX_PLAYERS &&
    Number.isInteger(config.target) &&
    config.target >= 25 &&
    config.target <= 1000 &&
    Number.isInteger(config.passCount) &&
    PASS_COUNT_OPTIONS.includes(config.passCount) &&
    PASS_CYCLES.includes(config.passCycle);
  if (!ok) throw new Error('Invalid Hearts settings');
}

/** Reads untrusted settings (from a browser), keeping only known, valid fields. */
export function parseHeartsConfig(value: unknown): HeartsConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const config: HeartsConfig = {
    players: v.players as number,
    target: v.target as number,
    passCount: v.passCount as number,
    passCycle: v.passCycle as PassCycle,
  };
  try {
    validateHeartsConfig(config);
    return config;
  } catch {
    return null;
  }
}
