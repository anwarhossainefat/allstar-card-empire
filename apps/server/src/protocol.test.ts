import { describe, expect, it } from 'vitest';
import { ROOM_CODE_PATTERN, cleanNickname, parseClientMessage } from './protocol';

describe('protocol', () => {
  it('accepts valid client messages', () => {
    expect(parseClientMessage('{"type":"hello","name":"Anwar"}')).toEqual({
      type: 'hello',
      name: 'Anwar',
    });
    expect(parseClientMessage('{"type":"ping","at":5}')).toEqual({ type: 'ping', at: 5 });
  });

  it('rejects junk', () => {
    for (const raw of ['not json', '42', 'null', '{"type":"hello"}', '{"type":"cheat"}']) {
      expect(parseClientMessage(raw)).toBeNull();
    }
  });

  it('cleans nicknames', () => {
    expect(cleanNickname('  Anwar  ')).toBe('Anwar');
    expect(cleanNickname('a\nb\tc')).toBe('abc');
    expect(cleanNickname('x'.repeat(50))).toHaveLength(20);
    expect(cleanNickname('   ')).toBeNull();
  });

  it('validates room codes', () => {
    expect(ROOM_CODE_PATTERN.test('ACE777')).toBe(true);
    expect(ROOM_CODE_PATTERN.test('ACE0O1')).toBe(false); // look-alike characters
    expect(ROOM_CODE_PATTERN.test('ACE77')).toBe(false);
  });
});
