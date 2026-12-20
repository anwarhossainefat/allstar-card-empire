/**
 * Hearts: the full game as a pure state machine.
 *
 * Seats 0..n-1 in playing order. Each round: deal, everyone passes cards at the
 * same time (unless it's a no-pass round), then the holder of the lowest club
 * leads and thirteen-ish tricks are played. Points are bad.
 */
import { createRng, defineGame, shuffle, type CardId, type Seat } from '@ace/engine-core';
import {
  DEFAULT_HEARTS_CONFIG,
  cardsEach,
  deckFor,
  firstLeadCard,
  passDirectionFor,
  passTarget,
  roundPoints,
  validateHeartsConfig,
  type HeartsConfig,
  type PassDirection,
} from './config';
import {
  cardPoints,
  currentWinner,
  decideWinner,
  legalPlays,
  scoreRound,
  suitOf,
  type PlayContext,
  type PlayedCard,
} from './rules';

export type HeartsPhase = 'passing' | 'playing' | 'roundOver' | 'gameOver';

export type HeartsAction =
  { type: 'pass'; cards: CardId[] } | { type: 'play'; card: CardId } | { type: 'continue' };

export interface HeartsRoundResult {
  round: number;
  dealer: Seat;
  passDirection: PassDirection;
  /** Points each player took in tricks. */
  taken: number[];
  /** Who shot the moon, if anyone. */
  moon: Seat | null;
  /** Points added to each score (after any moon). */
  points: number[];
  /** Scores after this round. */
  scores: number[];
}

export interface HeartsState {
  config: HeartsConfig;
  seed: string;
  round: number;
  dealer: Seat;
  phase: HeartsPhase;
  passDirection: PassDirection;
  hands: CardId[][];
  /** Cards each player chose to pass (null until they choose). */
  passes: (CardId[] | null)[];
  /** Cards each player received in the pass this round. */
  received: CardId[][];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  played: CardId[];
  tricks: PlayedCard[][];
  heartsBroken: boolean;
  /** Points taken in tricks so far this round. */
  taken: number[];
  results: HeartsRoundResult[];
  scores: number[];
  winner: Seat | null;
}

export interface HeartsView {
  config: HeartsConfig;
  seat: Seat;
  round: number;
  dealer: Seat;
  phase: HeartsPhase;
  passDirection: PassDirection;
  /** Who your cards go to this round (null in a no-pass round). */
  passTo: Seat | null;
  /** Who passes cards to you. */
  passFrom: Seat | null;
  /** Who has chosen their cards to pass. */
  passed: boolean[];
  /** The cards you chose to pass (null until you choose). */
  myPass: CardId[] | null;
  /** The cards you received this round. */
  received: CardId[];
  hand: CardId[];
  handCounts: number[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  played: CardId[];
  tricks: PlayedCard[][];
  heartsBroken: boolean;
  taken: number[];
  results: HeartsRoundResult[];
  scores: number[];
  winner: Seat | null;
  /** All the points in a round: 26, or 25 when the 2♥ is out. */
  roundMax: number;
  firstLead: CardId;
  legal: CardId[];
}

const next = (seat: Seat, players: number): Seat => (seat + 1) % players;

function playContext(state: HeartsState): PlayContext {
  return {
    firstTrick: state.tricks.length === 0,
    heartsBroken: state.heartsBroken,
    firstLead: firstLeadCard(state.config.players),
  };
}

/** The player holding the lowest club leads the first trick. */
function startPlay(state: HeartsState): HeartsState {
  const lead = firstLeadCard(state.config.players);
  const leader = state.hands.findIndex((h) => h.includes(lead));
  return { ...state, phase: 'playing', leader, turn: leader };
}

function dealRound(state: Omit<HeartsState, 'hands'>): HeartsState {
  const n = state.config.players;
  const rng = createRng(`${state.seed}/round-${state.round}`);
  const deck = shuffle(deckFor(n), rng);
  const each = cardsEach(n);
  const hands: CardId[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < each * n; i++) (hands[i % n] as CardId[]).push(deck[i] as CardId);
  const passDirection = passDirectionFor(state.config, state.round);
  const dealt: HeartsState = {
    ...state,
    phase: 'passing',
    passDirection,
    hands,
    passes: Array.from({ length: n }, () => null),
    received: Array.from({ length: n }, () => []),
    turn: null,
    leader: 0,
    trick: [],
    lastTrick: null,
    played: [],
    tricks: [],
    heartsBroken: false,
    taken: Array.from({ length: n }, () => 0),
  };
  return passDirection === 'none' ? startPlay(dealt) : dealt;
}

export function setupHearts(input: {
  config?: HeartsConfig;
  seed: string;
  /** Who deals first. Defaults to the last seat. */
  firstDealer?: Seat;
}): HeartsState {
  const config = input.config ?? DEFAULT_HEARTS_CONFIG;
  validateHeartsConfig(config);
  const n = config.players;
  return dealRound({
    config,
    seed: input.seed,
    round: 1,
    dealer: input.firstDealer ?? n - 1,
    phase: 'passing',
    passDirection: 'none',
    passes: [],
    received: [],
    turn: null,
    leader: 0,
    trick: [],
    lastTrick: null,
    played: [],
    tricks: [],
    heartsBroken: false,
    taken: [],
    results: [],
    scores: Array.from({ length: n }, () => 0),
    winner: null,
  });
}

/** Seats that still need to act right now (several at once while passing). */
export function waitingSeats(state: HeartsState): Seat[] {
  if (state.phase === 'passing') {
    return state.passes.flatMap((p, seat) => (p === null ? [seat] : []));
  }
  if (state.phase === 'playing' && state.turn !== null) return [state.turn];
  return [];
}

export function legalActions(state: HeartsState, seat: Seat): HeartsAction[] {
  switch (state.phase) {
    case 'passing':
      // Too many combinations to list; any `passCount` cards from your hand will do.
      return [];
    case 'playing':
      return state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, playContext(state)).map((card) => ({
            type: 'play',
            card,
          }))
        : [];
    case 'roundOver':
      return [{ type: 'continue' }];
    case 'gameOver':
      return [];
  }
}

function applyPass(state: HeartsState, seat: Seat, cards: readonly CardId[]): HeartsState {
  if (state.phase !== 'passing') throw new Error('Not the passing phase');
  if (seat < 0 || seat >= state.config.players) throw new Error('No such seat');
  if (state.passes[seat] !== null) throw new Error(`Seat ${seat} has already passed`);
  const hand = state.hands[seat] ?? [];
  const unique = new Set(cards);
  if (cards.length !== state.config.passCount || unique.size !== cards.length) {
    throw new Error(`Pass exactly ${state.config.passCount} different cards`);
  }
  if (!cards.every((c) => hand.includes(c))) throw new Error('You can only pass your own cards');

  const passes = state.passes.slice();
  passes[seat] = cards.slice();
  if (passes.some((p) => p === null)) return { ...state, passes };

  // Everyone has chosen: swap the cards.
  const n = state.config.players;
  const hands = state.hands.map((h, s) => h.filter((c) => !(passes[s] as CardId[]).includes(c)));
  const received: CardId[][] = Array.from({ length: n }, () => []);
  for (let s = 0; s < n; s++) {
    const to = passTarget(s, state.passDirection, n) as Seat;
    received[to] = (passes[s] as CardId[]).slice();
    (hands[to] as CardId[]).push(...(passes[s] as CardId[]));
  }
  return startPlay({ ...state, passes, hands, received });
}

function applyPlay(state: HeartsState, seat: Seat, card: CardId): HeartsState {
  if (state.phase !== 'playing') throw new Error('Not the playing phase');
  if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to play`);
  const hand = state.hands[seat] ?? [];
  if (!legalPlays(hand, state.trick, playContext(state)).includes(card)) {
    throw new Error(`Seat ${seat} may not play ${card} now`);
  }
  const n = state.config.players;
  const hands = state.hands.slice();
  hands[seat] = hand.filter((c) => c !== card);
  const trick = [...state.trick, { seat, card }];
  const played = [...state.played, card];
  const heartsBroken = state.heartsBroken || suitOf(card) === 'H';

  if (trick.length < n) {
    return { ...state, hands, trick, played, heartsBroken, turn: next(seat, n) };
  }

  const winner = (currentWinner(trick) as PlayedCard).seat;
  const taken = state.taken.slice();
  taken[winner] = (taken[winner] ?? 0) + trick.reduce((sum, p) => sum + cardPoints(p.card), 0);
  const lastTrick = { plays: trick, winner };
  const tricks = [...state.tricks, trick];
  const base = { ...state, hands, played, tricks, taken, lastTrick, heartsBroken, trick: [] };

  if ((hands[winner] ?? []).length > 0) return { ...base, leader: winner, turn: winner };

  // Round complete.
  const max = roundPoints(n);
  const { points, moon } = scoreRound(taken, max);
  const scores = state.scores.map((s, i) => s + (points[i] ?? 0));
  const result: HeartsRoundResult = {
    round: state.round,
    dealer: state.dealer,
    passDirection: state.passDirection,
    taken,
    moon,
    points,
    scores,
  };
  const gameWinner = decideWinner(scores, state.config.target);
  return {
    ...base,
    turn: null,
    results: [...state.results, result],
    scores,
    winner: gameWinner,
    phase: gameWinner === null ? 'roundOver' : 'gameOver',
  };
}

export function applyAction(state: HeartsState, seat: Seat, action: HeartsAction): HeartsState {
  switch (action.type) {
    case 'pass':
      return applyPass(state, seat, action.cards);
    case 'play':
      return applyPlay(state, seat, action.card);
    case 'continue':
      if (state.phase !== 'roundOver') throw new Error('The round is not over');
      return dealRound({
        ...state,
        round: state.round + 1,
        dealer: next(state.dealer, state.config.players),
      });
  }
}

export function getPlayerView(state: HeartsState, seat: Seat): HeartsView {
  const n = state.config.players;
  const seated = seat >= 0 && seat < n;
  const passTo = seated ? passTarget(seat, state.passDirection, n) : null;
  const passFrom =
    seated && passTo !== null
      ? (Array.from({ length: n }, (_, s) => s).find(
          (s) => passTarget(s, state.passDirection, n) === seat,
        ) ?? null)
      : null;
  return {
    config: state.config,
    seat,
    round: state.round,
    dealer: state.dealer,
    phase: state.phase,
    passDirection: state.passDirection,
    passTo,
    passFrom,
    passed: state.passes.map((p) => p !== null),
    myPass: seated ? (state.passes[seat] ?? null) : null,
    received: seated ? (state.received[seat] ?? []) : [],
    hand: seated ? (state.hands[seat] ?? []) : [],
    handCounts: state.hands.map((h) => h.length),
    turn: state.turn,
    leader: state.leader,
    trick: state.trick,
    lastTrick: state.lastTrick,
    played: state.played,
    tricks: state.tricks,
    heartsBroken: state.heartsBroken,
    taken: state.taken,
    results: state.results,
    scores: state.scores,
    winner: state.winner,
    roundMax: roundPoints(n),
    firstLead: firstLeadCard(n),
    legal:
      state.phase === 'playing' && state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, playContext(state))
        : [],
  };
}

export const hearts = defineGame<HeartsState, HeartsAction, HeartsConfig, HeartsView>({
  meta: {
    id: 'hearts',
    name: 'Hearts',
    minPlayers: 3,
    maxPlayers: 8,
    tagline: 'Dodge the hearts and the queen of spades. Lowest score wins.',
  },
  defaultConfig: DEFAULT_HEARTS_CONFIG,
  setup: ({ config, seed }) => setupHearts({ config, seed }),
  currentSeat: (state) => state.turn,
  legalActions,
  applyAction,
  getPlayerView,
  isGameOver: (state) => state.phase === 'gameOver',
  scores: (state) => state.scores.map((s) => -s),
});
