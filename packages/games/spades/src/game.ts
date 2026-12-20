/**
 * Spades: the full game as a pure state machine.
 *
 * Seats 0..3 in playing order; partners sit opposite (0 & 2, 1 & 3).
 * The player after the dealer bids first and leads the first trick.
 */
import {
  cardId,
  createRng,
  deal,
  defineGame,
  parseCard,
  shuffle,
  standardDeck,
  type CardId,
  type Seat,
} from '@ace/engine-core';
import {
  DEFAULT_SPADES_CONFIG,
  SPADES_PLAYERS,
  TRICKS_PER_ROUND,
  validateSpadesConfig,
  type SpadesConfig,
  type Team,
} from './config';
import {
  currentWinner,
  decideWinner,
  legalPlays,
  scoreTeam,
  type PlayedCard,
  type TeamRound,
} from './rules';

export type SpadesPhase = 'bidding' | 'playing' | 'roundOver' | 'gameOver';

/** A bid of 0 means Nil. */
export type SpadesAction =
  { type: 'bid'; value: number } | { type: 'play'; card: CardId } | { type: 'continue' };

export interface SpadesRoundResult {
  round: number;
  dealer: Seat;
  bids: number[];
  tricks: number[];
  teams: [TeamRound, TeamRound];
}

export interface SpadesState {
  config: SpadesConfig;
  seed: string;
  round: number;
  dealer: Seat;
  phase: SpadesPhase;
  hands: CardId[][];
  bids: (number | null)[];
  tricksWon: number[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  played: CardId[];
  tricks: PlayedCard[][];
  spadesBroken: boolean;
  results: SpadesRoundResult[];
  /** Team scores and bags: [seats 0 & 2, seats 1 & 3]. */
  scores: [number, number];
  bags: [number, number];
  winner: Team | null;
}

export interface SpadesView {
  config: SpadesConfig;
  seat: Seat;
  round: number;
  dealer: Seat;
  phase: SpadesPhase;
  hand: CardId[];
  handCounts: number[];
  bids: (number | null)[];
  tricksWon: number[];
  turn: Seat | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: { plays: PlayedCard[]; winner: Seat } | null;
  played: CardId[];
  tricks: PlayedCard[][];
  spadesBroken: boolean;
  results: SpadesRoundResult[];
  scores: [number, number];
  bags: [number, number];
  winner: Team | null;
  legal: CardId[];
  /** Bids you may make right now (0 = Nil); empty if it's not your turn to bid. */
  bidOptions: number[];
}

const next = (seat: Seat): Seat => (seat + 1) % SPADES_PLAYERS;

function dealRound(state: Omit<SpadesState, 'hands'>): SpadesState {
  const rng = createRng(`${state.seed}/round-${state.round}`);
  const { hands } = deal(shuffle(standardDeck(), rng), SPADES_PLAYERS);
  const first = next(state.dealer);
  return {
    ...state,
    phase: 'bidding',
    hands: hands.map((h) => h.map(cardId)),
    bids: [null, null, null, null],
    tricksWon: [0, 0, 0, 0],
    turn: first,
    leader: first,
    trick: [],
    lastTrick: null,
    played: [],
    tricks: [],
    spadesBroken: false,
  };
}

export function setupSpades(input: {
  config?: SpadesConfig;
  seed: string;
  /** Who deals first. Defaults to seat 3, so seat 0 bids and leads first. */
  firstDealer?: Seat;
}): SpadesState {
  const config = input.config ?? DEFAULT_SPADES_CONFIG;
  validateSpadesConfig(config);
  return dealRound({
    config,
    seed: input.seed,
    round: 1,
    dealer: input.firstDealer ?? SPADES_PLAYERS - 1,
    phase: 'bidding',
    bids: [],
    tricksWon: [],
    turn: null,
    leader: 0,
    trick: [],
    lastTrick: null,
    played: [],
    tricks: [],
    spadesBroken: false,
    results: [],
    scores: [0, 0],
    bags: [0, 0],
    winner: null,
  });
}

export function bidOptions(config: SpadesConfig): number[] {
  const options: number[] = [];
  for (let n = config.nil ? 0 : 1; n <= TRICKS_PER_ROUND; n++) options.push(n);
  return options;
}

export function legalActions(state: SpadesState, seat: Seat): SpadesAction[] {
  switch (state.phase) {
    case 'bidding':
      return state.turn === seat
        ? bidOptions(state.config).map((value) => ({ type: 'bid', value }))
        : [];
    case 'playing':
      return state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, state.spadesBroken).map((card) => ({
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

export function applyAction(state: SpadesState, seat: Seat, action: SpadesAction): SpadesState {
  if (action.type === 'bid') {
    if (state.phase !== 'bidding') throw new Error('Not the bidding phase');
    if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to bid`);
    if (!bidOptions(state.config).includes(action.value)) {
      throw new Error(`Illegal bid ${action.value}`);
    }
    const bids = state.bids.slice();
    bids[seat] = action.value;
    if (bids.some((b) => b === null)) return { ...state, bids, turn: next(seat) };
    return { ...state, bids, phase: 'playing', turn: state.leader };
  }

  if (action.type === 'play') {
    if (state.phase !== 'playing') throw new Error('Not the playing phase');
    if (state.turn !== seat) throw new Error(`Not seat ${seat}'s turn to play`);
    const hand = state.hands[seat] ?? [];
    if (!legalPlays(hand, state.trick, state.spadesBroken).includes(action.card)) {
      throw new Error(`Seat ${seat} may not play ${action.card} now`);
    }
    const hands = state.hands.slice();
    hands[seat] = hand.filter((c) => c !== action.card);
    const trick = [...state.trick, { seat, card: action.card }];
    const played = [...state.played, action.card];
    const spadesBroken = state.spadesBroken || parseCard(action.card).suit === 'S';

    if (trick.length < SPADES_PLAYERS) {
      return { ...state, hands, trick, played, spadesBroken, turn: next(seat) };
    }

    const winner = (currentWinner(trick) as PlayedCard).seat;
    const tricksWon = state.tricksWon.slice();
    tricksWon[winner] = (tricksWon[winner] ?? 0) + 1;
    const lastTrick = { plays: trick, winner };
    const tricks = [...state.tricks, trick];
    const base = { ...state, hands, played, tricks, tricksWon, lastTrick, spadesBroken, trick: [] };

    if (tricks.length < TRICKS_PER_ROUND) return { ...base, leader: winner, turn: winner };

    // Round complete: score both teams.
    const bids = state.bids as number[];
    const teams: [TeamRound, TeamRound] = [
      scoreTeam(0, bids, tricksWon, state.scores[0], state.bags[0], state.config),
      scoreTeam(1, bids, tricksWon, state.scores[1], state.bags[1], state.config),
    ];
    const scores: [number, number] = [teams[0].score, teams[1].score];
    const bags: [number, number] = [teams[0].bags, teams[1].bags];
    const result: SpadesRoundResult = {
      round: state.round,
      dealer: state.dealer,
      bids: bids.slice(),
      tricks: tricksWon,
      teams,
    };
    const gameWinner = decideWinner(scores, state.config);
    return {
      ...base,
      turn: null,
      results: [...state.results, result],
      scores,
      bags,
      winner: gameWinner,
      phase: gameWinner === null ? 'roundOver' : 'gameOver',
    };
  }

  // 'continue'
  if (state.phase !== 'roundOver') throw new Error('The round is not over');
  return dealRound({ ...state, round: state.round + 1, dealer: next(state.dealer) });
}

export function getPlayerView(state: SpadesState, seat: Seat): SpadesView {
  return {
    config: state.config,
    seat,
    round: state.round,
    dealer: state.dealer,
    phase: state.phase,
    hand: state.hands[seat] ?? [],
    handCounts: state.hands.map((h) => h.length),
    bids: state.bids,
    tricksWon: state.tricksWon,
    turn: state.turn,
    leader: state.leader,
    trick: state.trick,
    lastTrick: state.lastTrick,
    played: state.played,
    tricks: state.tricks,
    spadesBroken: state.spadesBroken,
    results: state.results,
    scores: state.scores,
    bags: state.bags,
    winner: state.winner,
    legal:
      state.phase === 'playing' && state.turn === seat
        ? legalPlays(state.hands[seat] ?? [], state.trick, state.spadesBroken)
        : [],
    bidOptions: state.phase === 'bidding' && state.turn === seat ? bidOptions(state.config) : [],
  };
}

export const spades = defineGame<SpadesState, SpadesAction, SpadesConfig, SpadesView>({
  meta: {
    id: 'spades',
    name: 'Spades',
    minPlayers: 4,
    maxPlayers: 4,
    tagline: 'Partners bid together. Spades are trump. First team to 500 wins.',
  },
  defaultConfig: DEFAULT_SPADES_CONFIG,
  setup: ({ config, seed }) => setupSpades({ config, seed }),
  currentSeat: (state) => state.turn,
  legalActions,
  applyAction,
  getPlayerView,
  isGameOver: (state) => state.phase === 'gameOver',
  scores: (state) => [0, 1, 2, 3].map((s) => state.scores[s % 2] as number),
});
