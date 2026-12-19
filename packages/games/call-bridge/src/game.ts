/**
 * Call Bridge: the full game as a pure state machine.
 *
 * Seats are numbered 0..n-1 in playing order (counter-clockwise around the table,
 * as Call Bridge is traditionally played). The player after the dealer calls first
 * and leads the first trick.
 */
import {
  createRng,
  deal,
  defineGame,
  cardId,
  shuffle,
  type CardId,
  type Seat,
} from '@ace/engine-core';
import {
  deckFor,
  maxCall,
  minTotalCalls,
  tricksPerRound,
  validateConfig,
  type CallBridgeConfig,
} from './config';
import {
  currentWinner,
  hasNoFaceCards,
  hasNoSpades,
  hasSideOff,
  legalPlays,
  roundPoints,
  type PlayedCard,
} from './rules';

export type Phase = 'calling' | 'playing' | 'roundOver' | 'gameOver';

export type CallBridgeAction =
  | { type: 'call'; value: number }
  | { type: 'play'; card: CardId }
  /** Start the next round (after looking at the scores). */
  | { type: 'continue' }
  /** Finish now. Only when the game has no fixed number of rounds. */
  | { type: 'end' };

export interface RoundResult {
  round: number;
  dealer: Seat;
  calls: number[];
  tricks: number[];
  /** Points per seat, in tenths. */
  points: number[];
}

export type RedealReason = 'no-spades' | 'no-face-cards' | 'low-calls';

export interface CallBridgeState {
  config: CallBridgeConfig;
  seed: string;
  round: number;
  dealer: Seat;
  phase: Phase;
  /** Increases on every redeal within a round (part of the shuffle seed). */
  dealAttempt: number;
  /** Why the last redeal happened this round, for the UI to explain. */
  redeals: RedealReason[];
  hands: CardId[][];
  sideOff: boolean[];
  calls: (number | null)[];
  tricksWon: number[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  /** Every card played this round, in order. Public information. */
  played: CardId[];
  /** Finished tricks this round, with who played each card. Public information. */
  tricks: PlayedCard[][];
  results: RoundResult[];
  /** Running totals per seat, in tenths. */
  totals: number[];
}

/** Everything one seat is allowed to see. */
export interface CallBridgeView {
  config: CallBridgeConfig;
  seat: Seat;
  round: number;
  dealer: Seat;
  phase: Phase;
  redeals: RedealReason[];
  hand: CardId[];
  handCounts: number[];
  /** Announced side-offs (only if the rule is on). Your own is always shown to you. */
  sideOff: (boolean | null)[];
  calls: (number | null)[];
  tricksWon: number[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  played: CardId[];
  tricks: PlayedCard[][];
  results: RoundResult[];
  totals: number[];
  /** Your legal cards right now (empty if it's not your turn to play). */
  legal: CardId[];
  /** Calls you may make right now (empty if it's not your turn to call). */
  callOptions: number[];
}

const next = (seat: Seat, players: number): Seat => (seat + 1) % players;

const MAX_DEAL_ATTEMPTS = 100;

/** Shuffles and deals a round, redealing while any redeal rule is triggered. */
function dealRound(
  state: Omit<CallBridgeState, 'hands' | 'sideOff' | 'dealAttempt' | 'redeals'>,
  startAttempt: number,
  redeals: RedealReason[],
): CallBridgeState {
  const { config } = state;
  let attempt = startAttempt;
  for (;;) {
    const rng = createRng(`${state.seed}/round-${state.round}/deal-${attempt}`);
    const { hands } = deal(shuffle(deckFor(config.players), rng), config.players);
    const ids = hands.map((hand) => hand.map(cardId));

    let reason: RedealReason | null = null;
    if (config.redealNoSpades && ids.some(hasNoSpades)) reason = 'no-spades';
    else if (config.redealNoFaceCards && ids.some(hasNoFaceCards)) reason = 'no-face-cards';

    if (reason && attempt - startAttempt < MAX_DEAL_ATTEMPTS) {
      redeals = [...redeals, reason];
      attempt++;
      continue;
    }

    const firstSeat = next(state.dealer, config.players);
    return {
      ...state,
      phase: 'calling',
      dealAttempt: attempt,
      redeals,
      hands: ids,
      sideOff: ids.map(hasSideOff),
      calls: Array.from({ length: config.players }, () => null),
      tricksWon: Array.from({ length: config.players }, () => 0),
      turn: firstSeat,
      leader: firstSeat,
      trick: [],
      lastTrick: null,
      played: [],
      tricks: [],
    };
  }
}

export function setupCallBridge(input: {
  players: number;
  config: CallBridgeConfig;
  seed: string;
  /** Who deals first. Defaults to the last seat, so seat 0 calls and leads first. */
  firstDealer?: Seat;
}): CallBridgeState {
  const config = { ...input.config, players: input.players };
  validateConfig(config);
  return dealRound(
    {
      config,
      seed: input.seed,
      round: 1,
      dealer: input.firstDealer ?? config.players - 1,
      phase: 'calling',
      calls: [],
      tricksWon: [],
      turn: null,
      leader: 0,
      trick: [],
      lastTrick: null,
      played: [],
      tricks: [],
      results: [],
      totals: Array.from({ length: config.players }, () => 0),
    },
    0,
    [],
  );
}

export function callOptions(state: CallBridgeState): number[] {
  const { minCall, players } = state.config;
  const options: number[] = [];
  for (let n = minCall; n <= maxCall(players); n++) options.push(n);
  return options;
}

export function legalActions(state: CallBridgeState, seat: Seat): CallBridgeAction[] {
  switch (state.phase) {
    case 'calling':
      return state.turn === seat
        ? callOptions(state).map((value) => ({ type: 'call', value }))
        : [];
    case 'playing':
      return state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, state.config).map((card) => ({
            type: 'play',
            card,
          }))
        : [];
    case 'roundOver':
      return state.config.rounds === null
        ? [{ type: 'continue' }, { type: 'end' }]
        : [{ type: 'continue' }];
    case 'gameOver':
      return [];
  }
}

export function applyAction(
  state: CallBridgeState,
  seat: Seat,
  action: CallBridgeAction,
): CallBridgeState {
  const n = state.config.players;

  if (action.type === 'call') {
    if (state.phase !== 'calling') throw new Error('Not the calling phase');
    if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to call`);
    if (!callOptions(state).includes(action.value)) {
      throw new Error(`Illegal call ${action.value}`);
    }
    const calls = state.calls.slice();
    calls[seat] = action.value;
    const nextSeat = next(seat, n);
    const everyoneCalled = calls.every((c) => c !== null);
    if (!everyoneCalled) return { ...state, calls, turn: nextSeat };

    const total = (calls as number[]).reduce((a, b) => a + b, 0);
    if (state.config.redealLowCalls && total < minTotalCalls(n)) {
      return dealRound(state, state.dealAttempt + 1, [...state.redeals, 'low-calls']);
    }
    return { ...state, calls, phase: 'playing', turn: state.leader };
  }

  if (action.type === 'play') {
    if (state.phase !== 'playing') throw new Error('Not the playing phase');
    if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to play`);
    const hand = state.hands[seat] ?? [];
    if (!legalPlays(hand, state.trick, state.config).includes(action.card)) {
      throw new Error(`Seat ${seat} may not play ${action.card} now`);
    }

    const hands = state.hands.slice();
    hands[seat] = hand.filter((c) => c !== action.card);
    const trick = [...state.trick, { seat, card: action.card }];
    const played = [...state.played, action.card];

    if (trick.length < n) {
      return { ...state, hands, trick, played, turn: next(seat, n) };
    }

    // Trick complete.
    const winner = (currentWinner(trick) as PlayedCard).seat;
    const tricksWon = state.tricksWon.slice();
    tricksWon[winner] = (tricksWon[winner] ?? 0) + 1;
    const lastTrick = { plays: trick, winner };
    const tricks = [...state.tricks, trick];
    const roundDone = tricksWon.reduce((a, b) => a + b, 0) === tricksPerRound(n);

    if (!roundDone) {
      return {
        ...state,
        hands,
        played,
        tricks,
        tricksWon,
        lastTrick,
        trick: [],
        leader: winner,
        turn: winner,
      };
    }

    // Round complete: score it.
    const calls = state.calls as number[];
    const points = calls.map((call, s) => roundPoints(call, tricksWon[s] ?? 0, state.config));
    const totals = state.totals.map((t, s) => t + (points[s] ?? 0));
    const result: RoundResult = {
      round: state.round,
      dealer: state.dealer,
      calls: calls.slice(),
      tricks: tricksWon,
      points,
    };
    const last = state.config.rounds !== null && state.round >= state.config.rounds;
    return {
      ...state,
      hands,
      played,
      tricks,
      tricksWon,
      lastTrick,
      trick: [],
      turn: null,
      results: [...state.results, result],
      totals,
      phase: last ? 'gameOver' : 'roundOver',
    };
  }

  if (action.type === 'continue') {
    if (state.phase !== 'roundOver') throw new Error('The round is not over');
    return dealRound({ ...state, round: state.round + 1, dealer: next(state.dealer, n) }, 0, []);
  }

  // 'end'
  if (state.phase !== 'roundOver' || state.config.rounds !== null) {
    throw new Error('The game can only be ended early between rounds of an open-ended game');
  }
  return { ...state, phase: 'gameOver' };
}

export function getPlayerView(state: CallBridgeState, seat: Seat): CallBridgeView {
  const announce = state.config.sideOffAnnouncement;
  return {
    config: state.config,
    seat,
    round: state.round,
    dealer: state.dealer,
    phase: state.phase,
    redeals: state.redeals,
    hand: state.hands[seat] ?? [],
    handCounts: state.hands.map((h) => h.length),
    sideOff: state.sideOff.map((off, s) => (announce || s === seat ? off : null)),
    calls: state.calls,
    tricksWon: state.tricksWon,
    turn: state.turn,
    leader: state.leader,
    trick: state.trick,
    lastTrick: state.lastTrick,
    played: state.played,
    tricks: state.tricks,
    results: state.results,
    totals: state.totals,
    legal:
      state.phase === 'playing' && state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, state.config)
        : [],
    callOptions: state.phase === 'calling' && state.turn === seat ? callOptions(state) : [],
  };
}

/** Seats with the highest total (more than one on a tie). */
export function winners(state: Pick<CallBridgeState, 'totals'>): Seat[] {
  const best = Math.max(...state.totals);
  return state.totals.flatMap((t, s) => (t === best ? [s] : []));
}

export const callBridge = defineGame<
  CallBridgeState,
  CallBridgeAction,
  CallBridgeConfig,
  CallBridgeView
>({
  meta: {
    id: 'call-bridge',
    name: 'Call Bridge',
    minPlayers: 3,
    maxPlayers: 8,
    tagline: 'Call your tricks and make them. Spades are always trump.',
  },
  defaultConfig: {
    players: 4,
    rounds: 5,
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
  setup: ({ players, config, seed }) => setupCallBridge({ players, config, seed }),
  currentSeat: (state) => state.turn,
  legalActions,
  applyAction,
  getPlayerView,
  isGameOver: (state) => state.phase === 'gameOver',
  scores: (state) => state.totals.map((t) => t / 10),
});
