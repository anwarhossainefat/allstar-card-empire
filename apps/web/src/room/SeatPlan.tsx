import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { BOT_AVATARS, type ClientMessage, type RoomView } from '@ace/protocol';
import { seatAngle } from '../games/shared/TrickTable';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';
import './seatplan.css';

interface SeatPlanProps {
  room: RoomView;
  /** Four seats, two teams: partners sit opposite. */
  teams: boolean;
  send: (message: ClientMessage) => void;
  onClose: () => void;
}

interface Person {
  tag: string;
  name: string;
  avatar: string;
  offline: boolean;
  /** Null: only watching. */
  seat: number | null;
}

interface Drag {
  tag: string;
  /** Where the finger or mouse went down, and how far it has moved. */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** The seat it is over now. */
  over: number | null;
}

/** Moving less than this is a tap, not a drag. */
const DRAG_START_PX = 8;

/**
 * The host decides who sits where, on a picture of the table: tap someone and then a seat, or
 * drag them there, and the two swap places. People who are only watching can be swapped in.
 */
export function SeatPlan({ room, teams, send, onClose }: SeatPlanProps) {
  /** Tapped first: a person (their tag), or the number of a computer's seat. */
  const [picked, setPicked] = useState<string | number | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const justDragged = useRef(false);
  /** The last move, shown at once instead of waiting for the server's next room view. */
  const [moved, setMoved] = useState<{ room: RoomView; tag: string; seat: number } | null>(null);

  const n = room.seats.length;
  let people = peopleIn(room);
  if (moved?.room === room) people = movePerson(people, moved.tag, moved.seat);
  const at = (seat: number) => people.find((p) => p.seat === seat);
  const watchers = people.filter((p) => p.seat === null);

  const pickedPerson = people.find((p) => p.tag === picked);
  const pickedSeat = typeof picked === 'number' && picked < n && !at(picked) ? picked : null;
  const choosing = pickedPerson !== undefined || pickedSeat !== null || drag !== null;

  const place = (tag: string, seat: number) => {
    send({ type: 'placePlayer', tag, seat });
    setMoved({ room, tag, seat });
    setPicked(null);
  };

  const tapSeat = (seat: number) => {
    const here = at(seat);
    if (pickedPerson) {
      if (pickedPerson.seat === seat) setPicked(null);
      else place(pickedPerson.tag, seat);
    } else if (pickedSeat !== null && here) place(here.tag, pickedSeat);
    else if (pickedSeat === seat) setPicked(null);
    else setPicked(here ? here.tag : seat);
  };

  const tapWatcher = (tag: string) => {
    const seat = pickedPerson ? pickedPerson.seat : pickedSeat;
    if (seat !== null) place(tag, seat);
    else setPicked(picked === tag ? null : tag);
  };

  /** Mouse and finger handlers for a button that shows this person. */
  const draggable = (person: Person | undefined) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      justDragged.current = false;
      if (!person || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ tag: person.tag, x: e.clientX, y: e.clientY, dx: 0, dy: 0, over: null });
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!justDragged.current && Math.hypot(dx, dy) < DRAG_START_PX) return;
      justDragged.current = true;
      setDrag({ ...drag, dx, dy, over: seatUnder(e.clientX, e.clientY) });
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const seat = justDragged.current ? seatUnder(e.clientX, e.clientY) : null;
      if (person && seat !== null && seat !== person.seat) place(person.tag, seat);
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
  });

  /** A tap: a click that didn't end a drag. */
  const onTap = (action: () => void) => () => {
    if (!justDragged.current) action();
    justDragged.current = false;
  };

  const spot = (seat: number): CSSProperties => {
    const angle = seatAngle(seat, n);
    return { '--cos': Math.cos(angle), '--sin': Math.sin(angle) } as CSSProperties;
  };
  const dragStyle = (tag: string) =>
    drag?.tag === tag ? { transform: `translate(${drag.dx}px, ${drag.dy}px) scale(1.08)` } : {};

  let hint = 'Tap a player, then tap their new seat. Or drag them there.';
  if (pickedPerson) {
    const who = pickedPerson.tag === room.yourTag ? 'you' : pickedPerson.name;
    hint = `Now tap the seat where ${who} should sit.`;
  } else if (pickedSeat !== null) hint = `Now tap who should sit in seat ${pickedSeat + 1}.`;

  const title = teams ? 'Choose teams' : 'Choose seats';
  const clockwise = room.kind === 'twenty-nine' && room.config.direction === 'clockwise';

  return (
    <Modal title={title} onClose={onClose}>
      <div className="plan">
        <div className="plan-head">
          <h2>{title}</h2>
          <p className="plan-hint" role="status">
            {hint}
          </p>
        </div>

        <div
          className={`plan-table${n > 6 ? ' plan-table-many' : ''}${choosing ? ' plan-choosing' : ''}`}
        >
          <div className="plan-felt" aria-hidden="true">
            <PlayDirection clockwise={clockwise} />
          </div>
          {room.seats.map((_, seat) => {
            const here = at(seat);
            const on = here ? here === pickedPerson : pickedSeat === seat;
            const classes = ['plan-seat'];
            if (teams) classes.push(`plan-team-${seat % 2}`);
            if (on) classes.push('plan-picked');
            if (here && here.tag === drag?.tag) classes.push('plan-lifted');
            if (drag?.over === seat && here?.tag !== drag.tag) classes.push('plan-over');
            return (
              <button
                key={seat}
                type="button"
                className={classes.join(' ')}
                style={spot(seat)}
                data-seat={seat}
                aria-pressed={on}
                aria-label={`Seat ${seat + 1}${teams ? `, team ${(seat % 2) + 1}` : ''}: ${here?.name ?? 'computer player'}`}
                onClick={onTap(() => tapSeat(seat))}
                {...draggable(here)}
              >
                {/* Under every person there's a computer player, seen when the seat is empty. */}
                <Avatar id={BOT_AVATARS[room.options.botLevel]} className="plan-avatar" />
                <span className="plan-name">Computer</span>
                <span className="plan-number">{seat + 1}</span>
              </button>
            );
          })}
          {/* In a fixed order, whatever their seats, so each one glides to its new seat. */}
          {people
            .filter((p) => p.seat !== null)
            .sort((a, b) => (a.tag < b.tag ? -1 : 1))
            .map((p) => (
              <span
                key={p.tag}
                className={`plan-person${p === pickedPerson ? ' plan-picked' : ''}${drag?.tag === p.tag ? ' plan-dragging' : ''}`}
                style={{ ...spot(p.seat ?? 0), ...dragStyle(p.tag) }}
                aria-hidden="true"
              >
                <Avatar id={p.avatar} className="plan-avatar" />
                <span className="plan-name">{p.name}</span>
                {p.offline ? <span className="plan-offline">offline</span> : null}
              </span>
            ))}
        </div>

        <div className="plan-side">
          {teams ? (
            <ul className="plan-teams">
              {[0, 1].map((team) => (
                <li key={team}>
                  <span className={`team-tag team-tag-${team}`}>Team {team + 1}</span>
                  {teamText(at(team), at(team + 2))}
                </li>
              ))}
            </ul>
          ) : null}

          {watchers.length > 0 ? (
            <div className="plan-watchers">
              <h3>Watching</h3>
              {watchers.map((p) => (
                <button
                  key={p.tag}
                  type="button"
                  className={`plan-watcher${drag?.tag === p.tag ? ' plan-dragging' : ''}`}
                  style={dragStyle(p.tag)}
                  aria-pressed={p === pickedPerson}
                  onClick={onTap(() => tapWatcher(p.tag))}
                  {...draggable(p)}
                >
                  <Avatar id={p.avatar} className="plan-avatar" />
                  {p.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-quiet-dark"
              onClick={() => {
                setPicked(null);
                send({ type: 'shuffleSeats' });
              }}
            >
              Shuffle
            </button>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Everyone in the room: first those with a seat, then those watching. */
function peopleIn(room: RoomView): Person[] {
  const people: Person[] = [];
  room.seats.forEach(({ tag, name, avatar, connected }, seat) => {
    if (tag === null) return; // the computer's seat
    people.push({ tag, name: name ?? '', avatar: avatar ?? '', offline: !connected, seat });
  });
  for (const w of room.watchers) people.push({ ...w, offline: false, seat: null });
  return people.map((p) => (p.tag === room.yourTag ? { ...p, name: 'You' } : p));
}

/** "You and Nadia", "Nadia and the computer" */
function teamText(a: Person | undefined, b: Person | undefined): string {
  if (!a && !b) return 'Two computers';
  if (a && b) return `${a.name} and ${b.name}`;
  return `${(a ?? b)?.name} and the computer`;
}

/** The same swap as on the server: whoever sat there gets the old seat, or watches. */
function movePerson(people: Person[], tag: string, seat: number): Person[] {
  const old = people.find((p) => p.tag === tag)?.seat ?? null;
  return people.map((p) => {
    if (p.tag === tag) return { ...p, seat };
    return p.seat === seat ? { ...p, seat: old } : p;
  });
}

function seatUnder(x: number, y: number): number | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const seat = el.getAttribute('data-seat');
    if (seat !== null) return Number(seat);
  }
  return null;
}

/** Two arrows round the middle of the table: which way play goes. */
function PlayDirection({ clockwise }: { clockwise: boolean }) {
  return (
    <div className="plan-direction">
      <svg viewBox="0 0 100 100" className={clockwise ? 'plan-clockwise' : undefined}>
        <path d="M74 83 A41 41 0 0 0 74 17 M26 17 A41 41 0 0 0 26 83" />
        <path d="M84 20 L73 16 L75 28 M16 80 L27 84 L25 72" />
      </svg>
      <span>
        Play goes
        <br />
        this way
      </span>
    </div>
  );
}
