import { DEFAULT_JUDGEMENT_CONFIG } from '@ace/judgement';
import { BANGLADESHI_CONFIG } from '@ace/twenty-nine';
import { describe, expect, it } from 'vitest';
import { makeConfig } from '@ace/call-bridge';
import {
  DEFAULT_AVATAR,
  kindOfConfig,
  ROOM_CODE_PATTERN,
  cleanNickname,
  normalizeRoomCode,
  parseClientMessage,
  randomPlayerId,
  randomRoomCode,
  sameNickname,
} from './index';

const id = 'a'.repeat(32);

describe('parseClientMessage', () => {
  it('accepts every valid message', () => {
    const config = makeConfig('bangladesh', 5, null);
    const valid = [
      { type: 'hello', playerId: id, name: 'Anwar', avatar: 'woman-hijab' },
      { type: 'setProfile', name: 'Efat', avatar: 'man-king' },
      { type: 'sit', seat: 2 },
      { type: 'setConfig', config },
      { type: 'start' },
      { type: 'action', action: { type: 'call', value: 3 } },
      { type: 'action', action: { type: 'play', card: 'TS' } },
      { type: 'action', action: { type: 'continue' } },
      { type: 'action', action: { type: 'end' } },
      { type: 'rematch' },
      { type: 'leave' },
      { type: 'ping', at: 1 },
      { type: 'setOptions', options: { turnSeconds: 30, botLevel: 'hard' } },
      { type: 'setOptions', options: { turnSeconds: null, botLevel: 'easy' } },
      { type: 'react', emoji: 0 },
    ];
    for (const msg of valid) expect(parseClientMessage(JSON.stringify(msg))).toEqual(msg);
  });

  it('rejects junk and lookalikes', () => {
    const bad = [
      'not json',
      'null',
      '[]',
      JSON.stringify({ type: 'hello', playerId: 'short', name: 'x' }),
      JSON.stringify({ type: 'setProfile', name: 7, avatar: 'man-king' }),
      JSON.stringify({ type: 'setProfile', name: 'Efat' }),
      JSON.stringify({ type: 'setProfile', name: 'Efat', avatar: 'bot-hard' }),
      JSON.stringify({ type: 'sit', seat: 1.5 }),
      JSON.stringify({ type: 'action', action: { type: 'play', card: '10S' } }),
      JSON.stringify({ type: 'action', action: { type: 'cheat' } }),
      JSON.stringify({ type: 'setConfig', config: { players: 4 } }),
      JSON.stringify({ type: 'deleteEverything' }),
      JSON.stringify({ type: 'setOptions', options: { turnSeconds: 5, botLevel: 'hard' } }),
      JSON.stringify({ type: 'setOptions', options: { turnSeconds: 30, botLevel: 'god' } }),
      JSON.stringify({ type: 'react', emoji: 99 }),
      'x'.repeat(5000),
    ];
    for (const raw of bad) expect(parseClientMessage(raw)).toBeNull();
  });

  it('gives older or odd hello messages the default avatar', () => {
    for (const avatar of [undefined, 'bot-hard', 'https://evil.example/x.png', 7]) {
      const msg = parseClientMessage(
        JSON.stringify({ type: 'hello', playerId: id, name: 'A', avatar }),
      );
      expect(msg).toEqual({ type: 'hello', playerId: id, name: 'A', avatar: DEFAULT_AVATAR });
    }
  });

  it('drops unknown extra config fields', () => {
    const config = { ...makeConfig('international'), evil: true };
    const msg = parseClientMessage(JSON.stringify({ type: 'setConfig', config }));
    expect(msg && msg.type === 'setConfig' && 'evil' in msg.config).toBe(false);
  });
});

describe('codes, ids and names', () => {
  it('makes valid room codes and player ids', () => {
    for (let i = 0; i < 50; i++) expect(randomRoomCode()).toMatch(ROOM_CODE_PATTERN);
    expect(randomPlayerId()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('normalizes typed room codes', () => {
    expect(normalizeRoomCode(' abc-123 ')).toBe('ABC123');
  });

  it('cleans nicknames', () => {
    expect(cleanNickname('  Anwar ')).toBe('Anwar');
    expect(cleanNickname('a\nb')).toBe('ab');
    expect(cleanNickname('   ')).toBeNull();
    expect(cleanNickname('x'.repeat(40))).toHaveLength(20);
  });

  it('compares nicknames the way people read them', () => {
    expect(sameNickname('Rafi', 'rafi')).toBe(true);
    // The same Bangla name, typed with the one-piece and the two-piece letter.
    expect(sameNickname('নাদি\u09DFা', 'নাদি\u09AF\u09BCা')).toBe(true);
    expect(sameNickname('Rafi', 'Rafin')).toBe(false);
  });
});

describe('Spades messages', () => {
  it('accepts bids, seat choices, shuffles and Spades rules', () => {
    expect(
      parseClientMessage(JSON.stringify({ type: 'action', action: { type: 'bid', value: 0 } })),
    ).toEqual({
      type: 'action',
      action: { type: 'bid', value: 0 },
    });
    expect(parseClientMessage('{"type":"placePlayer","tag":"k3x","seat":2}')).toEqual({
      type: 'placePlayer',
      tag: 'k3x',
      seat: 2,
    });
    expect(parseClientMessage('{"type":"placePlayer","tag":"k3x","seat":"2"}')).toBe(null);
    expect(parseClientMessage('{"type":"placePlayer","seat":2}')).toBe(null);
    expect(parseClientMessage('{"type":"shuffleSeats"}')).toEqual({ type: 'shuffleSeats' });
    const config = { target: 500, loseAt: -200, nil: true, bagLimit: 10, bagPenalty: 100 };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config }))).toEqual({
      type: 'setConfig',
      config,
    });
    expect(kindOfConfig(config)).toBe('spades');
  });
});

describe('Hearts messages', () => {
  it('accepts passes and Hearts rules, and rejects bad ones', () => {
    const pass = { type: 'action', action: { type: 'pass', cards: ['QS', 'AH', '2D'] } };
    expect(parseClientMessage(JSON.stringify(pass))).toEqual(pass);
    const tooMany = { type: 'action', action: { type: 'pass', cards: ['QS', 'AH', '2D', '3D'] } };
    expect(parseClientMessage(JSON.stringify(tooMany))).toBe(null);
    const junk = { type: 'action', action: { type: 'pass', cards: ['XX'] } };
    expect(parseClientMessage(JSON.stringify(junk))).toBe(null);
    const config = { players: 5, target: 150, passCount: 2, passCycle: 'left-right' };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config }))).toEqual({
      type: 'setConfig',
      config,
    });
    expect(kindOfConfig(config as never)).toBe('hearts');
    const bad = { ...config, passCycle: 'across' };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config: bad }))).toBe(null);
  });
});

describe('29 messages', () => {
  it('accepts 29 actions and rules', () => {
    for (const action of [
      { type: 'pass' },
      { type: 'ditto' },
      { type: 'trump', suit: 'H' },
      { type: 'seventh' },
      { type: 'joker' },
      { type: 'reverse' },
      { type: 'decide', yes: true },
      { type: 'ask' },
      { type: 'marriage' },
    ]) {
      expect(parseClientMessage(JSON.stringify({ type: 'action', action }))).toEqual({
        type: 'action',
        action,
      });
    }
    expect(
      parseClientMessage(JSON.stringify({ type: 'action', action: { type: 'trump', suit: 'X' } })),
    ).toBe(null);
    expect(
      parseClientMessage(JSON.stringify({ type: 'action', action: { type: 'decide', yes: 'y' } })),
    ).toBe(null);
    const config = { ...BANGLADESHI_CONFIG };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config }))).toEqual({
      type: 'setConfig',
      config,
    });
    expect(kindOfConfig(config)).toBe('twenty-nine');
  });
});

describe('Judgement messages', () => {
  it('accepts Judgement rules and moves', () => {
    const config = { ...DEFAULT_JUDGEMENT_CONFIG };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config }))).toEqual({
      type: 'setConfig',
      config,
    });
    expect(kindOfConfig(config)).toBe('judgement');
    const bad = { ...config, startCards: 20 };
    expect(parseClientMessage(JSON.stringify({ type: 'setConfig', config: bad }))).toBe(null);
    const action = { type: 'bid', value: 0 };
    expect(parseClientMessage(JSON.stringify({ type: 'action', action }))).toEqual({
      type: 'action',
      action,
    });
  });
});
