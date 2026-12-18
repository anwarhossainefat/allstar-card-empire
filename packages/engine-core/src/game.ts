/**
 * The game plugin contract.
 *
 * Every game in ACE (Call Bridge, Spades, Hearts, 29, ...) implements this one
 * interface. Because of that, the server, the lobby, the table UI and the AI bots
 * can work with ANY game without special code for each one.
 *
 * Rules to follow when implementing a game:
 * - Functions must be PURE: same input -> same output, no network, no Math.random().
 *   Use the seed passed to `setup` for all randomness.
 * - Never mutate the state you are given; return a new state.
 * - `getPlayerView` must hide everything that player is not allowed to see.
 */

/** Seat number around the table: 0, 1, 2, ... (clockwise). */
export type Seat = number;

export interface GameMeta {
  /** URL-safe id, e.g. "call-bridge". */
  id: string;
  /** Display name, e.g. "Call Bridge". */
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /** One-line description for the lobby. */
  tagline: string;
}

export interface GameDefinition<State, Action, Config, View> {
  meta: GameMeta;

  /** Default rule settings. Rooms can override any of these. */
  defaultConfig: Config;

  /** Creates the starting state for a new game. */
  setup(input: { players: number; config: Config; seed: string }): State;

  /** Whose turn it is (or null if nobody can act, e.g. the game is over). */
  currentSeat(state: State): Seat | null;

  /** Every move `seat` may make right now. Empty if it's not their turn. */
  legalActions(state: State, seat: Seat): Action[];

  /**
   * Applies a move and returns the next state.
   * Must throw if the move is illegal (the server relies on this to stop cheating).
   */
  applyAction(state: State, seat: Seat, action: Action): State;

  /** What `seat` is allowed to see. Other players' hands must be hidden. */
  getPlayerView(state: State, seat: Seat): View;

  isGameOver(state: State): boolean;

  /** Final (or running) score per seat. */
  scores(state: State): number[];
}

/** Helper so a game file gets full type-checking: `export default defineGame({...})`. */
export function defineGame<State, Action, Config, View>(
  game: GameDefinition<State, Action, Config, View>,
): GameDefinition<State, Action, Config, View> {
  return game;
}
