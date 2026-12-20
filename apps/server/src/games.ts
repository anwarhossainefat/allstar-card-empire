/**
 * One small adapter per game, so the room logic (seats, timers, computer players,
 * reconnecting) works the same for every game without knowing its rules.
 */
import type { Seat } from '@ace/engine-core';
import * as cb from '@ace/call-bridge';
import * as sp from '@ace/spades';
import {
  kindOfConfig,
  type GameAction,
  type GameConfig,
  type GameKind,
  type RoomGame,
} from '@ace/protocol';

export type GameState = cb.CallBridgeState | sp.SpadesState;

/** Lets a room drive a game: set it up, apply moves, show views, play for empty seats. */
export interface GameAdapter {
  kind: GameKind;
  validate(config: GameConfig): void;
  setup(config: GameConfig, seed: string, firstDealer: Seat): GameState;
  /** Throws if the move is illegal. */
  apply(state: GameState, seat: Seat, action: GameAction): GameState;
  /** The rules and one seat's view, ready to send. */
  view(config: GameConfig, state: GameState | null, seat: Seat): RoomGame;
  choose(state: GameState, seat: Seat, level: cb.BotLevel): GameAction | null;
  turn(state: GameState): Seat | null;
  /** 'bid' while players call or bid, 'play' while playing cards, null between rounds. */
  stage(state: GameState): 'bid' | 'play' | null;
  over(state: GameState): boolean;
  /** Identifies one deal: changes with every new round or redeal. */
  dealKey(state: GameState): string;
  /** Cards dealt this round (for the deal animation's length). */
  cardsDealt(state: GameState): number;
  /** Tricks finished so far this round. */
  completedTricks(state: GameState): number;
  /** Actions only the host may take. */
  hostOnly(action: GameAction): boolean;
}

const cardsIn = (
  hands: readonly (readonly string[])[],
  tricks: readonly unknown[],
  players: number,
) => hands.reduce((sum, h) => sum + h.length, 0) + tricks.length * players;

const callBridge: GameAdapter = {
  kind: 'call-bridge',
  validate: (config) => {
    const c = config as cb.CallBridgeConfig;
    if (c.players < cb.MIN_PLAYERS || c.players > cb.MAX_PLAYERS_IN_APP) {
      throw new Error(`Tables have ${cb.MIN_PLAYERS} to ${cb.MAX_PLAYERS_IN_APP} seats.`);
    }
    cb.validateConfig(c);
  },
  setup: (config, seed, firstDealer) => {
    const c = config as cb.CallBridgeConfig;
    return cb.setupCallBridge({ players: c.players, config: c, seed, firstDealer });
  },
  apply: (state, seat, action) =>
    cb.applyAction(state as cb.CallBridgeState, seat, action as cb.CallBridgeAction),
  view: (config, state, seat) => ({
    kind: 'call-bridge',
    config: config as cb.CallBridgeConfig,
    game: state ? cb.getPlayerView(state as cb.CallBridgeState, seat) : null,
  }),
  choose: (state, seat, level) =>
    cb.chooseAction(cb.getPlayerView(state as cb.CallBridgeState, seat), level),
  turn: (state) => (state as cb.CallBridgeState).turn,
  stage: (state) => {
    const phase = (state as cb.CallBridgeState).phase;
    return phase === 'calling' ? 'bid' : phase === 'playing' ? 'play' : null;
  },
  over: (state) => (state as cb.CallBridgeState).phase === 'gameOver',
  dealKey: (state) => {
    const s = state as cb.CallBridgeState;
    return `${s.round}-${s.redeals.length}`;
  },
  cardsDealt: (state) => {
    const s = state as cb.CallBridgeState;
    return cardsIn(s.hands, s.tricks, s.config.players);
  },
  completedTricks: (state) => (state as cb.CallBridgeState).tricks.length,
  hostOnly: (action) => action.type === 'end',
};

const spades: GameAdapter = {
  kind: 'spades',
  validate: (config) => sp.validateSpadesConfig(config as sp.SpadesConfig),
  setup: (config, seed, firstDealer) =>
    sp.setupSpades({ config: config as sp.SpadesConfig, seed, firstDealer }),
  apply: (state, seat, action) =>
    sp.applyAction(state as sp.SpadesState, seat, action as sp.SpadesAction),
  view: (config, state, seat) => ({
    kind: 'spades',
    config: config as sp.SpadesConfig,
    game: state ? sp.getPlayerView(state as sp.SpadesState, seat) : null,
  }),
  choose: (state, seat, level) =>
    sp.chooseAction(sp.getPlayerView(state as sp.SpadesState, seat), level),
  turn: (state) => (state as sp.SpadesState).turn,
  stage: (state) => {
    const phase = (state as sp.SpadesState).phase;
    return phase === 'bidding' ? 'bid' : phase === 'playing' ? 'play' : null;
  },
  over: (state) => (state as sp.SpadesState).phase === 'gameOver',
  dealKey: (state) => String((state as sp.SpadesState).round),
  cardsDealt: (state) => {
    const s = state as sp.SpadesState;
    return cardsIn(s.hands, s.tricks, sp.SPADES_PLAYERS);
  },
  completedTricks: (state) => (state as sp.SpadesState).tricks.length,
  hostOnly: () => false,
};

export const ADAPTERS: Readonly<Record<GameKind, GameAdapter>> = {
  'call-bridge': callBridge,
  spades,
};

export function adapterFor(config: GameConfig): GameAdapter {
  return ADAPTERS[kindOfConfig(config)];
}
