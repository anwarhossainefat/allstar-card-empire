/**
 * One small adapter per game, so the room logic (seats, timers, computer players,
 * reconnecting) works the same for every game without knowing its rules.
 */
import type { Seat } from '@ace/engine-core';
import * as cb from '@ace/call-bridge';
import * as ht from '@ace/hearts';
import * as jd from '@ace/judgement';
import * as sp from '@ace/spades';
import * as tn from '@ace/twenty-nine';
import {
  kindOfConfig,
  type GameAction,
  type GameConfig,
  type GameKind,
  type RoomGame,
} from '@ace/protocol';

export type GameState =
  cb.CallBridgeState | sp.SpadesState | ht.HeartsState | tn.TwentyNineState | jd.JudgementState;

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
  /** Seats that must act now: one, or several at once (everyone passing cards in Hearts). */
  waiting(state: GameState): Seat[];
  /**
   * 'bid' while players call or bid, 'pass' while everyone chooses cards to pass,
   * 'play' while playing cards, null between rounds.
   */
  stage(state: GameState): 'bid' | 'pass' | 'play' | null;
  /**
   * Which question is open while several players decide at once (29 has several in a
   * row). A new question restarts the shared clock. Undefined for games with one.
   */
  windowKey?(state: GameState): string;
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

const one = (seat: Seat | null): Seat[] => (seat === null ? [] : [seat]);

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
  waiting: (state) => one((state as cb.CallBridgeState).turn),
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
  waiting: (state) => one((state as sp.SpadesState).turn),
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

const hearts: GameAdapter = {
  kind: 'hearts',
  validate: (config) => {
    const c = config as ht.HeartsConfig;
    if (c.players < ht.MIN_PLAYERS || c.players > ht.MAX_PLAYERS_IN_APP) {
      throw new Error(`Tables have ${ht.MIN_PLAYERS} to ${ht.MAX_PLAYERS_IN_APP} seats.`);
    }
    ht.validateHeartsConfig(c);
  },
  setup: (config, seed, firstDealer) =>
    ht.setupHearts({ config: config as ht.HeartsConfig, seed, firstDealer }),
  apply: (state, seat, action) =>
    ht.applyAction(state as ht.HeartsState, seat, action as ht.HeartsAction),
  view: (config, state, seat) => ({
    kind: 'hearts',
    config: config as ht.HeartsConfig,
    game: state ? ht.getPlayerView(state as ht.HeartsState, seat) : null,
  }),
  choose: (state, seat, level) =>
    ht.chooseAction(ht.getPlayerView(state as ht.HeartsState, seat), level),
  waiting: (state) => ht.waitingSeats(state as ht.HeartsState),
  stage: (state) => {
    const phase = (state as ht.HeartsState).phase;
    return phase === 'passing' ? 'pass' : phase === 'playing' ? 'play' : null;
  },
  over: (state) => (state as ht.HeartsState).phase === 'gameOver',
  dealKey: (state) => String((state as ht.HeartsState).round),
  cardsDealt: (state) => {
    const s = state as ht.HeartsState;
    return s.config.players * ht.cardsEach(s.config.players);
  },
  completedTricks: (state) => (state as ht.HeartsState).tricks.length,
  hostOnly: () => false,
};

const twentyNine: GameAdapter = {
  kind: 'twenty-nine',
  validate: (config) => tn.validateTwentyNineConfig(config as tn.TwentyNineConfig),
  setup: (config, seed, firstDealer) =>
    tn.setupTwentyNine({ config: config as tn.TwentyNineConfig, seed, firstDealer }),
  apply: (state, seat, action) =>
    tn.applyAction(state as tn.TwentyNineState, seat, action as tn.TwentyNineAction),
  view: (config, state, seat) => ({
    kind: 'twenty-nine',
    config: config as tn.TwentyNineConfig,
    game: state ? tn.getPlayerView(state as tn.TwentyNineState, seat) : null,
  }),
  choose: (state, seat, level) =>
    tn.chooseAction(tn.getPlayerView(state as tn.TwentyNineState, seat), level),
  waiting: (state) => tn.waitingSeats(state as tn.TwentyNineState),
  stage: (state) => {
    const phase = (state as tn.TwentyNineState).phase;
    if (phase === 'deciding') return 'pass';
    if (phase === 'bidding' || phase === 'trump') return 'bid';
    return phase === 'playing' ? 'play' : null;
  },
  windowKey: (state) => (state as tn.TwentyNineState).window?.kind ?? '',
  over: (state) => (state as tn.TwentyNineState).phase === 'gameOver',
  // Each half of the deal is a deal of its own (for the animation and the wait after it).
  dealKey: (state) => {
    const s = state as tn.TwentyNineState;
    return `${s.round}:${s.part}`;
  },
  cardsDealt: () => 16,
  completedTricks: (state) => (state as tn.TwentyNineState).tricks.length,
  hostOnly: () => false,
};

const judgement: GameAdapter = {
  kind: 'judgement',
  validate: (config) => jd.validateJudgementConfig(config as jd.JudgementConfig),
  setup: (config, seed, firstDealer) =>
    jd.setupJudgement({ config: config as jd.JudgementConfig, seed, firstDealer }),
  apply: (state, seat, action) =>
    jd.applyAction(state as jd.JudgementState, seat, action as jd.JudgementAction),
  view: (config, state, seat) => ({
    kind: 'judgement',
    config: config as jd.JudgementConfig,
    game: state ? jd.getPlayerView(state as jd.JudgementState, seat) : null,
  }),
  choose: (state, seat, level) =>
    jd.chooseAction(jd.getPlayerView(state as jd.JudgementState, seat), level),
  waiting: (state) => jd.waitingSeats(state as jd.JudgementState),
  stage: (state) => {
    const phase = (state as jd.JudgementState).phase;
    return phase === 'bidding' ? 'bid' : phase === 'playing' ? 'play' : null;
  },
  over: (state) => (state as jd.JudgementState).phase === 'gameOver',
  dealKey: (state) => String((state as jd.JudgementState).round),
  cardsDealt: (state) => {
    const s = state as jd.JudgementState;
    return s.config.players * s.cards;
  },
  completedTricks: (state) => (state as jd.JudgementState).tricks.length,
  hostOnly: () => false,
};

export const ADAPTERS: Readonly<Record<GameKind, GameAdapter>> = {
  'call-bridge': callBridge,
  spades,
  hearts,
  'twenty-nine': twentyNine,
  judgement,
};

export function adapterFor(config: GameConfig): GameAdapter {
  return ADAPTERS[kindOfConfig(config)];
}
