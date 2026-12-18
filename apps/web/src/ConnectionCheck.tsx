import { useState, type FormEvent } from 'react';
import { useRoom } from './net/useRoom';

/** Fixed room for the Phase 0 test. Real rooms get random codes in Phase 2. */
const TEST_ROOM = 'ACE777';

/**
 * Proves the whole online pipeline works: browser -> Worker -> Durable Object -> back.
 * Open the site on two devices, join, and you'll see each other appear.
 */
export function ConnectionCheck() {
  const room = useRoom();
  const [nickname, setNickname] = useState('');
  const inRoom = room.status === 'connecting' || room.status === 'connected';

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (inRoom) {
      room.leave();
    } else if (nickname.trim()) {
      room.join(TEST_ROOM, nickname.trim());
    }
  };

  return (
    <section className="check" aria-labelledby="check-title">
      <h2 id="check-title">Check the connection</h2>
      <p>
        Join the test room from two devices, like your laptop and your phone. Each one should see
        the other appear within a second.
      </p>

      <form className="check-form" onSubmit={onSubmit}>
        <label htmlFor="nickname">Nickname</label>
        <div className="check-row">
          <input
            id="nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={20}
            placeholder="e.g. Anwar"
            autoComplete="nickname"
            disabled={inRoom}
          />
          <button type="submit" className="btn btn-primary" disabled={!inRoom && !nickname.trim()}>
            {inRoom ? 'Leave test room' : 'Join test room'}
          </button>
        </div>
      </form>

      <div className="check-result" aria-live="polite">
        {room.status === 'connecting' && <p>Connecting to room {TEST_ROOM}…</p>}
        {room.status === 'connected' && (
          <>
            <p>
              In room {TEST_ROOM}: <strong>{room.players.join(', ') || 'just you'}</strong>
            </p>
            {room.latencyMs !== null && <p className="muted">Round trip {room.latencyMs} ms</p>}
          </>
        )}
        {room.status === 'closed' && <p>Disconnected from the test room. Join again to retry.</p>}
        {room.error && <p className="error">{room.error}</p>}
      </div>
    </section>
  );
}
