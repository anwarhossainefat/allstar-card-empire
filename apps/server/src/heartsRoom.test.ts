import { describe, expect, it } from 'vitest';
import { DEFAULT_SPADES_CONFIG } from '@ace/spades';
import {
  DEFAULT_HEARTS_CONFIG,
  chooseAction,
  getPlayerView,
  waitingSeats,
  type HeartsState,
} from '@ace/hearts';
import type { ClientMessage } from '@ace/protocol';
import {
  TIMING,
  autoMoveDue,
  createRoom,
  dealTime,
  handleMessage,
  join,
  nextWake,
  tick,
  viewFor,
  type RoomState,
} from './roomLogic';

const HOST = 'a'.repeat(32);
const FRIEND = 'b'.repeat(32);
const T0 = 1_000_000;
const send = (room: RoomState, who: string, msg: ClientMessage, now = T0) =>
  handleMessage(room, who, msg, now, () => 'seed-1');

function heartsLobby(players = 4): RoomState {
  let room = createRoom('HEART2', HOST, T0, { ...DEFAULT_HEARTS_CONFIG, players });
  room = join(room, HOST, 'Anwar', T0);
  room = join(room, FRIEND, 'Nadia', T0);
  return room;
}

/** Moves the clock forward until something happens, running computer players. */
function runUntil(room: RoomState, now: number, done: (r: RoomState) => boolean) {
  for (let guard = 0; guard < 200 && !done(room); guard++) {
    now = Math.max(now + 1, nextWake(room) ?? now + 1);
    room = tick(room, now).room;
  }
  return { room, now };
}

describe('Hearts rooms', () => {
  it('have the chosen number of seats and Hearts rules', () => {
    const room = heartsLobby(5);
    expect(room.kind).toBe('hearts');
    expect(room.seats).toHaveLength(5);
    const view = viewFor(room, HOST, T0);
    expect(view.kind).toBe('hearts');
  });

  it('the host can change the table size and passing, but not to other games', () => {
    let room = heartsLobby();
    room = send(room, HOST, {
      type: 'setConfig',
      config: { players: 6, target: 200, passCount: 2, passCycle: 'left-right' },
    });
    expect(room.seats).toHaveLength(6);
    expect(() => send(room, HOST, { type: 'setConfig', config: DEFAULT_SPADES_CONFIG })).toThrow(
      'different game',
    );
    expect(() =>
      send(room, HOST, { type: 'setConfig', config: { ...DEFAULT_HEARTS_CONFIG, players: 7 } }),
    ).toThrow('3 to 6');
  });

  it('everyone passes at the same time; computer players pass after the deal', () => {
    let room = send(heartsLobby(), HOST, { type: 'start' });
    const game = room.game as HeartsState;
    expect(game.phase).toBe('passing');
    const dealDone = T0 + dealTime(room, game);
    // Both bots are due together, right after the deal.
    expect(autoMoveDue(room)?.at).toBe(dealDone + TIMING.botCall);
    ({ room } = runUntil(room, T0, (r) => waitingSeats(r.game as HeartsState).length === 2));
    expect(waitingSeats(room.game as HeartsState)).toEqual([0, 1]);
    // No timer: the humans are not played for.
    expect(autoMoveDue(room)).toBeNull();
    const pass = (who: string, seat: number) => {
      const view = getPlayerView(room.game as HeartsState, seat);
      room = send(room, who, { type: 'action', action: chooseAction(view)! }, dealDone + 5000);
    };
    pass(FRIEND, 1);
    expect(viewFor(room, HOST, dealDone + 5000).game).toMatchObject({
      passed: [false, true, true, true],
    });
    expect(() => pass(FRIEND, 1)).toThrow();
    pass(HOST, 0);
    const after = room.game as HeartsState;
    expect(after.phase).toBe('playing');
    expect(after.received[0]).toHaveLength(3);
  });

  it('with a turn timer, a player who does not pass in time is passed for', () => {
    let room = heartsLobby();
    room = send(room, HOST, {
      type: 'setOptions',
      options: { turnSeconds: 20, botLevel: 'normal' },
    });
    room = send(room, HOST, { type: 'start' });
    const dealDone = T0 + dealTime(room, room.game as HeartsState);
    // Friend passes early: the clock for the host does not restart.
    ({ room } = runUntil(room, T0, (r) => waitingSeats(r.game as HeartsState).length === 2));
    const view = getPlayerView(room.game as HeartsState, 1);
    room = send(room, FRIEND, { type: 'action', action: chooseAction(view)! }, dealDone + 3000);
    expect(viewFor(room, HOST, dealDone + 3000).turnRemainingMs).toBe(17_000);
    expect(autoMoveDue(room)).toEqual({ seat: 0, at: dealDone + 20_000 });
    room = tick(room, dealDone + 20_000).room;
    expect((room.game as HeartsState).phase).toBe('playing');
  });

  it('plays a whole game to the end', () => {
    let room = send(heartsLobby(3), HOST, {
      type: 'setConfig',
      config: { ...DEFAULT_HEARTS_CONFIG, players: 3, target: 50 },
    });
    room = send(room, HOST, { type: 'start' });
    let now = T0;
    for (let guard = 0; guard < 20000 && viewFor(room, HOST, now).phase !== 'finished'; guard++) {
      const game = room.game as HeartsState;
      if (game.phase === 'roundOver' && room.holdUntil === null) {
        room = send(room, FRIEND, { type: 'action', action: { type: 'continue' } }, now);
        continue;
      }
      const human = waitingSeats(game).find((s) => room.seats[s] !== null);
      if (human !== undefined && room.holdUntil === null) {
        const action = chooseAction(getPlayerView(game, human))!;
        room = send(room, room.seats[human]!, { type: 'action', action }, now);
        continue;
      }
      now = Math.max(now + 1, nextWake(room) ?? now + 1);
      room = tick(room, now).room;
    }
    const end = viewFor(room, HOST, now);
    expect(end.phase).toBe('finished');
    if (end.kind !== 'hearts') throw new Error('expected Hearts');
    expect(end.game?.winner).not.toBeNull();
    expect(end.seats[2]?.kind).toBe('bot');
  });
});
