import { DurableObject } from 'cloudflare:workers';
import {
  parseClientMessage,
  type GameConfig,
  type RoomOptions,
  type ServerMessage,
} from '@ace/protocol';
import {
  RoomError,
  createRoom,
  disconnect,
  handleMessage,
  join,
  nextWake,
  phaseOf,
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
 * Saving: storage writes are what the free plan limits most (100,000 rows a day, and
 * each save or alarm change is one). So during play the room saves at most this often,
 * and important moments (joining, starting, rules, leaving, the game ending) save at once.
 * A pending save timer keeps the room awake, so it never goes to sleep unsaved.
 */
const SAVE_EVERY_MS = 4000;
/** Waits shorter than this (computer moves, trick pauses) use an in-memory timer. */
const SHORT_WAIT_MS = 8000;
/**
 * The backup alarm for short waits: it only matters if Cloudflare restarts the room, so
 * one alarm a little later is kept, and only moved when it no longer covers the next wait.
 */
const BACKUP_ALARM_SLACK_MS = 30_000;
const BACKUP_ALARM_RANGE_MS = 60_000;

/**
 * GameRoom: one Durable Object per room code. It is the referee:
 * it holds the deck and every hand, checks every move, and sends each
 * player only what they may see.
 *
 * - State is saved to the object's storage (see SAVE_EVERY_MS), so nothing is lost
 *   when Cloudflare puts an idle room to sleep (hibernation).
 * - Computer players and trick pauses run on an in-memory timer, with a storage alarm as
 *   a backup; longer waits (disconnect timeouts, cleanup) use the alarm alone.
 * - All the actual rules of the room live in roomLogic.ts.
 */
export class GameRoom extends DurableObject<Env> {
  private room: RoomState | null = null;
  /** Changes not saved yet, and the timer that will save them. */
  private dirty = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** The in-memory timer for the next short wait. */
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the storage alarm is set for (null: none). Read back after waking up. */
  private alarmAt: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Heartbeats ("ping") are answered by Cloudflare directly, without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<RoomState>('room');
      this.room = stored ? upgradeRoom(stored) : null;
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }

  /* ---------- Called by the Worker (RPC) ---------- */

  /** Creates the room. Returns false if this code is already in use. */
  async init(
    code: string,
    hostId: string,
    config: GameConfig,
    options: RoomOptions,
  ): Promise<boolean> {
    if (this.room) return false;
    this.room = createRoom(code, hostId, Date.now(), config, options);
    await this.saveNow();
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
    const phaseBefore = phaseOf(this.room);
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
    // Card plays, bids, other moves and a new name or picture are saved within a few seconds;
    // joining, starting, changing rules, leaving and the game ending are saved at once.
    const canWait = msg.type === 'action' || msg.type === 'setProfile';
    await this.commit(!canWait || phaseOf(this.room) !== phaseBefore);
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
    await this.commit(true);
  }

  /* ---------- Alarm: computer players, trick pauses, timeouts, cleanup ---------- */

  override async alarm(): Promise<void> {
    this.alarmAt = null; // A fired alarm is gone.
    await this.wake();
  }

  /** Runs whatever is due: computer moves, the end of a trick pause, timeouts, cleanup. */
  private async wake(): Promise<void> {
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = null;
    if (!this.room) return;
    const now = Date.now();
    if (shouldCleanUp(this.room, now)) {
      this.room = null;
      this.dirty = false;
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      await this.ctx.storage.deleteAll();
      this.alarmAt = null;
      return;
    }
    const before = this.room;
    const { room, changed } = tick(this.room, now);
    this.room = room;
    if (changed) await this.commit(phaseOf(room) !== phaseOf(before));
    else await this.schedule();
  }

  /* ---------- Helpers ---------- */

  /**
   * Tell everyone, save (now, or within SAVE_EVERY_MS), and set up the next wake-up.
   * A change of room phase (lobby → playing → finished) is always saved at once.
   */
  private async commit(urgent = false): Promise<void> {
    this.broadcast();
    if (urgent) await this.saveNow();
    else this.saveSoon();
    await this.schedule();
  }

  private async saveNow(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty = false;
    if (!this.room) return;
    try {
      await this.ctx.storage.put('room', this.room);
    } catch (err) {
      // Out of the free daily writes (or storage trouble): play goes on from memory.
      this.dirty = true;
      console.error('Could not save the room', err);
    }
  }

  private saveSoon(): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (this.dirty) void this.saveNow();
    }, SAVE_EVERY_MS);
  }

  private async schedule(): Promise<void> {
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = null;
    const at = this.room ? nextWake(this.room) : null;
    const now = Date.now();
    // Nothing to wait for: an alarm already set is left alone (deleting it would cost a
    // write; if it fires, the room just finds nothing to do).
    if (at === null) return;
    const due = Math.max(at, now + 10);
    if (due - now < SHORT_WAIT_MS) {
      this.wakeTimer = setTimeout(() => void this.wake(), due - now);
      // Backup alarm in case the room restarts: keep the one we have if it still covers this.
      const backup = this.alarmAt;
      const covers = backup !== null && backup >= due && backup <= due + BACKUP_ALARM_RANGE_MS;
      if (!covers) await this.setAlarm(due + BACKUP_ALARM_SLACK_MS);
    } else if (this.alarmAt !== due) {
      await this.setAlarm(due);
    }
  }

  /** Sets the storage alarm, skipping the write when nothing changes. */
  private async setAlarm(at: number): Promise<void> {
    if (at === this.alarmAt) return;
    try {
      await this.ctx.storage.setAlarm(at);
      this.alarmAt = at;
    } catch (err) {
      console.error('Could not set the alarm', err);
    }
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
