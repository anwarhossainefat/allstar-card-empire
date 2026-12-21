/**
 * ACE game server entry point (a Cloudflare Worker).
 *
 * Routes:
 *   GET  /api/health             -> "is the server alive?"
 *   POST /api/rooms              -> create a room: { playerId, config, options } -> { code }
 *                                   (the rules object says which game: Call Bridge, Spades or Hearts)
 *   GET  /api/rooms/:code        -> does this room exist? -> { exists }
 *   GET  /api/rooms/:code/ws     -> WebSocket into the room
 *   everything else              -> the React website (static assets)
 */
import {
  DEFAULT_ROOM_OPTIONS,
  PLAYER_ID_PATTERN,
  ROOM_CODE_PATTERN,
  parseClientMessage,
  parseOptions,
  randomRoomCode,
} from '@ace/protocol';

import { adapterFor } from './games';

export { GameRoom } from './room';

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/**
 * A room could not be reached. On the free plan this usually means today's limit for
 * online rooms has been used up (it resets at 00:00 UTC); the website still loads, and
 * games against the computer don't need the server at all.
 */
const unavailable = (err: unknown): Response => {
  console.error('Room unavailable', err);
  return json({ ok: false, error: 'unavailable' }, 503);
};

async function createRoom(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Send JSON.' }, 400);
  }
  const { playerId, config, options } = (body ?? {}) as {
    playerId?: unknown;
    config?: unknown;
    options?: unknown;
  };
  if (typeof playerId !== 'string' || !PLAYER_ID_PATTERN.test(playerId)) {
    return json({ ok: false, error: 'Missing player id.' }, 400);
  }
  // Reuse the message validator to check the rules object.
  const parsed = parseClientMessage(JSON.stringify({ type: 'setConfig', config }));
  if (!parsed || parsed.type !== 'setConfig') {
    return json({ ok: false, error: 'Invalid rules.' }, 400);
  }
  const roomOptions = options === undefined ? DEFAULT_ROOM_OPTIONS : parseOptions(options);
  if (!roomOptions) return json({ ok: false, error: 'Invalid room options.' }, 400);
  try {
    adapterFor(parsed.config).validate(parsed.config);
  } catch {
    return json({ ok: false, error: 'Invalid rules.' }, 400);
  }

  // Pick a free code. Collisions are rare (31^6 ≈ 887 million codes), but retry just in case.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomRoomCode();
    let created: boolean;
    try {
      created = await env.GAME_ROOM.getByName(code).init(
        code,
        playerId,
        parsed.config,
        roomOptions,
      );
    } catch (err) {
      return unavailable(err);
    }
    if (created) return json({ ok: true, code }, 201);
  }
  return json({ ok: false, error: 'Could not create a room. Try again.' }, 503);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/api/health') {
      return json({ ok: true, name: 'Allstar Card Empire', time: new Date().toISOString() });
    }

    if (path === '/api/rooms' && request.method === 'POST') {
      return createRoom(request, env);
    }

    const match = path.match(/^\/api\/rooms\/([^/]+)(\/ws)?$/);
    if (match) {
      const code = decodeURIComponent(match[1] ?? '').toUpperCase();
      if (!ROOM_CODE_PATTERN.test(code))
        return json({ ok: false, error: 'Invalid room code.' }, 400);
      const room = env.GAME_ROOM.getByName(code);
      try {
        if (match[2]) return await room.fetch(request);
        return json({ ok: true, exists: await room.exists() });
      } catch (err) {
        return unavailable(err);
      }
    }

    if (path.startsWith('/api/')) return json({ ok: false, error: 'Not found' }, 404);

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
