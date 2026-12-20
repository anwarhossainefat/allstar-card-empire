/**
 * Spades settings.
 *
 * ACE plays the classic partnership game: four players, partners opposite,
 * seats 0 & 2 against seats 1 & 3. The numbers below are the agreed house rules
 * and are kept as settings so a room could offer variations later.
 */
import type { Seat } from '@ace/engine-core';

export interface SpadesConfig {
  /** The first team to reach this score wins. */
  target: number;
  /** A team at or below this score loses. */
  loseAt: number;
  /** Players may bid Nil (no tricks) for +100 / −100. */
  nil: boolean;
  /** Every this many bags (extra tricks) costs `bagPenalty` points. */
  bagLimit: number;
  bagPenalty: number;
}

export const SPADES_PLAYERS = 4;
export const TRICKS_PER_ROUND = 13;
export const NIL_POINTS = 100;

export const DEFAULT_SPADES_CONFIG: SpadesConfig = {
  target: 500,
  loseAt: -200,
  nil: true,
  bagLimit: 10,
  bagPenalty: 100,
};

export type Team = 0 | 1;

/** Seats 0 & 2 are team 0, seats 1 & 3 are team 1. */
export function teamOf(seat: Seat): Team {
  return (seat % 2) as Team;
}

export function partnerOf(seat: Seat): Seat {
  return (seat + 2) % SPADES_PLAYERS;
}

export function teamSeats(team: Team): [Seat, Seat] {
  return [team, team + 2];
}

export function validateSpadesConfig(config: SpadesConfig): void {
  const ok =
    Number.isInteger(config.target) &&
    config.target >= 100 &&
    config.target <= 1000 &&
    Number.isInteger(config.loseAt) &&
    config.loseAt <= -100 &&
    config.loseAt >= -1000 &&
    typeof config.nil === 'boolean' &&
    Number.isInteger(config.bagLimit) &&
    config.bagLimit >= 5 &&
    config.bagLimit <= 20 &&
    Number.isInteger(config.bagPenalty) &&
    config.bagPenalty >= 0 &&
    config.bagPenalty <= 500;
  if (!ok) throw new Error('Invalid Spades settings');
}

/** Reads untrusted settings (from a browser), keeping only known, valid fields. */
export function parseSpadesConfig(value: unknown): SpadesConfig | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const config: SpadesConfig = {
    target: v.target as number,
    loseAt: v.loseAt as number,
    nil: v.nil as boolean,
    bagLimit: v.bagLimit as number,
    bagPenalty: v.bagPenalty as number,
  };
  try {
    validateSpadesConfig(config);
    return config;
  } catch {
    return null;
  }
}
