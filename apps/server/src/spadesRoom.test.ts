import { describe, expect, it } from 'vitest';
import { makeConfig } from '@ace/call-bridge';
import { DEFAULT_SPADES_CONFIG, chooseAction, getPlayerView, type SpadesState } from '@ace/spades';
import type { ClientMessage } from '@ace/protocol';
import {
  createRoom,
  handleMessage,
  join,
  nextWake,
  tick,
  upgradeRoom,
  viewFor,
  type RoomState,
} from './roomLogic';

const HOST = 'a'.repeat(32);
const FRIEND = 'b'.repeat(32);
const OTHER = 'c'.repeat(32);
const T0 = 1_000_000;
const send = (room: RoomState, who: string, msg: ClientMessage, now = T0) =>
  handleMessage(room, who, msg, now, () => 'seed-1');

function spadesLobby(): RoomState {
  let room = createRoom('SPADE2', HOST, T0, DEFAULT_SPADES_CONFIG);
  room = join(room, HOST, 'Anwar', T0);
  room = join(room, FRIEND, 'Nadia', T0);
  room = join(room, OTHER, 'Rahim', T0);
  return room;
}

describe('Spades rooms', () => {
  it('have four seats and show Spades rules and views', () => {
    const room = spadesLobby();
    expect(room.kind).toBe('spades');
    expect(room.seats).toEqual([HOST, FRIEND, OTHER, null]);
    const view = viewFor(room, HOST, T0);
    expect(view.kind).toBe('spades');
    expect(view.config).toEqual(DEFAULT_SPADES_CONFIG);
  });

  it('the host picks teams by swapping seats; others cannot', () => {
    let room = spadesLobby();
    // Put Nadia opposite the host (seat 2): host & Nadia are partners.
    room = send(room, HOST, { type: 'swapSeats', a: 1, b: 2 });
    expect(room.seats).toEqual([HOST, OTHER, FRIEND, null]);
    expect(() => send(room, FRIEND, { type: 'swapSeats', a: 0, b: 1 })).toThrow('Only the host');
    // Swapping with an empty seat moves the player.
    room = send(room, HOST, { type: 'swapSeats', a: 1, b: 3 });
    expect(room.seats).toEqual([HOST, null, FRIEND, OTHER]);
  });

  it('shuffle keeps everyone seated, just in new places', () => {
    const room = send(spadesLobby(), HOST, { type: 'shuffleSeats' });
    expect([...room.seats].sort()).toEqual([HOST, FRIEND, OTHER, null].sort());
    expect(() => send(spadesLobby(), OTHER, { type: 'shuffleSeats' })).toThrow('Only the host');
  });

  it('refuses Call Bridge rules', () => {
    expect(() =>
      send(spadesLobby(), HOST, { type: 'setConfig', config: makeConfig('bangladesh', 4, 5) }),
    ).toThrow('different game');
  });

  it('plays a whole game: humans act like bots, empty seat is a computer player', () => {
    let room = send(spadesLobby(), HOST, { type: 'start' });
    let now = T0;
    for (let guard = 0; guard < 20000 && viewFor(room, HOST, now).phase !== 'finished'; guard++) {
      const game = room.game as SpadesState;
      if (game.phase === 'roundOver' && room.holdUntil === null) {
        room = send(room, FRIEND, { type: 'action', action: { type: 'continue' } }, now);
        continue;
      }
      const turn = game.turn;
      const id = turn === null ? null : room.seats[turn];
      if (id && room.holdUntil === null) {
        const action = chooseAction(getPlayerView(game, turn!))!;
        room = send(room, id, { type: 'action', action }, now);
        continue;
      }
      now = Math.max(now + 1, nextWake(room) ?? now + 1);
      room = tick(room, now).room;
    }
    const end = viewFor(room, HOST, now);
    expect(end.phase).toBe('finished');
    if (end.kind !== 'spades') throw new Error('expected Spades');
    expect(end.game?.winner === 0 || end.game?.winner === 1).toBe(true);
    expect(end.seats[3]?.kind).toBe('bot');
  });

  it('old saved rooms are treated as Call Bridge', () => {
    const old = createRoom('OLD123', HOST, T0);
    delete old.kind;
    expect(upgradeRoom(old).kind).toBe('call-bridge');
  });
});
