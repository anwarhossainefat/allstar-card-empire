/**
 * ACE game server entry point (a Cloudflare Worker).
 *
 * Routes:
 *   GET /api/health               -> quick "is the server alive?" check
 *   GET /api/rooms/:code/ws       -> WebSocket into that room's Durable Object
 *   everything else               -> the React website (served from static assets)
 */
import { ROOM_CODE_PATTERN } from './protocol';

export { GameRoom } from './room';

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, name: 'Allstar Card Empire', time: new Date().toISOString() });
    }

    const roomMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/ws$/);
    if (roomMatch) {
      const code = decodeURIComponent(roomMatch[1] ?? '').toUpperCase();
      if (!ROOM_CODE_PATTERN.test(code)) {
        return json({ ok: false, error: 'Invalid room code' }, 400);
      }
      const room = env.GAME_ROOM.getByName(code);
      const forwarded = new URL(request.url);
      forwarded.searchParams.set('room', code);
      return room.fetch(new Request(forwarded, request));
    }

    if (url.pathname.startsWith('/api/')) {
      return json({ ok: false, error: 'Not found' }, 404);
    }

    // Anything else is the website.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
