import { DurableObject } from 'cloudflare:workers';
import type { CallBridgeConfig } from '@ace/call-bridge';
import { parseClientMessage, type RoomOptions, type ServerMessage } from '@ace/protocol';
import {
  RoomError,
  createRoom,
  disconnect,
  handleMessage,
  join,
  nextWake,
  reactionSeat,
  shouldCleanUp,
  tick,
  upgradeRoom,
  viewFor,
  type RoomState,
} from './roomLogic';

/** Remembered per WebSocket; survives hibernation. */
interface Attachment {
  playerId: string | null;
  /** When this connection last sent a reaction (to stop spamming). */
  lastReactAt?: number;
}

/** At most one reaction per player every 1.5 seconds. */
const REACTION_COOLDOWN_MS = 1500;

/**
 * GameRoom: one Durable Object per room code. It is the referee:
 * it holds the deck and every hand, checks every move, and sends each
 * player only what they may see.
 *
 * - State is saved to the object's storage after every change, so nothing is lost
 *   when Cloudflare puts an idle room to sleep (hibernation).
 * - Computer players, trick pauses and disconnect timeouts run on an alarm.
 * - All the actual rules of the room live in roomLogic.ts.
 */
export class GameRoom extends DurableObject<Env> {
  private room: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Heartbeats ("ping") are answered by Cloudflare directly, without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<RoomState>('room');
      this.room = stored ? upgradeRoom(stored) : null;
    });
  }

  /* ---------- Called by the Worker (RPC) ---------- */

  /** Creates the room. Returns false if this code is already in use. */
  async init(
    code: string,
    hostId: string,
    config: CallBridgeConfig,
    options: RoomOptions,
  ): Promise<boolean> {
    if (this.room) return false;
    this.room = createRoom(code, hostId, Date.now(), config, options);
    await this.save();
    await this.schedule();
    return true;
  }

  async exists(): Promise<boolean> {
    return this.room !== null;
  }

  /* ---------- WebSockets ---------- */

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies Attachment);
    if (!this.room) {
      this.send(server, { type: 'gone', reason: 'not-found' });
      server.close(4404, 'Room not found');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    if (!this.room) {
      this.send(ws, { type: 'gone', reason: 'not-found' });
      return;
    }
    const msg = parseClientMessage(raw);
    if (!msg) {
      this.send(ws, { type: 'error', message: 'Unrecognised message.' });
      return;
    }
    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', at: msg.at });
      return;
    }

    const attachment = ws.deserializeAttachment() as Attachment;
    const now = Date.now();
    try {
      if (msg.type === 'react') {
        if (!attachment.playerId) throw new RoomError('Join the room first.');
        const seat = reactionSeat(this.room, attachment.playerId);
        if (now - (attachment.lastReactAt ?? 0) < REACTION_COOLDOWN_MS) return;
        ws.serializeAttachment({ ...attachment, lastReactAt: now } satisfies Attachment);
        for (const other of this.ctx.getWebSockets()) {
          this.send(other, { type: 'reaction', seat, emoji: msg.emoji });
        }
        return;
      }
      if (msg.type === 'hello') {
        ws.serializeAttachment({ playerId: msg.playerId } satisfies Attachment);
        this.room = join(this.room, msg.playerId, msg.name, now, msg.avatar);
      } else {
        if (!attachment.playerId) throw new RoomError('Join the room first.');
        this.room = handleMessage(this.room, attachment.playerId, msg, now);
        if (msg.type === 'leave') {
          // Detach every connection of this player so their closing doesn't count as a disconnect.
          for (const other of this.socketsOf(attachment.playerId)) {
            other.serializeAttachment({ playerId: null } satisfies Attachment);
            this.send(other, { type: 'gone', reason: 'left' });
            other.close(1000, 'Left the room');
          }
        }
      }
    } catch (err) {
      if (err instanceof RoomError) {
        this.send(ws, { type: 'error', message: err.message });
        return;
      }
      throw err;
    }
    await this.commit();
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      // 1005/1006 are reserved codes that can't be sent back.
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'Goodbye');
    } catch {
      // Already closed.
    }
    await this.handleGone(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleGone(ws);
  }

  private async handleGone(ws: WebSocket): Promise<void> {
    const { playerId } = ws.deserializeAttachment() as Attachment;
    if (!this.room || !playerId) return;
    const stillHere = this.socketsOf(playerId).some((other) => other !== ws);
    if (stillHere) return;
    this.room = disconnect(this.room, playerId, Date.now());
    await this.commit();
  }

  /* ---------- Alarm: computer players, trick pauses, timeouts, cleanup ---------- */

  override async alarm(): Promise<void> {
    if (!this.room) return;
    const now = Date.now();
    if (shouldCleanUp(this.room, now)) {
      this.room = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    const { room, changed } = tick(this.room, now);
    this.room = room;
    if (changed) await this.commit();
    else await this.schedule();
  }

  /* ---------- Helpers ---------- */

  /** Save, tell everyone, and set the next alarm. */
  private async commit(): Promise<void> {
    await this.save();
    this.broadcast();
    await this.schedule();
  }

  private async save(): Promise<void> {
    if (this.room) await this.ctx.storage.put('room', this.room);
  }

  private async schedule(): Promise<void> {
    const at = this.room ? nextWake(this.room) : null;
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 10));
  }

  private broadcast(): void {
    if (!this.room) return;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const { playerId } = ws.deserializeAttachment() as Attachment;
      if (playerId) this.send(ws, { type: 'room', room: viewFor(this.room, playerId, now) });
    }
  }

  private socketsOf(playerId: string): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => (ws.deserializeAttachment() as Attachment).playerId === playerId);
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The socket is closing.
    }
  }
}
