import { describe, expect, it } from 'vitest';
import { DEFAULT_HEARTS_CONFIG } from '@ace/hearts';
import {
  BANGLADESHI_CONFIG,
  INTERNATIONAL_CONFIG,
  chooseAction,
  getPlayerView,
  waitingSeats,
  type TwentyNineState,
} from '@ace/twenty-nine';
import type { ClientMessage } from '@ace/protocol';
import {
  createRoom,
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
  handleMessage(room, who, msg, now, () => 'seed-29');

function lobby(): RoomState {
  let room = createRoom('TWENTY', HOST, T0, BANGLADESHI_CONFIG);
  room = join(room, HOST, 'Anwar', T0);
  room = join(room, FRIEND, 'Nadia', T0);
  return room;
}

describe('29 rooms', () => {
  it('have four seats, 29 rules, and refuse other games’ rules', () => {
    const room = lobby();
    expect(room.kind).toBe('twenty-nine');
    expect(room.seats).toHaveLength(4);
    expect(viewFor(room, HOST, T0).kind).toBe('twenty-nine');
    expect(() => send(room, HOST, { type: 'setConfig', config: DEFAULT_HEARTS_CONFIG })).toThrow(
      'different game',
    );
    const changed = send(room, HOST, {
      type: 'setConfig',
      config: { ...BANGLADESHI_CONFIG, minBid: 15 },
    });
    expect(changed.config).toMatchObject({ minBid: 15 });
  });

  it('views keep the other hands and the trump secret', () => {
    const room = send(lobby(), HOST, { type: 'start' });
    const game = room.game as TwentyNineState;
    const view = viewFor(room, FRIEND, T0);
    if (view.kind !== 'twenty-nine' || !view.game) throw new Error('expected a 29 game');
    expect(view.game.hand).toEqual(game.hands[1]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(game.stock[0]));
  });

  it.each([
    ['Bangladeshi', BANGLADESHI_CONFIG],
    ['International', INTERNATIONAL_CONFIG],
    ['Joker and reverse', { ...BANGLADESHI_CONFIG, joker: true, reverse: true }],
  ])('plays a whole %s game with two people and two computer players', (_name, config) => {
    let room = send(lobby(), HOST, { type: 'setConfig', config });
    expect(room.config).toEqual(config);
    room = send(room, HOST, { type: 'start' });
    expect((room.game as TwentyNineState).config).toEqual(config);
    let now = T0;
    for (let guard = 0; guard < 60000 && viewFor(room, HOST, now).phase !== 'finished'; guard++) {
      const game = room.game as TwentyNineState;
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
    if (end.kind !== 'twenty-nine') throw new Error('expected 29');
    expect(end.game?.winner).not.toBeNull();
  });
});
