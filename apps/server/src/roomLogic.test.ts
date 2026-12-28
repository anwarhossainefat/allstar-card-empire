import { describe, expect, it } from 'vitest';
import { getPlayerView, makeConfig, chooseAction, type CallBridgeState } from '@ace/call-bridge';
import type { ClientMessage, HumanAvatar } from '@ace/protocol';
import {
  TIMING,
  autoMoveDue,
  createRoom,
  dealTime,
  disconnect,
  handleMessage,
  join,
  nextWake,
  phaseOf,
  reactionSeat,
  seatOf,
  shouldCleanUp,
  tagOf,
  tick,
  upgradeRoom,
  viewFor,
  type RoomState,
} from './roomLogic';

const HOST = 'h'.repeat(32).replace(/h/g, 'a');
const FRIEND = 'b'.repeat(32);
const OTHER = 'c'.repeat(32);
const LATE = 'd'.repeat(32);
const T0 = 1_000_000;

const send = (room: RoomState, who: string, msg: ClientMessage, now = T0) =>
  handleMessage(room, who, msg, now, () => 'fixed-seed');

function lobbyWithThree(): RoomState {
  let room = createRoom('ACE777', HOST, T0);
  room = join(room, HOST, 'Anwar', T0);
  room = join(room, FRIEND, 'Efat', T0);
  room = join(room, OTHER, 'Rahim', T0);
  return room;
}

/** Makes whichever human is on turn act like a bot, and advances time for bots. */
function playUntil(
  room: RoomState,
  stop: (r: RoomState) => boolean,
  start = T0,
): [RoomState, number] {
  let now = start;
  for (let i = 0; i < 20000 && !stop(room); i++) {
    const game = room.game!;
    const turn = game.turn;
    const humanId = turn !== null ? room.seats[turn] : null;
    if (game.phase === 'roundOver' && room.holdUntil === null) {
      room = send(room, HOST, { type: 'action', action: { type: 'continue' } }, now);
      continue;
    }
    if (room.holdUntil === null && humanId && room.members[humanId]?.connected) {
      const action = chooseAction(getPlayerView(game as CallBridgeState, turn!))!;
      room = send(room, humanId, { type: 'action', action }, now);
      continue;
    }
    now = Math.max(now + 1, nextWake(room) ?? now + 1);
    room = tick(room, now).room;
  }
  return [room, now];
}

describe('lobby', () => {
  it('seats people in order as they join', () => {
    const room = lobbyWithThree();
    expect(room.seats).toEqual([HOST, FRIEND, OTHER, null]);
    expect(phaseOf(room)).toBe('lobby');
  });

  it('lets players move to an empty seat', () => {
    const room = send(lobbyWithThree(), FRIEND, { type: 'sit', seat: 3 });
    expect(room.seats).toEqual([HOST, null, OTHER, FRIEND]);
    expect(() => send(room, OTHER, { type: 'sit', seat: 0 })).toThrow('taken');
  });

  it('only the host changes rules, and the table cannot shrink below seated players', () => {
    const room = lobbyWithThree();
    expect(() =>
      send(room, FRIEND, { type: 'setConfig', config: makeConfig('international') }),
    ).toThrow('Only the host');
    const six = send(room, HOST, { type: 'setConfig', config: makeConfig('international', 6) });
    expect(six.seats).toHaveLength(6);
    expect(six.seats.slice(0, 3)).toEqual([HOST, FRIEND, OTHER]);
    expect(() =>
      send(lobbyWithThree(), HOST, {
        type: 'setConfig',
        config: { ...makeConfig('bangladesh', 3), players: 2 },
      }),
    ).toThrow();
  });

  it('moves people from removed seats when the table gets smaller', () => {
    let room = send(lobbyWithThree(), HOST, {
      type: 'setConfig',
      config: makeConfig('bangladesh', 6),
    });
    room = send(room, OTHER, { type: 'sit', seat: 5 });
    room = send(room, HOST, { type: 'setConfig', config: makeConfig('bangladesh', 3) });
    expect([...room.seats].sort()).toEqual([HOST, FRIEND, OTHER].sort());
  });

  it('hands the host role on when the host leaves', () => {
    const room = send(lobbyWithThree(), HOST, { type: 'leave' });
    expect(room.hostId).toBe(FRIEND);
    expect(seatOf(room, HOST)).toBeNull();
  });
});

describe('the host chooses who sits where', () => {
  const place = (room: RoomState, who: string, seat: number, by = HOST) =>
    send(room, by, { type: 'placePlayer', tag: tagOf(who), seat });

  it('two players swap places, and an empty seat can be taken', () => {
    let room = place(lobbyWithThree(), OTHER, 0);
    expect(room.seats).toEqual([OTHER, FRIEND, HOST, null]);
    room = place(room, FRIEND, 3);
    expect(room.seats).toEqual([OTHER, null, HOST, FRIEND]);
    expect(place(room, FRIEND, 3).seats).toEqual(room.seats); // already there
  });

  it('someone watching can get a seat; whoever sat there watches instead', () => {
    let room = join(lobbyWithThree(), LATE, 'Late', T0);
    const fifth = 'e'.repeat(32);
    room = join(room, fifth, 'Mitu', T0, 'woman-bun');
    expect(viewFor(room, HOST, T0).watchers).toEqual([
      { tag: tagOf(fifth), name: 'Mitu', avatar: 'woman-bun' },
    ]);
    room = place(room, fifth, 1);
    expect(room.seats).toEqual([HOST, fifth, OTHER, LATE]);
    expect(viewFor(room, HOST, T0).watchers.map((w) => w.name)).toEqual(['Efat']);
    expect(viewFor(room, FRIEND, T0).you).toBeNull();
  });

  it('only the host can, only while waiting, and only for real people and seats', () => {
    const room = lobbyWithThree();
    expect(() => place(room, OTHER, 0, FRIEND)).toThrow('Only the host');
    expect(() => place(room, OTHER, 4)).toThrow('does not exist');
    expect(() => place(room, OTHER, -1)).toThrow('does not exist');
    expect(() => place(room, LATE, 0)).toThrow('has left');
    expect(() => place(send(room, HOST, { type: 'start' }), OTHER, 0)).toThrow('in the lobby');
  });

  it('tells people apart by a tag, never by their player id', () => {
    const view = viewFor(join(lobbyWithThree(), LATE, 'Efat', T0), HOST, T0);
    const tags = view.seats.map((s) => s.tag);
    expect(new Set(tags).size).toBe(4); // two people are called Efat, but the tags differ
    expect(view.yourTag).toBe(tags[0]);
    for (const id of [HOST, FRIEND, OTHER, LATE]) expect(JSON.stringify(view)).not.toContain(id);
  });
});

describe('starting and playing', () => {
  it('fills empty seats with named computer players', () => {
    const room = send(lobbyWithThree(), HOST, { type: 'start' });
    expect(phaseOf(room)).toBe('playing');
    const view = viewFor(room, FRIEND, T0);
    expect(view.seats[3]?.kind).toBe('bot');
    expect(view.seats[3]?.name).toBeTruthy();
    expect(() => send(lobbyWithThree(), FRIEND, { type: 'start' })).toThrow('Only the host');
  });

  it('each player sees only their own hand', () => {
    const room = send(lobbyWithThree(), HOST, { type: 'start' });
    const hostView = viewFor(room, HOST, T0);
    const friendView = viewFor(room, FRIEND, T0);
    expect(hostView.game?.hand).toEqual(room.game?.hands[0]);
    expect(friendView.game?.hand).toEqual(room.game?.hands[1]);
    const text = JSON.stringify(friendView);
    for (const card of room.game!.hands[0]!) expect(text.includes(`"${card}"`)).toBe(false);
    expect(text).not.toContain(HOST); // player ids are never sent to others
  });

  it('watchers see no cards', () => {
    let room = send(lobbyWithThree(), HOST, { type: 'start' });
    room = join(room, LATE, 'Late', T0);
    const view = viewFor(room, LATE, T0);
    expect(view.you).toBeNull();
    expect(view.game?.hand).toEqual([]);
    expect(view.watchers.map((w) => w.name)).toEqual(['Late']);
  });

  it('rejects moves out of turn', () => {
    const room = send(lobbyWithThree(), HOST, { type: 'start' });
    const turn = room.game!.turn!;
    const notOnTurn = room.seats.find((p, s) => p !== null && s !== turn)!;
    expect(() =>
      send(room, notOnTurn, { type: 'action', action: { type: 'call', value: 2 } }),
    ).toThrow();
  });

  it('plays a full game: humans, computer players, trick pauses, scoring', () => {
    const start = send(
      send(lobbyWithThree(), HOST, { type: 'setConfig', config: makeConfig('bangladesh', 4, 2) }),
      HOST,
      { type: 'start' },
    );
    const [end] = playUntil(start, (r) => phaseOf(r) === 'finished');
    expect(phaseOf(end)).toBe('finished');
    expect(end.game!.results).toHaveLength(2);
  });

  it('holds a finished trick before anyone can move again', () => {
    const start = send(lobbyWithThree(), HOST, { type: 'start' });
    const [room, now] = playUntil(start, (r) => r.holdUntil !== null);
    const turn = room.game!.turn!;
    const id = room.seats[turn];
    if (id) {
      const action = chooseAction(getPlayerView(room.game as CallBridgeState, turn))!;
      expect(() => send(room, id, { type: 'action', action }, now)).toThrow('Wait');
    }
    const after = tick(room, room.holdUntil! + 1).room;
    expect(after.holdUntil).toBeNull();
  });

  it('a computer player covers for someone who goes offline, after the grace period', () => {
    const start = send(lobbyWithThree(), HOST, { type: 'start' });
    // Run until it's FRIEND's turn, then FRIEND disconnects.
    const [onTurn, now] = playUntil(
      start,
      (r) => r.holdUntil === null && r.game!.turn === 1 && r.game!.phase !== 'roundOver',
    );
    const gone = disconnect(onTurn, FRIEND, now);
    expect(viewFor(gone, HOST, now).seats[1]?.away).toBe(true);
    // Nothing happens before the grace period ends...
    const early = tick(gone, now + TIMING.awayGrace - 10).room;
    expect(early.game).toBe(gone.game);
    // ...then the computer plays for them.
    const late = tick(gone, now + TIMING.awayGrace + TIMING.botPlay).room;
    expect(late.game).not.toBe(gone.game);
    // When they come back, it's their seat again.
    const back = join(late, FRIEND, 'Efat', now + TIMING.awayGrace + 5000);
    expect(seatOf(back, FRIEND)).toBe(1);
    expect(viewFor(back, HOST, now).seats[1]?.away).toBe(false);
  });

  it('rematch returns everyone to the lobby in the same seats', () => {
    const start = send(
      send(lobbyWithThree(), HOST, { type: 'setConfig', config: makeConfig('bangladesh', 4, 1) }),
      HOST,
      { type: 'start' },
    );
    const [end] = playUntil(start, (r) => phaseOf(r) === 'finished');
    expect(() => send(end, FRIEND, { type: 'rematch' })).toThrow('Only the host');
    const lobby = send(end, HOST, { type: 'rematch' });
    expect(phaseOf(lobby)).toBe('lobby');
    expect(lobby.seats).toEqual([HOST, FRIEND, OTHER, null]);
  });
});

describe('room options', () => {
  it('only the host sets options, and only in the lobby', () => {
    const room = lobbyWithThree();
    const options = { turnSeconds: 20, botLevel: 'hard' as const };
    expect(() => send(room, FRIEND, { type: 'setOptions', options })).toThrow('Only the host');
    const set = send(room, HOST, { type: 'setOptions', options });
    expect(viewFor(set, FRIEND, T0).options).toEqual(options);
    const started = send(set, HOST, { type: 'start' });
    expect(() => send(started, HOST, { type: 'setOptions', options })).toThrow('lobby');
  });

  it('the turn timer plays for a connected player who takes too long', () => {
    let room = send(lobbyWithThree(), HOST, {
      type: 'setOptions',
      options: { turnSeconds: 20, botLevel: 'normal' },
    });
    room = send(room, HOST, { type: 'start' });
    // Let the computer player act until a connected human is on turn.
    const [onTurn, now] = playUntil(
      room,
      (r) =>
        r.holdUntil === null &&
        r.game!.turn !== null &&
        r.seats[r.game!.turn] !== null &&
        r.game!.phase !== 'roundOver',
    );
    const seat = onTurn.game!.turn!;
    const id = onTurn.seats[seat]!;
    const remaining = viewFor(onTurn, id, now).turnRemainingMs!;
    expect(remaining).toBeGreaterThan(0);
    // The 20 seconds start once the cards have been dealt.
    expect(remaining).toBeLessThanOrEqual(20_000 + dealTime(onTurn, onTurn.game!));
    const before = tick(onTurn, now + remaining - 100).room;
    expect(before.game).toBe(onTurn.game);
    const after = tick(onTurn, now + remaining + 1).room;
    expect(after.game).not.toBe(onTurn.game);
  });

  it('only seated players can react, during a game', () => {
    const lobby = lobbyWithThree();
    expect(() => reactionSeat(lobby, HOST)).toThrow();
    const started = join(send(lobby, HOST, { type: 'start' }), LATE, 'Late', T0);
    expect(reactionSeat(started, FRIEND)).toBe(1);
    expect(() => reactionSeat(started, LATE)).toThrow();
  });

  it('older saved rooms get default options', () => {
    const old: Partial<RoomState> = { ...lobbyWithThree() };
    delete old.options;
    expect(upgradeRoom(old as RoomState).options.turnSeconds).toBeNull();
  });
});

describe('deal animation', () => {
  it('computer players wait for the cards to be dealt before calling', () => {
    // Host alone with three computer players: the first caller is always a computer or the host.
    let room = createRoom('ACE777', HOST, T0);
    room = join(room, HOST, 'Anwar', T0);
    room = send(room, HOST, { type: 'start' });
    const wait = dealTime(room, room.game!);
    expect(wait).toBeGreaterThan(2000); // 52 cards
    const due = autoMoveDue(room);
    if (due) expect(due.at).toBe(T0 + wait + TIMING.botCall);
    expect(tick(room, T0 + wait).room.game).toBe(room.game);
  });

  it('waits again after a new round is dealt', () => {
    let room = createRoom('ACE777', HOST, T0, makeConfig('bangladesh', 4, 3));
    room = join(room, HOST, 'Anwar', T0);
    room = send(room, HOST, { type: 'start' });
    const [over, now] = playUntil(
      room,
      (r) => r.game!.phase === 'roundOver' && r.holdUntil === null,
    );
    const next = send(over, HOST, { type: 'action', action: { type: 'continue' } }, now);
    expect(next.game!.round).toBe(2);
    expect(next.lastActionAt).toBe(now + dealTime(next, next.game!));
  });
});

describe('avatars', () => {
  it('shows the avatar each player chose, and computer players by strength', () => {
    let room = createRoom('ACE777', HOST, T0, makeConfig('bangladesh', 4, 5), {
      turnSeconds: null,
      botLevel: 'hard',
    });
    room = join(room, HOST, 'Anwar', T0, 'man-king');
    room = join(room, FRIEND, 'Nadia', T0, 'woman-hijab');
    room = join(room, OTHER, 'Rahim', T0); // older page: no avatar sent
    let seats = viewFor(room, HOST, T0).seats;
    expect(seats.map((s) => s.avatar)).toEqual(['man-king', 'woman-hijab', 'man-classic', null]);
    room = send(room, HOST, { type: 'start' });
    seats = viewFor(room, HOST, T0).seats;
    expect(seats[3]).toMatchObject({ kind: 'bot', avatar: 'bot-hard' });
  });

  it('uses the new avatar when a player reconnects with one', () => {
    let room = lobbyWithThree();
    room = disconnect(room, FRIEND, T0);
    room = join(room, FRIEND, 'Efat', T0 + 10, 'woman-queen');
    expect(viewFor(room, FRIEND, T0 + 10).seats[1]?.avatar).toBe('woman-queen');
  });
});

describe('changing your name and picture in the room', () => {
  const change = (name: string, avatar: HumanAvatar = 'man-king'): ClientMessage => ({
    type: 'setProfile',
    name,
    avatar,
  });

  it('works while waiting, and everyone sees it', () => {
    const room = send(lobbyWithThree(), FRIEND, change('  Nadia ', 'woman-hijab'));
    expect(viewFor(room, HOST, T0).seats[1]).toMatchObject({
      name: 'Nadia',
      avatar: 'woman-hijab',
      connected: true,
    });
    expect(room.seats).toEqual([HOST, FRIEND, OTHER, null]);
  });

  it('works during a game without touching the game or the turn timer', () => {
    let room = send(lobbyWithThree(), HOST, {
      type: 'setOptions',
      options: { turnSeconds: 20, botLevel: 'normal' },
    });
    room = send(room, HOST, { type: 'start' });
    // Wait until one of the people is on turn, with the clock running.
    const [playing, now] = playUntil(
      room,
      (r) => r.holdUntil === null && r.game!.turn !== null && r.seats[r.game!.turn] !== null,
    );
    const later = now + 3000;
    expect(viewFor(playing, HOST, later).turnRemainingMs).toBeGreaterThan(0);
    const changed = send(playing, FRIEND, change('Nadia'), later);
    expect(viewFor(changed, OTHER, later).seats[1]).toMatchObject({
      name: 'Nadia',
      avatar: 'man-king',
    });
    expect(changed.game).toBe(playing.game);
    expect(nextWake(changed)).toBe(nextWake(playing));
    expect(viewFor(changed, HOST, later).turnRemainingMs).toBe(
      viewFor(playing, HOST, later).turnRemainingMs,
    );
  });

  it('needs a name, and only works for someone in the room', () => {
    expect(() => send(lobbyWithThree(), FRIEND, change('   '))).toThrow('nickname');
    expect(() => send(lobbyWithThree(), LATE, change('Late'))).toThrow('Join the room');
  });

  it('refuses a name that another player or computer player uses', () => {
    const lobby = lobbyWithThree();
    expect(() => send(lobby, FRIEND, change('anwar'))).toThrow('already called anwar');
    const started = send(lobby, HOST, { type: 'start' });
    const bot = started.botNames[3]!;
    expect(() => send(started, FRIEND, change(bot.toUpperCase()))).toThrow('already called');
    // Your own name with a capital letter more is fine.
    expect(send(lobby, FRIEND, change('EFAT')).members[FRIEND]?.name).toBe('EFAT');
  });

  it('always lets you change only the picture, even if two people share a name', () => {
    const room = join(lobbyWithThree(), LATE, 'Efat', T0);
    expect(viewFor(room, LATE, T0).seats[3]?.name).toBe('Efat');
    expect(send(room, LATE, change('Efat', 'man-curly')).members[LATE]?.avatar).toBe('man-curly');
  });

  it('keeps the new name after a reconnect, unless someone else has taken it', () => {
    let room = disconnect(lobbyWithThree(), FRIEND, T0);
    expect(join(room, FRIEND, 'Nadia', T0 + 10).members[FRIEND]?.name).toBe('Nadia');
    room = send(room, OTHER, change('Nadia'));
    expect(join(room, FRIEND, 'Nadia', T0 + 10).members[FRIEND]?.name).toBe('Efat');
  });

  it('computer players never get the name of someone at the table', () => {
    let room = createRoom('ACE777', HOST, T0, makeConfig('bangladesh', 6));
    room = join(room, HOST, 'rafi', T0);
    room = send(room, HOST, { type: 'start' });
    expect(room.botNames).not.toContain('Rafi');
  });
});

describe('housekeeping', () => {
  it('schedules nothing for an idle lobby with people in it', () => {
    expect(nextWake(lobbyWithThree())).toBeNull();
  });

  it('deletes rooms nobody has used for hours', () => {
    let room = lobbyWithThree();
    for (const id of [HOST, FRIEND, OTHER]) room = disconnect(room, id, T0);
    expect(nextWake(room)).toBe(T0 + TIMING.cleanupAfter);
    expect(shouldCleanUp(room, T0 + 1000)).toBe(false);
    expect(shouldCleanUp(room, T0 + TIMING.cleanupAfter)).toBe(true);
  });
});
