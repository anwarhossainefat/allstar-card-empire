/**
 * Everything a game room does, as plain functions with no Cloudflare code.
 *
 * The Durable Object (room.ts) is a thin shell around this file: it stores the
 * state, passes in events and the current time, and broadcasts views. Keeping the
 * logic here means it can be tested quickly, without a server.
 *
 * Time is always passed in (`now`) instead of read from the clock, so tests can
 * fast-forward through bot moves and disconnect timeouts.
 */
import { createRng, randomSeed, type Seat } from '@ace/engine-core';
import {
  MAX_PLAYERS_IN_APP,
  MIN_PLAYERS,
  applyAction,
  chooseAction,
  getPlayerView,
  makeConfig,
  setupCallBridge,
  validateConfig,
  type CallBridgeConfig,
  type CallBridgeState,
} from '@ace/call-bridge';
import {
  BOT_AVATARS,
  DEFAULT_AVATAR,
  DEFAULT_ROOM_OPTIONS,
  cleanNickname,
  dealTimeline,
  type ClientMessage,
  type HumanAvatar,
  type RoomOptions,
  type RoomPhase,
  type RoomView,
  type SeatView,
} from '@ace/protocol';

export const TIMING = {
  botCall: 800,
  botPlay: 700,
  /** A finished trick stays on the table this long. */
  trickHold: 1200,
  /** How long an offline player's seat waits before a computer player covers for them. */
  awayGrace: 30_000,
  /** How long an offline host keeps the host role in the lobby before it passes on. */
  hostGrace: 60_000,
  /** An empty room is deleted after this long. */
  cleanupAfter: 6 * 60 * 60 * 1000,
} as const;

const BOT_NAMES = ['Rafi', 'Nadia', 'Tanvir', 'Mitu', 'Sabbir', 'Lina', 'Arif', 'Joya'];

export interface Member {
  name: string;
  /** Rooms saved before avatars existed have none (shown as the default). */
  avatar?: HumanAvatar;
  connected: boolean;
  /** When they went offline (null while connected). */
  disconnectedAt: number | null;
}

export interface RoomState {
  version: 1;
  code: string;
  hostId: string;
  createdAt: number;
  /** Last time anything happened (used to clean up abandoned rooms). */
  lastActivity: number;
  config: CallBridgeConfig;
  /** Player id per seat, or null for an empty seat (a computer player once the game starts). */
  seats: (string | null)[];
  /** Computer player names for empty seats, chosen when the game starts. */
  botNames: (string | null)[];
  members: Record<string, Member>;
  game: CallBridgeState | null;
  /** While set, a finished trick is on display and nobody may move. */
  holdUntil: number | null;
  /** When the last move happened (computer players wait a moment after it). */
  lastActionAt: number;
  /** Turn timer and computer player strength (set by the host in the lobby). */
  options: RoomOptions;
}

/** A problem caused by the player's request; the message is shown to them. */
export class RoomError extends Error {}

export function createRoom(
  code: string,
  hostId: string,
  now: number,
  config: CallBridgeConfig = makeConfig('bangladesh', 4, 5),
  options: RoomOptions = DEFAULT_ROOM_OPTIONS,
): RoomState {
  validateConfig(config);
  return {
    version: 1,
    code,
    hostId,
    createdAt: now,
    lastActivity: now,
    config,
    seats: Array.from({ length: config.players }, () => null),
    botNames: Array.from({ length: config.players }, () => null),
    members: {},
    game: null,
    holdUntil: null,
    lastActionAt: now,
    options,
  };
}

/** Fills in fields added after a room was saved (rooms are stored between visits). */
export function upgradeRoom(stored: RoomState): RoomState {
  return { ...stored, options: stored.options ?? DEFAULT_ROOM_OPTIONS };
}

/* ---------- Helpers ---------- */

export function phaseOf(room: RoomState): RoomPhase {
  if (!room.game) return 'lobby';
  return room.game.phase === 'gameOver' ? 'finished' : 'playing';
}

export function seatOf(room: RoomState, playerId: string): Seat | null {
  const seat = room.seats.indexOf(playerId);
  return seat === -1 ? null : seat;
}

const completedTricks = (game: CallBridgeState) => game.tricksWon.reduce((a, b) => a + b, 0);

function touch(room: RoomState, now: number): RoomState {
  return { ...room, lastActivity: now };
}

/* ---------- Connections ---------- */

/** Someone opened the room (or reconnected). In the lobby they get the first free seat. */
export function join(
  room: RoomState,
  playerId: string,
  rawName: string,
  now: number,
  avatar: HumanAvatar = DEFAULT_AVATAR,
): RoomState {
  const name = cleanNickname(rawName);
  if (!name) throw new RoomError('Please choose a nickname.');
  const members = {
    ...room.members,
    [playerId]: { name, avatar, connected: true, disconnectedAt: null },
  };
  let seats = room.seats;
  if (!room.game && seatOf(room, playerId) === null) {
    const free = seats.indexOf(null);
    if (free !== -1) {
      seats = seats.slice();
      seats[free] = playerId;
    }
  }
  return touch({ ...room, members, seats }, now);
}

/** The player's last connection closed. Their seat is kept for when they return. */
export function disconnect(room: RoomState, playerId: string, now: number): RoomState {
  const member = room.members[playerId];
  if (!member || !member.connected) return room;
  return touch(
    {
      ...room,
      members: {
        ...room.members,
        [playerId]: { ...member, connected: false, disconnectedAt: now },
      },
    },
    now,
  );
}

/* ---------- Messages from players ---------- */

export function handleMessage(
  room: RoomState,
  playerId: string,
  message: ClientMessage,
  now: number,
  seed: () => string = randomSeed,
): RoomState {
  const isHost = room.hostId === playerId;
  const phase = phaseOf(room);

  switch (message.type) {
    case 'hello':
    case 'ping':
      return room; // handled by the connection layer

    case 'sit': {
      if (phase !== 'lobby') throw new RoomError('You can only change seats in the lobby.');
      const target = message.seat;
      if (target < 0 || target >= room.seats.length)
        throw new RoomError('That seat does not exist.');
      if (room.seats[target] !== null) throw new RoomError('That seat is taken.');
      const seats = room.seats.map((p) => (p === playerId ? null : p));
      seats[target] = playerId;
      return touch({ ...room, seats }, now);
    }

    case 'setConfig': {
      if (!isHost) throw new RoomError('Only the host can change the rules.');
      if (phase !== 'lobby') throw new RoomError('Rules can only change in the lobby.');
      const config = message.config;
      if (config.players < MIN_PLAYERS || config.players > MAX_PLAYERS_IN_APP) {
        throw new RoomError(`Tables have ${MIN_PLAYERS} to ${MAX_PLAYERS_IN_APP} seats.`);
      }
      try {
        validateConfig(config);
      } catch (err) {
        throw new RoomError((err as Error).message);
      }
      const seated = room.seats.filter((p): p is string => p !== null);
      if (seated.length > config.players) {
        throw new RoomError(
          `${seated.length} people are seated. Ask someone to leave before making the table smaller.`,
        );
      }
      // Keep everyone in their seat if it still exists; move the rest to free seats.
      const seats: (string | null)[] = Array.from({ length: config.players }, (_, i) =>
        i < room.seats.length ? (room.seats[i] ?? null) : null,
      );
      for (const p of room.seats.slice(config.players)) {
        if (p !== null) seats[seats.indexOf(null)] = p;
      }
      return touch({ ...room, config, seats, botNames: seats.map(() => null) }, now);
    }

    case 'setOptions': {
      if (!isHost) throw new RoomError('Only the host can change room options.');
      if (phase !== 'lobby') throw new RoomError('Room options can only change in the lobby.');
      return touch({ ...room, options: message.options }, now);
    }

    case 'react':
      // Reactions aren't stored; the connection layer broadcasts them (see reactionSeat).
      return room;

    case 'start': {
      if (!isHost) throw new RoomError('Only the host can start the game.');
      if (phase !== 'lobby') throw new RoomError('The game has already started.');
      if (seatOf(room, playerId) === null) throw new RoomError('Take a seat before starting.');
      const humanNames = new Set(
        room.seats.flatMap((p) => (p ? [room.members[p]?.name ?? ''] : [])),
      );
      const available = BOT_NAMES.filter((n) => !humanNames.has(n));
      let next = 0;
      const botNames = room.seats.map((p) =>
        p === null ? (available[next++] ?? `Bot ${next}`) : null,
      );
      const gameSeed = seed();
      const firstDealer = createRng(`${gameSeed}/dealer`).int(room.config.players);
      const game = setupCallBridge({
        players: room.config.players,
        config: room.config,
        seed: gameSeed,
        firstDealer,
      });
      return touch(
        { ...room, botNames, game, holdUntil: null, lastActionAt: now + dealTime(game) },
        now,
      );
    }

    case 'action': {
      const game = room.game;
      if (!game) throw new RoomError('The game has not started.');
      const seat = seatOf(room, playerId);
      if (seat === null) throw new RoomError('You are watching this game.');
      if (room.holdUntil !== null && now < room.holdUntil) {
        throw new RoomError('Wait for the trick to clear.');
      }
      const action = message.action;
      if (action.type === 'end' && !isHost) throw new RoomError('Only the host can end the game.');
      // "Next round" may be pressed by any seated player; the engine allows it for any seat.
      let nextGame: CallBridgeState;
      try {
        nextGame = applyAction(game, seat, action);
      } catch (err) {
        throw new RoomError((err as Error).message);
      }
      return afterMove(touch({ ...room, holdUntil: null }, now), game, nextGame, now);
    }

    case 'rematch': {
      if (!isHost) throw new RoomError('Only the host can start a new game.');
      if (phase !== 'finished') throw new RoomError('The game is still going.');
      return touch(
        { ...room, game: null, holdUntil: null, botNames: room.seats.map(() => null) },
        now,
      );
    }

    case 'leave': {
      const member = room.members[playerId];
      if (!member) return room;
      if (phase === 'lobby') {
        const members = { ...room.members };
        delete members[playerId];
        const seats = room.seats.map((p) => (p === playerId ? null : p));
        return passHostIfNeeded(touch({ ...room, members, seats }, now), now, true);
      }
      // Mid-game: the seat stays theirs, but a computer player takes over right away.
      return passHostIfNeeded(
        touch(
          {
            ...room,
            members: {
              ...room.members,
              [playerId]: { ...member, connected: false, disconnectedAt: now - TIMING.awayGrace },
            },
          },
          now,
        ),
        now,
        true,
      );
    }
  }
}

/** Records a move: starts the trick display if a trick just finished. */
function afterMove(
  room: RoomState,
  before: CallBridgeState,
  after: CallBridgeState,
  now: number,
): RoomState {
  const trickDone =
    after.round === before.round && completedTricks(after) > completedTricks(before);
  const newDeal =
    after.phase === 'calling' &&
    (after.round !== before.round || after.redeals.length !== before.redeals.length);
  return {
    ...room,
    game: after,
    // After a new deal, everyone watches the cards being dealt before the first move.
    lastActionAt: newDeal ? now + dealTime(after) : now,
    holdUntil: trickDone ? now + TIMING.trickHold : null,
  };
}

/** How long the deal animation takes for the cards in this round. */
export function dealTime(game: CallBridgeState): number {
  return dealTimeline(game.hands.reduce((sum, hand) => sum + hand.length, 0)).total;
}

/* ---------- Time passing: computer players, away players, host hand-over ---------- */

/** When the seat whose turn it is will be played automatically (bot or away player). */
export function autoMoveDue(room: RoomState): { seat: Seat; at: number } | null {
  const game = room.game;
  if (!game || room.holdUntil !== null) return null;
  if (game.phase !== 'calling' && game.phase !== 'playing') return null;
  const seat = game.turn;
  if (seat === null) return null;
  const delay = game.phase === 'calling' ? TIMING.botCall : TIMING.botPlay;
  const playerId = room.seats[seat];
  if (playerId === null || playerId === undefined) return { seat, at: room.lastActionAt + delay };
  const member = room.members[playerId];
  if (!member) return null;
  if (member.connected) {
    // Connected players only get played for when the turn timer runs out.
    const limit = room.options.turnSeconds;
    return limit === null ? null : { seat, at: room.lastActionAt + limit * 1000 };
  }
  const awayAt = (member.disconnectedAt ?? 0) + TIMING.awayGrace;
  return { seat, at: Math.max(room.lastActionAt + delay, awayAt) };
}

/** Which seat a reaction comes from (only seated players can react, and only in a game). */
export function reactionSeat(room: RoomState, playerId: string): Seat {
  const seat = seatOf(room, playerId);
  if (seat === null || !room.game) throw new RoomError('Only players at the table can react.');
  return seat;
}

function hostHandoverAt(room: RoomState): number | null {
  const host = room.members[room.hostId];
  if (host?.connected) return null;
  const someoneElse = Object.entries(room.members).some(
    ([id, m]) => id !== room.hostId && m.connected,
  );
  if (!someoneElse) return null;
  return (host?.disconnectedAt ?? room.lastActivity) + TIMING.hostGrace;
}

function passHostIfNeeded(room: RoomState, now: number, immediately = false): RoomState {
  const at = hostHandoverAt(room);
  if (at === null || (!immediately && now < at)) return room;
  const candidates = Object.entries(room.members).filter(
    ([id, m]) => id !== room.hostId && m.connected,
  );
  const seated = candidates.find(([id]) => seatOf(room, id) !== null);
  const next = seated ?? candidates[0];
  return next ? { ...room, hostId: next[0] } : room;
}

function nobodyConnected(room: RoomState): boolean {
  return !Object.values(room.members).some((m) => m.connected);
}

/** Runs everything that is due at `now`. Returns the new state and whether anything changed. */
export function tick(room: RoomState, now: number): { room: RoomState; changed: boolean } {
  let changed = false;
  for (let i = 0; i < 100; i++) {
    if (room.holdUntil !== null && now >= room.holdUntil) {
      room = { ...room, holdUntil: null, lastActionAt: room.holdUntil };
      changed = true;
      continue;
    }
    const due = autoMoveDue(room);
    if (due && now >= due.at && room.game) {
      // Empty seats play at the room's level; timed-out or away humans get Normal help.
      const isBot = room.seats[due.seat] === null;
      const level = isBot ? room.options.botLevel : 'normal';
      const action = chooseAction(getPlayerView(room.game, due.seat), level);
      if (!action) break;
      const before = room.game;
      const after = applyAction(before, due.seat, action);
      room = afterMove(room, before, after, due.at);
      changed = true;
      continue;
    }
    break;
  }
  const handedOver = passHostIfNeeded(room, now);
  if (handedOver !== room) {
    room = handedOver;
    changed = true;
  }
  return { room, changed };
}

/** The next time `tick` has something to do (for the room's alarm), or null. */
export function nextWake(room: RoomState): number | null {
  const times = [room.holdUntil, autoMoveDue(room)?.at ?? null, hostHandoverAt(room)];
  if (nobodyConnected(room)) times.push(room.lastActivity + TIMING.cleanupAfter);
  const valid = times.filter((t): t is number => t !== null);
  return valid.length > 0 ? Math.min(...valid) : null;
}

/** True when an abandoned room should be deleted. */
export function shouldCleanUp(room: RoomState, now: number): boolean {
  return nobodyConnected(room) && now >= room.lastActivity + TIMING.cleanupAfter;
}

/* ---------- What each person sees ---------- */

export function viewFor(room: RoomState, playerId: string | null, now: number): RoomView {
  const you = playerId ? seatOf(room, playerId) : null;
  const playing = room.game !== null;
  const seats: SeatView[] = room.seats.map((id, seat) => {
    if (id === null) {
      const botName = room.botNames[seat] ?? null;
      return playing && botName
        ? {
            kind: 'bot',
            name: botName,
            avatar: BOT_AVATARS[room.options.botLevel],
            connected: true,
            away: false,
            host: false,
          }
        : { kind: 'empty', name: null, avatar: null, connected: false, away: false, host: false };
    }
    const member = room.members[id];
    const connected = member?.connected ?? false;
    return {
      kind: 'human',
      name: member?.name ?? 'Player',
      avatar: member?.avatar ?? DEFAULT_AVATAR,
      connected,
      away: playing && !connected,
      host: id === room.hostId,
    };
  });
  const watching = Object.entries(room.members).filter(
    ([id, m]) => m.connected && seatOf(room, id) === null,
  ).length;
  return {
    code: room.code,
    phase: phaseOf(room),
    config: room.config,
    you,
    isHost: playerId === room.hostId,
    seats,
    watching,
    // Watchers get a view from seat -1, which has no hand.
    game: room.game ? getPlayerView(room.game, you ?? -1) : null,
    holding: room.holdUntil !== null,
    options: room.options,
    turnRemainingMs: turnRemaining(room, now),
  };
}

/** Time left on the turn timer for a connected player, or null if no timer is running. */
function turnRemaining(room: RoomState, now: number): number | null {
  const limit = room.options.turnSeconds;
  const game = room.game;
  if (limit === null || !game || room.holdUntil !== null || game.turn === null) return null;
  if (game.phase !== 'calling' && game.phase !== 'playing') return null;
  const playerId = room.seats[game.turn];
  if (!playerId || !room.members[playerId]?.connected) return null;
  return Math.max(0, room.lastActionAt + limit * 1000 - now);
}
