/**
 * Messages exchanged with a game room over the WebSocket.
 * Mirrors apps/server/src/protocol.ts — keep the two in sync.
 */

export type ClientMessage = { type: 'hello'; name: string } | { type: 'ping'; at: number };

export type ServerMessage =
  | { type: 'welcome'; roomCode: string; you: string }
  | { type: 'presence'; players: string[] }
  | { type: 'pong'; at: number }
  | { type: 'error'; message: string };

/** Builds the WebSocket address for a room, on the same host as the page. */
export function roomSocketUrl(roomCode: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/rooms/${encodeURIComponent(roomCode)}/ws`;
}
