/**
 * Messages exchanged between the browser and a game room over the WebSocket.
 * Phase 0 only has the basics (join, ping, presence). Real game moves arrive in Phase 2.
 *
 * NOTE: apps/web/src/net/protocol.ts mirrors these types. Keep the two in sync
 * (we'll move them into a shared package once the protocol grows).
 */

export type ClientMessage = { type: 'hello'; name: string } | { type: 'ping'; at: number };

export type ServerMessage =
  | { type: 'welcome'; roomCode: string; you: string }
  | { type: 'presence'; players: string[] }
  | { type: 'pong'; at: number }
  | { type: 'error'; message: string };

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const msg = data as Record<string, unknown>;
  if (msg.type === 'hello' && typeof msg.name === 'string') {
    return { type: 'hello', name: msg.name };
  }
  if (msg.type === 'ping' && typeof msg.at === 'number') {
    return { type: 'ping', at: msg.at };
  }
  return null;
}

/** Room codes are 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

/** Nicknames: trimmed, 1-20 chars, no control characters. */
export function cleanNickname(name: string): string | null {
  // \p{Cc} = Unicode "control characters" (newlines, tabs, invisible codes).
  const cleaned = name
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 20);
  return cleaned.length > 0 ? cleaned : null;
}
