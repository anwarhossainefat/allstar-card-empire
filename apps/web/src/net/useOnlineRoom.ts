import { useCallback, useEffect, useRef, useState } from 'react';
import { REACTIONS, type ClientMessage, type RoomView, type ServerMessage } from '@ace/protocol';
import { getPlayerId, getSavedAvatar } from './session';

export type ConnectionStatus =
  | 'connecting'
  | 'open'
  /** Connection dropped; trying again automatically. */
  | 'reconnecting'
  | 'not-found'
  | 'left';

const HEARTBEAT_MS = 30_000;
const REACTION_SHOW_MS = 2600;

export interface Reaction {
  id: number;
  seat: number;
  emoji: string;
}

let reactionCounter = 0;

function socketUrl(code: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/rooms/${encodeURIComponent(code)}/ws`;
}

/**
 * Keeps a live connection to an online room.
 * - Sends "hello" with your player id and name, so refreshing puts you back in your seat.
 * - Reconnects automatically (1s, 2s, 4s, up to 8s between tries) if the connection drops.
 * - Sends a tiny heartbeat so phones and networks don't silently drop idle connections.
 */
export function useOnlineRoom(code: string, name: string | null) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  /** When the current turn timer runs out, in this device's clock (ms), or null. */
  const [turnDeadline, setTurnDeadline] = useState<number | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!name) return;
    let stopped = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    const connect = () => {
      const ws = new WebSocket(socketUrl(code));
      socketRef.current = ws;

      ws.addEventListener('open', () => {
        retries = 0;
        setStatus('open');
        ws.send(
          JSON.stringify({
            type: 'hello',
            playerId: getPlayerId(),
            name,
            avatar: getSavedAvatar(),
          }),
        );
        heartbeat = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping');
        }, HEARTBEAT_MS);
      });

      ws.addEventListener('message', (event: MessageEvent<string>) => {
        if (event.data === 'pong') return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'room') {
          setRoom(msg.room);
          // The server sends "time left", so a phone with a wrong clock still counts correctly.
          const left = msg.room.turnRemainingMs;
          setTurnDeadline(left === null ? null : Date.now() + left);
        } else if (msg.type === 'reaction') {
          const reaction = {
            id: ++reactionCounter,
            seat: msg.seat,
            emoji: REACTIONS[msg.emoji] ?? '',
          };
          setReactions((list) => [...list.slice(-11), reaction]);
          setTimeout(
            () => setReactions((list) => list.filter((r) => r.id !== reaction.id)),
            REACTION_SHOW_MS,
          );
        } else if (msg.type === 'error') setError(msg.message);
        else if (msg.type === 'gone') {
          stopped = true;
          setStatus(msg.reason === 'left' ? 'left' : 'not-found');
        }
      });

      ws.addEventListener('close', () => {
        clearInterval(heartbeat);
        if (stopped || socketRef.current !== ws) return;
        setStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** retries, 8000);
        retries++;
        retryTimer = setTimeout(connect, delay);
      });
    };

    connect();

    // Reconnect right away when the phone comes back from sleep or the network returns.
    const wake = () => {
      const ws = socketRef.current;
      if (!stopped && document.visibilityState === 'visible' && ws && ws.readyState > 1) {
        clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      socketRef.current?.close(1000, 'Closed');
      socketRef.current = null;
    };
  }, [code, name]);

  // Errors (like "That seat is taken") disappear after a few seconds.
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  const send = useCallback((message: ClientMessage) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }, []);

  return { room, status, error, send, reactions, turnDeadline };
}
