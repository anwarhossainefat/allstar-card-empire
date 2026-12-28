import {
  DEFAULT_AVATAR,
  isHumanAvatar,
  randomPlayerId,
  type GameConfig,
  type HumanAvatar,
  type RoomOptions,
} from '@ace/protocol';
import { isUnavailable, unavailableText } from './limits';
import { storage } from '../router';

const PLAYER_ID_KEY = 'ace.playerId';
const NAME_KEY = 'ace.playerName';
const AVATAR_KEY = 'ace.avatar';

let memoryId: string | null = null;

/**
 * Your browser's player id: a random key that tells a room "this is the same person"
 * when you refresh or reconnect. It's like a seat ticket, so it's never shown to others.
 */
export function getPlayerId(): string {
  const saved = storage.get<string | null>(PLAYER_ID_KEY, null);
  if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
  memoryId ??= randomPlayerId();
  storage.set(PLAYER_ID_KEY, memoryId);
  return memoryId;
}

/** Your name and picture too, for browsers that block saving: kept until the page closes. */
let memoryName = '';
let memoryAvatar: HumanAvatar = DEFAULT_AVATAR;

export function getSavedName(): string {
  return storage.get(NAME_KEY, memoryName);
}

export function saveName(name: string): void {
  memoryName = name.trim();
  storage.set(NAME_KEY, memoryName);
}

export function getSavedAvatar(): HumanAvatar {
  const saved = storage.get<unknown>(AVATAR_KEY, memoryAvatar);
  return isHumanAvatar(saved) ? saved : DEFAULT_AVATAR;
}

export function saveAvatar(avatar: HumanAvatar): void {
  memoryAvatar = avatar;
  storage.set(AVATAR_KEY, avatar);
}

/** Creates an online room on the server and returns its code. */
/** Creates an online room for these rules (Call Bridge or Spades rules). */
export async function createOnlineRoom(config: GameConfig, options: RoomOptions): Promise<string> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ playerId: getPlayerId(), config, options }),
  });
  const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
  if (isUnavailable(res.status, data.error)) throw new Error(unavailableText());
  if (!res.ok || !data.code) throw new Error(data.error ?? 'Could not create a room.');
  return data.code;
}

/** Does this room exist? 'unavailable' when the server can't reach rooms right now. */
export async function checkRoom(code: string): Promise<'yes' | 'no' | 'unavailable'> {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
    const data = (await res.json().catch(() => ({}))) as { exists?: boolean; error?: string };
    if (isUnavailable(res.status, data.error)) return 'unavailable';
    if (!res.ok) return 'no';
    return data.exists === true ? 'yes' : 'no';
  } catch {
    return 'unavailable'; // Offline, or the server didn't answer.
  }
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/#/room/${code}`;
}
