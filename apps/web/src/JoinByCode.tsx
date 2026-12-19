import { useState, type FormEvent } from 'react';
import { ROOM_CODE_LENGTH, ROOM_CODE_PATTERN, normalizeRoomCode } from '@ace/protocol';
import { navigate } from './router';

/** "Have a room code?" box on the home page. */
export function JoinByCode() {
  const [code, setCode] = useState('');
  const clean = normalizeRoomCode(code);
  const valid = ROOM_CODE_PATTERN.test(clean);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) navigate(`/room/${clean}`);
  };

  return (
    <section className="check" aria-labelledby="join-title">
      <h2 id="join-title">Join a friend's room</h2>
      <p>Got a 6-letter room code? Type it here. An invite link takes you straight in too.</p>
      <form className="check-form" onSubmit={submit}>
        <label htmlFor="room-code">Room code</label>
        <div className="check-row">
          <input
            id="room-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={ROOM_CODE_LENGTH + 2}
            placeholder="e.g. K7MQ2X"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="code-input"
          />
          <button type="submit" className="btn btn-primary" disabled={!valid}>
            Join room
          </button>
        </div>
      </form>
    </section>
  );
}
