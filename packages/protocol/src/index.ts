/**
 * The language spoken between a browser and a game room.
 *
 * Both the website and the server import this file, so a message type can never
 * drift out of sync between them. Everything arriving from a browser is checked
 * with `parseClientMessage` before the server trusts it.
 */
import type {
  BotLevel,
  CallBridgeAction,
  CallBridgeConfig,
  CallBridgeView,
} from '@ace/call-bridge';
import type { CardId } from '@ace/engine-core';
import {
  parseTwentyNineConfig,
  type TwentyNineAction,
  type TwentyNineConfig,
  type TwentyNineView,
} from '@ace/twenty-nine';
import {
  parseJudgementConfig,
  type JudgementAction,
  type JudgementConfig,
  type JudgementView,
} from '@ace/judgement';
import {
  parseHeartsConfig,
  type HeartsAction,
  type HeartsConfig,
  type HeartsView,
} from '@ace/hearts';
import {
  parseSpadesConfig,
  type SpadesAction,
  type SpadesConfig,
  type SpadesView,
} from '@ace/spades';

/* ---------- Games ---------- */

export type GameKind = 'call-bridge' | 'spades' | 'hearts' | 'twenty-nine' | 'judgement';
export const GAME_KINDS: readonly GameKind[] = [
  'call-bridge',
  'spades',
  'hearts',
  'twenty-nine',
  'judgement',
];
export const GAME_NAMES: Readonly<Record<GameKind, string>> = {
  'call-bridge': 'Call Bridge',
  spades: 'Spades',
  hearts: 'Hearts',
  'twenty-nine': '29',
  judgement: 'Judgement',
};

export type GameConfig =
  CallBridgeConfig | SpadesConfig | HeartsConfig | TwentyNineConfig | JudgementConfig;
export type GameAction =
  CallBridgeAction | SpadesAction | HeartsAction | TwentyNineAction | JudgementAction;

/**
 * Which game a (validated) rules object belongs to: Judgement rules give the first
 * round's cards, 29 rules name a bidding style,
 * Hearts rules say how cards are passed, Call Bridge rules name a table size, and
 * Spades rules do none of these.
 */
export function kindOfConfig(config: GameConfig): GameKind {
  if ('startCards' in config) return 'judgement';
  if ('bidding' in config) return 'twenty-nine';
  if ('passCycle' in config) return 'hearts';
  return 'players' in config ? 'call-bridge' : 'spades';
}

/** Seats at the table for these rules. */
export function seatsFor(config: GameConfig): number {
  return 'players' in config ? config.players : 4;
}

/* ---------- Browser -> room ---------- */

export type ClientMessage =
  /** First message after connecting: who you are and how you look. */
  | { type: 'hello'; playerId: string; name: string; avatar: HumanAvatar }
  /** Any time: change your own name and picture. */
  | { type: 'setProfile'; name: string; avatar: HumanAvatar }
  /** Lobby: move to an empty seat. */
  | { type: 'sit'; seat: number }
  /** Lobby, host only: change the rules or table size (rules of the room's own game). */
  | { type: 'setConfig'; config: GameConfig }
  /**
   * Lobby, host only: put someone (their `tag` in the room view) in this seat. Whoever sat
   * there takes their old seat, or watches if they were watching.
   */
  | { type: 'placePlayer'; tag: string; seat: number }
  /** Lobby, host only: mix up who sits where (random teams). */
  | { type: 'shuffleSeats' }
  /** Lobby, host only: turn timer and computer player strength. */
  | { type: 'setOptions'; options: RoomOptions }
  /** In game: a quick emoji reaction (index into REACTIONS). */
  | { type: 'react'; emoji: number }
  /** Lobby, host only: start the game (empty seats get computer players). */
  | { type: 'start' }
  /** In game: call or bid, play a card, next round, or end an open-ended game. */
  | { type: 'action'; action: GameAction }
  /** After the game, host only: everyone back to the lobby. */
  | { type: 'rematch' }
  /** Leave the room for good (a computer player takes your seat mid-game). */
  | { type: 'leave' }
  | { type: 'ping'; at: number };

/* ---------- Room options ---------- */

export interface RoomOptions {
  /** Seconds per turn before the computer plays for you, or null for no timer. */
  turnSeconds: number | null;
  /** Strength of computer players in empty seats. */
  botLevel: BotLevel;
}

export const TURN_TIMER_OPTIONS: readonly (number | null)[] = [null, 20, 30, 60];
export const DEFAULT_ROOM_OPTIONS: RoomOptions = { turnSeconds: null, botLevel: 'normal' };

/** Quick reactions. Sent as an index, so nobody can send arbitrary text. */
export const REACTIONS = ['👍', '👏', '😂', '😮', '😅', '😡', '🔥', '🙏'] as const;

/* ---------- Deal animation ---------- */

/**
 * Cards fly from the middle of the table one at a time, then your hand flips face up.
 * The browser plays the animation and the room waits for it, so both use these numbers.
 */
export const DEAL_TIMING = {
  /** Time between one card leaving the deck and the next. */
  perCard: 45,
  /** How long one card takes to reach its seat. */
  flight: 380,
  /** Pause after the last card lands, before your hand turns over. */
  pause: 120,
  /** Your cards turning face up. */
  flip: 400,
} as const;

/** When your hand turns over, and when the deal is finished (ms from the start). */
export function dealTimeline(cards: number): { flipAt: number; total: number } {
  const flipAt =
    Math.max(cards - 1, 0) * DEAL_TIMING.perCard + DEAL_TIMING.flight + DEAL_TIMING.pause;
  return { flipAt, total: flipAt + DEAL_TIMING.flip };
}

/* ---------- Avatars ---------- */

/** Pictures people can choose for themselves (files in /public/avatars). */
export const HUMAN_AVATARS = [
  'man-classic',
  'man-bearded',
  'man-curly',
  'man-glasses',
  'man-elder',
  'man-flatcap',
  'man-king',
  'woman-wavy',
  'woman-hijab',
  'woman-bun',
  'woman-glasses',
  'woman-braid',
  'woman-elder',
  'woman-queen',
] as const;
export type HumanAvatar = (typeof HUMAN_AVATARS)[number];

/** Computer players look different for each strength. */
export const BOT_AVATARS: Readonly<Record<BotLevel, string>> = {
  easy: 'bot-easy',
  normal: 'bot-normal',
  hard: 'bot-hard',
};

export const DEFAULT_AVATAR: HumanAvatar = 'man-classic';

export function isHumanAvatar(value: unknown): value is HumanAvatar {
  return typeof value === 'string' && (HUMAN_AVATARS as readonly string[]).includes(value);
}

/* ---------- Room -> browser ---------- */

export interface SeatView {
  kind: 'human' | 'bot' | 'empty';
  /** Says which person this is (null for the computer), without giving away their player id. */
  tag: string | null;
  name: string | null;
  /** Avatar id (a human's choice, or the computer player's look); null for an empty seat. */
  avatar: string | null;
  connected: boolean;
  /** A human who is offline mid-game: a computer player is covering for them. */
  away: boolean;
  host: boolean;
}

/** Someone in the room without a seat. */
export interface WatcherView {
  tag: string;
  name: string;
  avatar: string;
}

export type RoomPhase = 'lobby' | 'playing' | 'finished';

/** The rules and your view of the game, for whichever game the room plays. */
export type RoomGame =
  | { kind: 'call-bridge'; config: CallBridgeConfig; game: CallBridgeView | null }
  | { kind: 'spades'; config: SpadesConfig; game: SpadesView | null }
  | { kind: 'hearts'; config: HeartsConfig; game: HeartsView | null }
  | { kind: 'twenty-nine'; config: TwentyNineConfig; game: TwentyNineView | null }
  | { kind: 'judgement'; config: JudgementConfig; game: JudgementView | null };

/** Everything one person in the room may see. Never contains other players' ids or cards. */
export type RoomView = RoomViewBase & RoomGame;

export interface RoomViewBase {
  code: string;
  phase: RoomPhase;
  /** Your seat, or null if you're watching. */
  you: number | null;
  /** Your own tag, as in `seats` and `watchers`. */
  yourTag: string | null;
  isHost: boolean;
  seats: SeatView[];
  /** People in the room without a seat. */
  watchers: WatcherView[];
  /** A finished trick is being shown; the next move waits for it. */
  holding: boolean;
  options: RoomOptions;
  /** Time left for the current turn (ms), or null when no timer is running. */
  turnRemainingMs: number | null;
}

export type ServerMessage =
  | { type: 'room'; room: RoomView }
  | { type: 'error'; message: string }
  | { type: 'pong'; at: number }
  /** Someone in a seat sent a reaction (not stored; just shown for a moment). */
  | { type: 'reaction'; seat: number; emoji: number }
  /** The room can't be used (doesn't exist, or you left). The browser stops reconnecting. */
  | { type: 'gone'; reason: 'not-found' | 'left' };

/* ---------- Room codes, player ids, names ---------- */

/** 6 characters, no look-alikes (no 0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export function randomRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** Player ids are random 32-character hex strings kept in the browser. They act as a seat key. */
export const PLAYER_ID_PATTERN = /^[0-9a-f]{32}$/;

export function randomPlayerId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Nicknames: control characters removed, trimmed, at most 20 characters. */
export function cleanNickname(name: string): string | null {
  const cleaned = name
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Do two names read the same? Capital letters don't matter, and `normalize` covers
 * letters (like the Bangla য়) that phones can type in two different ways.
 */
export function sameNickname(a: string, b: string): boolean {
  return a.normalize().toLowerCase() === b.normalize().toLowerCase();
}

/* ---------- Validation of browser messages ---------- */

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

const CONFIG_BOOLEANS = [
  'bigCallBonus',
  'mustBeat',
  'mustTrump',
  'sideOffAnnouncement',
  'redealNoSpades',
  'redealNoFaceCards',
  'redealLowCalls',
] as const;

/** Rules for any game: Hearts rules (they say how cards are passed), Call Bridge rules (they have a table size) or Spades rules. */
export function parseGameConfig(v: unknown): GameConfig | null {
  if (isObject(v) && 'startCards' in v) return parseJudgementConfig(v);
  if (isObject(v) && 'bidding' in v) return parseTwentyNineConfig(v);
  if (isObject(v) && 'passCycle' in v) return parseHeartsConfig(v);
  if (isObject(v) && 'players' in v) return parseConfig(v);
  return parseSpadesConfig(v);
}

function parseConfig(v: unknown): CallBridgeConfig | null {
  if (!isObject(v)) return null;
  if (!isInt(v.players)) return null;
  if (!(v.rounds === null || isInt(v.rounds))) return null;
  if (v.scoring !== 'callbreak' && v.scoring !== 'exact-or-one-more') return null;
  if (v.minCall !== 1 && v.minCall !== 2) return null;
  for (const key of CONFIG_BOOLEANS) if (typeof v[key] !== 'boolean') return null;
  return {
    players: v.players,
    rounds: v.rounds as number | null,
    scoring: v.scoring,
    minCall: v.minCall,
    bigCallBonus: v.bigCallBonus as boolean,
    mustBeat: v.mustBeat as boolean,
    mustTrump: v.mustTrump as boolean,
    sideOffAnnouncement: v.sideOffAnnouncement as boolean,
    redealNoSpades: v.redealNoSpades as boolean,
    redealNoFaceCards: v.redealNoFaceCards as boolean,
    redealLowCalls: v.redealLowCalls as boolean,
  };
}

function parseAction(v: unknown): GameAction | null {
  if (!isObject(v)) return null;
  switch (v.type) {
    case 'call':
      return isInt(v.value) ? { type: 'call', value: v.value } : null;
    case 'bid':
      return isInt(v.value) ? { type: 'bid', value: v.value } : null;
    case 'play':
      return typeof v.card === 'string' && /^[2-9TJQKA][SHDC]$/.test(v.card)
        ? { type: 'play', card: v.card as CardId }
        : null;
    case 'pass':
      // 29: a plain pass in the bidding. Hearts: the cards to pass.
      if (!('cards' in v)) return { type: 'pass' };
      return Array.isArray(v.cards) &&
        v.cards.length <= 3 &&
        v.cards.every((c) => typeof c === 'string' && /^[2-9TJQKA][SHDC]$/.test(c))
        ? { type: 'pass', cards: v.cards as CardId[] }
        : null;
    case 'ditto':
      return { type: 'ditto' };
    case 'trump':
      return v.suit === 'S' || v.suit === 'H' || v.suit === 'D' || v.suit === 'C'
        ? { type: 'trump', suit: v.suit }
        : null;
    case 'seventh':
      return { type: 'seventh' };
    case 'joker':
      return { type: 'joker' };
    case 'reverse':
      return { type: 'reverse' };
    case 'decide':
      return typeof v.yes === 'boolean' ? { type: 'decide', yes: v.yes } : null;
    case 'ask':
      return { type: 'ask' };
    case 'marriage':
      return { type: 'marriage' };
    case 'continue':
      return { type: 'continue' };
    case 'end':
      return { type: 'end' };
    default:
      return null;
  }
}

const BOT_LEVEL_VALUES: readonly BotLevel[] = ['easy', 'normal', 'hard'];

export function parseOptions(v: unknown): RoomOptions | null {
  if (!isObject(v)) return null;
  const turnSeconds = v.turnSeconds;
  if (!TURN_TIMER_OPTIONS.includes(turnSeconds as number | null)) return null;
  if (!BOT_LEVEL_VALUES.includes(v.botLevel as BotLevel)) return null;
  return { turnSeconds: turnSeconds as number | null, botLevel: v.botLevel as BotLevel };
}

/** Turns raw WebSocket text into a trusted message, or null if it's malformed. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 4000) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(data)) return null;
  switch (data.type) {
    case 'hello':
      return typeof data.playerId === 'string' &&
        PLAYER_ID_PATTERN.test(data.playerId) &&
        typeof data.name === 'string'
        ? {
            type: 'hello',
            playerId: data.playerId,
            name: data.name,
            // Older pages don't send an avatar; anything unknown gets the default.
            avatar: isHumanAvatar(data.avatar) ? data.avatar : DEFAULT_AVATAR,
          }
        : null;
    case 'setProfile':
      return typeof data.name === 'string' && isHumanAvatar(data.avatar)
        ? { type: 'setProfile', name: data.name, avatar: data.avatar }
        : null;
    case 'sit':
      return isInt(data.seat) ? { type: 'sit', seat: data.seat } : null;
    case 'setConfig': {
      const config = parseGameConfig(data.config);
      return config ? { type: 'setConfig', config } : null;
    }
    case 'placePlayer':
      return typeof data.tag === 'string' && isInt(data.seat)
        ? { type: 'placePlayer', tag: data.tag, seat: data.seat }
        : null;
    case 'shuffleSeats':
      return { type: 'shuffleSeats' };
    case 'setOptions': {
      const options = parseOptions(data.options);
      return options ? { type: 'setOptions', options } : null;
    }
    case 'react':
      return isInt(data.emoji) && data.emoji >= 0 && data.emoji < REACTIONS.length
        ? { type: 'react', emoji: data.emoji }
        : null;
    case 'start':
      return { type: 'start' };
    case 'action': {
      const action = parseAction(data.action);
      return action ? { type: 'action', action } : null;
    }
    case 'rematch':
      return { type: 'rematch' };
    case 'leave':
      return { type: 'leave' };
    case 'ping':
      return typeof data.at === 'number' ? { type: 'ping', at: data.at } : null;
    default:
      return null;
  }
}
