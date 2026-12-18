import { useCallback, useEffect, useRef, useState } from 'react';
import { roomSocketUrl, type ClientMessage, type ServerMessage } from './protocol';

export type RoomStatus = 'idle' | 'connecting' | 'connected' | 'closed' | 'error';

interface RoomState {
  status: RoomStatus;
  players: string[];
  /** Round-trip time of the last ping, in milliseconds. */
  latencyMs: number | null;
  error: string | null;
}

const INITIAL: RoomState = { status: 'idle', players: [], latencyMs: null, error: null };

/**
 * Connects to a room's WebSocket and keeps track of who is there.
 * Phase 0 uses this for the connection check; Phase 2 grows it into the real game client.
 */
export function useRoom() {
  const socketRef = useRef<WebSocket | null>(null);
  const [state, setState] = useState<RoomState>(INITIAL);

  const send = useCallback((message: ClientMessage) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }, []);

  const leave = useCallback(() => {
    socketRef.current?.close(1000, 'Left');
    socketRef.current = null;
    setState(INITIAL);
  }, []);

  const join = useCallback(
    (roomCode: string, nickname: string) => {
      socketRef.current?.close(1000, 'Switching rooms');
      setState({ ...INITIAL, status: 'connecting' });

      const ws = new WebSocket(roomSocketUrl(roomCode));
      socketRef.current = ws;

      ws.addEventListener('open', () => {
        setState((s) => ({ ...s, status: 'connected' }));
        send({ type: 'hello', name: nickname });
        send({ type: 'ping', at: Date.now() });
      });

      ws.addEventListener('message', (event: MessageEvent<string>) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'presence') setState((s) => ({ ...s, players: msg.players }));
        if (msg.type === 'pong') setState((s) => ({ ...s, latencyMs: Date.now() - msg.at }));
        if (msg.type === 'error') setState((s) => ({ ...s, error: msg.message }));
      });

      ws.addEventListener('close', () => {
        if (socketRef.current === ws) {
          setState((s) => (s.status === 'error' ? s : { ...s, status: 'closed' }));
        }
      });

      ws.addEventListener('error', () => {
        if (socketRef.current === ws) {
          setState((s) => ({
            ...s,
            status: 'error',
            error: 'Could not reach the game server. Check that it is running, then try again.',
          }));
        }
      });
    },
    [send],
  );

  // Close the connection when the component goes away.
  useEffect(() => () => socketRef.current?.close(1000, 'Page closed'), []);

  return { ...state, join, leave };
}
