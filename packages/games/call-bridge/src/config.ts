/**
 * Call Bridge rule settings and presets.
 *
 * Every rule that differs between regions is a setting here. The host picks a
 * preset (International or Bangladesh classic) and can change any value (Custom).
 */
import { createDeck, cardId, type Card, type CardId } from '@ace/engine-core';

export type ScoringStyle =
  /** Make your call or more: +call, +0.1 per extra trick. Miss: −call. */
  | 'callbreak'
  /** Take exactly your call or one more: +call. Anything else: −call. */
  | 'exact-or-one-more';

export interface CallBridgeConfig {
  /** 3 to 8 seats (the app currently offers 3–6). */
  players: number;
  /** Number of rounds, or null to keep playing until the players stop. */
  rounds: number | null;
  scoring: ScoringStyle;
  /** Lowest allowed call: 1 or 2. */
  minCall: 1 | 2;
  /** Calls at or above ~60% of the tricks score 13 points when made. */
  bigCallBonus: boolean;
  /** Following suit, you must beat the current winner if you can. */
  mustBeat: boolean;
  /** Out of the led suit, you must play a spade that beats the trick if you have one. */
  mustTrump: boolean;
  /** Before calling, the game announces every player who has a "side off" (a missing suit). */
  sideOffAnnouncement: boolean;
  /** Redeal (same dealer) if any player has no spades. */
  redealNoSpades: boolean;
  /** Redeal (same dealer) if any player has no ace, king, queen or jack. */
  redealNoFaceCards: boolean;
  /** Redeal if all calls together are too low (10 with 4 players, scaled for others). */
  redealLowCalls: boolean;
}

export type PresetId = 'international' | 'bangladesh' | 'custom';

export const PRESETS: Readonly<
  Record<Exclude<PresetId, 'custom'>, Omit<CallBridgeConfig, 'players' | 'rounds'>>
> = {
  international: {
    scoring: 'callbreak',
    minCall: 1,
    bigCallBonus: true,
    mustBeat: true,
    mustTrump: true,
    sideOffAnnouncement: false,
    redealNoSpades: false,
    redealNoFaceCards: false,
    redealLowCalls: false,
  },
  bangladesh: {
    scoring: 'exact-or-one-more',
    minCall: 2,
    bigCallBonus: true,
    mustBeat: false,
    mustTrump: false,
    sideOffAnnouncement: true,
    redealNoSpades: false,
    redealNoFaceCards: false,
    redealLowCalls: false,
  },
};

export const PRESET_NAMES: Readonly<Record<PresetId, string>> = {
  international: 'International',
  bangladesh: 'Bangladesh classic',
  custom: 'Custom',
};

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
/** Seats offered in the app for now. 7–8 need a bigger table layout. */
export const MAX_PLAYERS_IN_APP = 6;

export const BIG_CALL_POINTS = 13;

export function makeConfig(
  preset: Exclude<PresetId, 'custom'>,
  players = 4,
  rounds: number | null = 5,
): CallBridgeConfig {
  return { ...PRESETS[preset], players, rounds };
}

/** Which preset a config matches exactly, or 'custom'. */
export function detectPreset(config: CallBridgeConfig): PresetId {
  for (const id of ['international', 'bangladesh'] as const) {
    const preset = PRESETS[id];
    const same = (Object.keys(preset) as (keyof typeof preset)[]).every(
      (key) => preset[key] === config[key],
    );
    if (same) return id;
  }
  return 'custom';
}

/** Cards are removed in this order until the deck splits evenly. Spades go last. */
export const REMOVAL_ORDER: readonly CardId[] = ['2C', '2D', '2H', '2S'];

/** The deck for a given number of players (always divides evenly). */
export function deckFor(players: number): Card[] {
  assertPlayers(players);
  const removeCount = 52 % players;
  const removed = new Set(REMOVAL_ORDER.slice(0, removeCount));
  return createDeck().filter((card) => !removed.has(cardId(card)));
}

export function removedCards(players: number): CardId[] {
  assertPlayers(players);
  return REMOVAL_ORDER.slice(0, 52 % players);
}

export function tricksPerRound(players: number): number {
  assertPlayers(players);
  return Math.floor(52 / players);
}

/** A call at or above this scores 13 when made (60% of tricks, rounded up). */
export function bigCallThreshold(players: number): number {
  return Math.ceil(tricksPerRound(players) * 0.6);
}

/** Lowest allowed total of all calls when the low-calls redeal is on (10 with 4 players). */
export function minTotalCalls(players: number): number {
  return Math.ceil((tricksPerRound(players) * 10) / 13);
}

export function maxCall(players: number): number {
  return tricksPerRound(players);
}

function assertPlayers(players: number): void {
  if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) {
    throw new Error(`Call Bridge needs ${MIN_PLAYERS}–${MAX_PLAYERS} players, got ${players}`);
  }
}

/** Checks a config and throws a readable error if something is off. */
export function validateConfig(config: CallBridgeConfig): void {
  assertPlayers(config.players);
  if (config.rounds !== null && (!Number.isInteger(config.rounds) || config.rounds < 1)) {
    throw new Error(`Rounds must be a positive whole number or null, got ${config.rounds}`);
  }
  if (config.minCall !== 1 && config.minCall !== 2) {
    throw new Error(`Minimum call must be 1 or 2, got ${config.minCall}`);
  }
}
