import { describe, expect, it } from 'vitest';
import { DEFAULT_HEARTS_CONFIG } from '@ace/hearts';
import {
  DEFAULT_JUDGEMENT_CONFIG,
  chooseAction,
  getPlayerView,
  waitingSeats,
  type JudgementState,
} from '@ace/judgement';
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
  handleMessage(room, who, msg, now, () => 'seed-j');

function lobby(players = 5): RoomState {
  let room = createRoom('JUDGE2', HOST, T0, { ...DEFAULT_JUDGEMENT_CONFIG, players });
  room = join(room, HOST, 'Anwar', T0);
  room = join(room, FRIEND, 'Nadia', T0);
  return room;
}

describe('Judgement rooms', () => {
  it('have the chosen number of seats, Judgement rules, and refuse other games’ rules', () => {
    const room = lobby(5);
    expect(room.kind).toBe('judgement');
    expect(room.seats).toHaveLength(5);
    expect(() => send(room, HOST, { type: 'setConfig', config: DEFAULT_HEARTS_CONFIG })).toThrow(
      'different game',
    );
    const changed = send(room, HOST, {
      type: 'setConfig',
      config: { ...DEFAULT_JUDGEMENT_CONFIG, players: 3, startCards: 10 },
    });
    expect(changed.seats).toHaveLength(3);
  });

  it('views keep the other hands secret', () => {
    const room = send(lobby(), HOST, { type: 'start' });
    const game = room.game as JudgementState;
    const view = viewFor(room, FRIEND, T0);
    if (view.kind !== 'judgement' || !view.game) throw new Error('expected a Judgement game');
    expect(view.game.hand).toEqual(game.hands[1]);
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(game.hands[0]));
  });

  it('plays a whole game with two people and computer players', () => {
    let room = send(lobby(5), HOST, {
      type: 'setConfig',
      config: { ...DEFAULT_JUDGEMENT_CONFIG, players: 5, startCards: 5, sequence: 'downUp' },
    });
    room = send(room, HOST, { type: 'start' });
    let now = T0;
    for (let guard = 0; guard < 60000 && viewFor(room, HOST, now).phase !== 'finished'; guard++) {
      const game = room.game as JudgementState;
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
    if (end.kind !== 'judgement') throw new Error('expected Judgement');
    expect(end.game?.results).toHaveLength(9);
    expect(end.game?.winners.length).toBeGreaterThan(0);
  });
});
