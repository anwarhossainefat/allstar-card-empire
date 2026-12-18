import { DurableObject } from 'cloudflare:workers';
import { cleanNickname, parseClientMessage, type ServerMessage } from './protocol';

/** What we remember about each connection. Survives hibernation. */
interface Attachment {
  name: string | null;
}

/**
 * GameRoom: one instance per room code.
 *
 * Uses the WebSocket Hibernation API: when nobody is sending messages, Cloudflare
 * can put the room to sleep WITHOUT dropping connections, so idle rooms cost nothing.
 *
 * Phase 0: players can join, see who else is in the room, and ping the server.
 * Phase 2 adds seats, the lobby and real games.
 */
export class GameRoom extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const roomCode = new URL(request.url).searchParams.get('room') ?? '';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ name: null } satisfies Attachment);
    this.send(server, { type: 'welcome', roomCode, you: '' });

    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    const msg = parseClientMessage(raw);
    if (!msg) {
      this.send(ws, { type: 'error', message: 'Unknown message' });
      return;
    }

    switch (msg.type) {
      case 'ping':
        this.send(ws, { type: 'pong', at: msg.at });
        break;
      case 'hello': {
        const name = cleanNickname(msg.name);
        if (!name) {
          this.send(ws, { type: 'error', message: 'Please choose a nickname' });
          return;
        }
        ws.serializeAttachment({ name } satisfies Attachment);
        this.broadcastPresence();
        break;
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    // Code 1005/1006 are reserved and can't be sent back; use a normal close instead.
    ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Goodbye');
    this.broadcastPresence();
  }

  override async webSocketError(): Promise<void> {
    this.broadcastPresence();
  }

  private players(): string[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN)
      .map((ws) => (ws.deserializeAttachment() as Attachment | null)?.name)
      .filter((name): name is string => typeof name === 'string');
  }

  private broadcastPresence(): void {
    const message: ServerMessage = { type: 'presence', players: this.players() };
    for (const ws of this.ctx.getWebSockets()) this.send(ws, message);
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The socket is already closing; nothing to do.
    }
  }
}
