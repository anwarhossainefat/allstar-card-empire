import { useState, type FormEvent, type ReactNode } from 'react';
import { BOT_LEVELS, BOT_LEVEL_NAMES, PRESET_NAMES, detectPreset } from '@ace/call-bridge';
import { TWENTY_NINE_PRESET_NAMES, detectTwentyNinePreset } from '@ace/twenty-nine';
import { SPADES_RULES_LINES, SpadesTable, type SpadesController } from '../games/spades';
import {
  TWENTY_NINE_RULES_LINES,
  TwentyNineRulesForm,
  TwentyNineTable,
  type TwentyNineController,
} from '../games/twenty-nine';
import {
  HEARTS_RULES_LINES,
  HeartsRulesForm,
  HeartsTable,
  type HeartsController,
} from '../games/hearts';
import {
  JUDGEMENT_RULES_LINES,
  JudgementRulesForm,
  JudgementTable,
  type JudgementController,
} from '../games/judgement';
import {
  BOT_AVATARS,
  DEFAULT_AVATAR,
  GAME_NAMES,
  REACTIONS,
  ROOM_CODE_PATTERN,
  TURN_TIMER_OPTIONS,
  cleanNickname,
  isHumanAvatar,
  type ClientMessage,
  type HumanAvatar,
  type RoomView,
} from '@ace/protocol';
import { navigate } from '../router';
import { getSavedAvatar, getSavedName, inviteLink, saveAvatar, saveName } from '../net/session';
import { Avatar, ComputerIcon, PencilIcon } from '../ui/Avatar';
import { AvatarPicker } from '../ui/AvatarPicker';
import { unavailableText } from '../net/limits';
import { useOnlineRoom, type ConnectionStatus, type Reaction } from '../net/useOnlineRoom';
import { TopBar } from '../ui/TopBar';
import { Field, Segmented } from '../ui/Form';
import { enterGameMode, exitGameMode } from '../ui/gameMode';
import { RulesForm } from '../games/call-bridge/RulesForm';
import { describeRules } from '../games/call-bridge/rulesText';
import { CallBridgeTable, type TableController } from '../games/call-bridge/Table';
import { ProfileDialog } from './ProfileDialog';
import '../games/shared/setup.css';
import '../games/shared/lobby.css';

/** The page at #/room/CODE: asks for a name if needed, then the lobby or the table. */
export function OnlineRoom({ code }: { code: string }) {
  const [name, setName] = useState<string | null>(() => cleanNickname(getSavedName()));

  if (!ROOM_CODE_PATTERN.test(code))
    return <RoomMessage title="That room code doesn't look right" />;
  if (!name) {
    return (
      <JoinForm
        code={code}
        onJoin={(chosen) => {
          saveName(chosen);
          setName(chosen);
        }}
      />
    );
  }
  return <ConnectedRoom code={code} name={name} />;
}

function ConnectedRoom({ code, name }: { code: string; name: string }) {
  const { room, status, error, send, reactions, turnDeadline } = useOnlineRoom(code, name);
  const [editingProfile, setEditingProfile] = useState(false);

  if (status === 'not-found') {
    return (
      <RoomMessage
        title={`Room ${code} doesn't exist`}
        text="It may have expired, or the code has a typo. Ask your friend for a new link."
      />
    );
  }
  if (status === 'left') return <RoomMessage title="You left the room" />;
  if (status === 'unavailable' && !room) {
    return <RoomMessage title="Online play is paused" text={unavailableText()} />;
  }
  if (!room) {
    return (
      <RoomMessage
        title={`Joining room ${code}…`}
        text={status === 'reconnecting' ? 'Still trying to connect.' : undefined}
        quiet
      />
    );
  }

  const leave = () => {
    send({ type: 'leave' });
    exitGameMode();
    navigate('/');
  };

  const you = room.you === null ? undefined : room.seats[room.you];
  const editProfile = () => setEditingProfile(true);
  const saveProfile = (newName: string, avatar: HumanAvatar) => {
    // Saved in the browser first: if the connection is down, they're sent on reconnecting.
    saveName(newName);
    saveAvatar(avatar);
    send({ type: 'setProfile', name: newName, avatar });
    setEditingProfile(false);
  };

  return (
    <>
      {room.phase === 'lobby' ? (
        <Lobby
          room={room}
          status={status}
          send={send}
          onLeave={leave}
          onEditProfile={editProfile}
        />
      ) : (
        <OnlineTable
          room={room}
          status={status}
          send={send}
          onLeave={leave}
          onEditProfile={editProfile}
          reactions={reactions}
          turnDeadline={turnDeadline}
        />
      )}
      {/* Here and not inside the lobby, so it stays open when the host starts the game. */}
      {editingProfile && you ? (
        <ProfileDialog
          name={you.name ?? ''}
          avatar={isHumanAvatar(you.avatar) ? you.avatar : DEFAULT_AVATAR}
          otherNames={room.seats.flatMap((s) => (s !== you && s.name ? [s.name] : []))}
          onSave={saveProfile}
          onClose={() => setEditingProfile(false)}
        />
      ) : null}
      {error ? (
        <p className="error-toast" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

interface RoomProps {
  room: RoomView;
  status: ConnectionStatus;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
  /** Opens the dialog to change your own name and picture. */
  onEditProfile: () => void;
}

function ConnectionBanner({ status }: { status: ConnectionStatus }) {
  if (status === 'unavailable') {
    return (
      <p className="connection-banner" role="status">
        {unavailableText()}
      </p>
    );
  }
  if (status !== 'reconnecting' && status !== 'connecting') return null;
  return (
    <p className="connection-banner" role="status">
      Connection lost. Reconnecting…
    </p>
  );
}

/* ---------- Lobby ---------- */

function Lobby({ room, status, send, onLeave, onEditProfile }: RoomProps) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(room.code);
  const host = room.seats.find((s) => s.host)?.name ?? 'the host';
  const canShare = typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link:', link);
    }
  };

  const share = () => {
    navigator
      .share({
        title: 'Allstar Card Empire',
        text: `Join my ${GAME_NAMES[room.kind]} table: ${room.code}`,
        url: link,
      })
      .catch(() => {});
  };

  const start = () => {
    void enterGameMode();
    send({ type: 'start' });
  };

  return (
    <div className="page">
      <TopBar>
        <button type="button" className="btn btn-quiet" onClick={onLeave}>
          Leave room
        </button>
      </TopBar>

      <main className="setup lobby">
        <h1>
          {GAME_NAMES[room.kind]}: room {room.code}
        </h1>
        <ConnectionBanner status={status} />

        <div className="setup-grid">
          <div className="lobby-main">
            <section className="invite" aria-labelledby="invite-title">
              <h2 id="invite-title">Invite friends</h2>
              <p>Send this link. Friends open it, type their name, and sit down.</p>
              <div className="invite-row">
                <input className="text-input" value={link} readOnly aria-label="Invite link" />
                <button type="button" className="btn btn-primary" onClick={copy}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                {canShare ? (
                  <button type="button" className="btn btn-outline-light" onClick={share}>
                    Share
                  </button>
                ) : null}
              </div>
              <p className="invite-code">
                Or tell them the code <strong>{room.code}</strong> to type on the home page.
              </p>
            </section>

            <LobbySeats room={room} send={send} onEditProfile={onEditProfile} />

            <section aria-labelledby="options-title" className="lobby-options">
              <h2 id="options-title">Room options</h2>
              {room.isHost ? (
                <>
                  <Field label="Turn timer">
                    <Segmented
                      label="Turn timer"
                      options={TURN_TIMER_OPTIONS.map((t) => ({
                        value: t,
                        label: t === null ? 'Off' : `${t}s`,
                      }))}
                      value={room.options.turnSeconds}
                      onChange={(turnSeconds) =>
                        send({ type: 'setOptions', options: { ...room.options, turnSeconds } })
                      }
                    />
                  </Field>
                  <Field label="Computer players">
                    <Segmented
                      label="Computer players"
                      options={BOT_LEVELS.map((l) => ({ value: l, label: BOT_LEVEL_NAMES[l] }))}
                      value={room.options.botLevel}
                      onChange={(botLevel) =>
                        send({ type: 'setOptions', options: { ...room.options, botLevel } })
                      }
                    />
                  </Field>
                  <p className="start-hint">
                    With a turn timer, the computer plays for anyone who runs out of time.
                  </p>
                </>
              ) : (
                <ul className="lobby-option-list">
                  <li>
                    Turn timer:{' '}
                    {room.options.turnSeconds === null
                      ? 'off'
                      : `${room.options.turnSeconds} seconds per turn`}
                  </li>
                  <li>Computer players: {BOT_LEVEL_NAMES[room.options.botLevel]}</li>
                </ul>
              )}
            </section>

            <div className="lobby-start">
              {room.isHost ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-large"
                    onClick={start}
                    disabled={room.you === null}
                  >
                    Start game
                  </button>
                  <p className="start-hint">
                    {room.seats.some((s) => s.kind === 'empty')
                      ? 'Empty seats will be played by the computer.'
                      : 'Everyone is seated.'}
                  </p>
                </>
              ) : (
                <p className="lobby-waiting">Waiting for {host} to start the game.</p>
              )}
            </div>
          </div>

          <LobbyRules room={room} send={send} />
        </div>
      </main>
    </div>
  );
}

/* ---------- Lobby seats: sit down, or (host) move people and shuffle ---------- */

function LobbySeats({
  room,
  send,
  onEditProfile,
}: Pick<RoomProps, 'room' | 'send' | 'onEditProfile'>) {
  /** Host only: the seat being moved, waiting for a destination. */
  const [moving, setMoving] = useState<number | null>(null);
  const teams = room.kind === 'spades' || room.kind === 'twenty-nine';
  const occupied = room.seats.filter((s) => s.kind === 'human').length;

  const choose = (i: number) => {
    if (moving === null) return;
    if (moving !== i) send({ type: 'swapSeats', a: moving, b: i });
    setMoving(null);
  };

  return (
    <section aria-labelledby="seats-title">
      <h2 id="seats-title">{teams ? 'Seats and teams' : 'Seats'}</h2>
      {teams ? (
        <p className="lobby-team-note">
          Partners sit opposite: <span className="team-tag team-tag-0">Team 1</span> is seats 1 and
          3, <span className="team-tag team-tag-1">Team 2</span> is seats 2 and 4.
          {room.isHost ? ' Use Move to put people together.' : ''}
        </p>
      ) : null}
      <ol className="lobby-seats">
        {room.seats.map((seat, i) => {
          const classes = ['lobby-seat'];
          if (i === room.you) classes.push('lobby-seat-you');
          if (moving === i) classes.push('lobby-seat-moving');
          if (teams) classes.push(`lobby-seat-team-${i % 2}`);
          return (
            <li key={i} className={classes.join(' ')}>
              <span className="lobby-seat-number">{i + 1}</span>
              <Avatar
                id={seat.avatar ?? BOT_AVATARS[room.options.botLevel]}
                className={seat.kind === 'human' ? 'lobby-avatar' : 'lobby-avatar lobby-avatar-bot'}
              />
              {seat.kind === 'human' ? (
                <span className="lobby-seat-name">
                  {seat.name}
                  {i === room.you ? ' (you)' : ''}
                  {seat.host ? <span className="lobby-chip">Host</span> : null}
                  {!seat.connected ? <span className="lobby-offline">offline</span> : null}
                  {i === room.you ? (
                    <button
                      type="button"
                      className="lobby-edit"
                      aria-label="Edit your name and picture"
                      onClick={onEditProfile}
                    >
                      <PencilIcon /> Edit
                    </button>
                  ) : null}
                </span>
              ) : (
                <span className="lobby-seat-empty">
                  <ComputerIcon /> Empty: a computer player will sit here
                </span>
              )}
              {teams ? (
                <span className={`team-tag team-tag-${i % 2}`}>Team {(i % 2) + 1}</span>
              ) : null}
              {room.isHost && moving !== null ? (
                moving === i ? (
                  <button
                    type="button"
                    className="btn btn-quiet lobby-sit"
                    onClick={() => setMoving(null)}
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary lobby-sit"
                    onClick={() => choose(i)}
                  >
                    {seat.kind === 'human' ? 'Swap here' : 'Move here'}
                  </button>
                )
              ) : room.isHost && seat.kind === 'human' ? (
                <button
                  type="button"
                  className="btn btn-quiet lobby-sit"
                  onClick={() => setMoving(i)}
                >
                  Move
                </button>
              ) : seat.kind === 'empty' ? (
                <button
                  type="button"
                  className="btn btn-quiet lobby-sit"
                  onClick={() => send({ type: 'sit', seat: i })}
                >
                  {room.you === null ? 'Sit here' : 'Move here'}
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {room.isHost && moving !== null ? (
        <p className="lobby-watching" role="status">
          Choose where {room.seats[moving]?.name ?? 'they'} should sit.
        </p>
      ) : null}
      {room.isHost && occupied >= 2 ? (
        <button
          type="button"
          className="btn btn-outline-light lobby-shuffle"
          onClick={() => {
            setMoving(null);
            send({ type: 'shuffleSeats' });
          }}
        >
          {teams ? 'Shuffle teams' : 'Shuffle seats'}
        </button>
      ) : null}
      {room.watching > 0 ? (
        <p className="lobby-watching">
          {room.watching} {room.watching === 1 ? 'person is' : 'people are'} watching.
        </p>
      ) : null}
      {room.you === null ? (
        <p className="lobby-watching">
          The table is full, so you're watching.
          {room.kind === 'call-bridge' || room.kind === 'hearts' || room.kind === 'judgement'
            ? ' Ask the host for a bigger table to play.'
            : ''}
        </p>
      ) : null}
    </section>
  );
}

/* ---------- Lobby rules: each game shows its own ---------- */

function LobbyRules({ room, send }: Pick<RoomProps, 'room' | 'send'>) {
  if (room.kind === 'judgement') {
    return (
      <section className="setup-panel" aria-labelledby="lobby-rules-title">
        <h2 id="lobby-rules-title">Judgement rules</h2>
        {room.isHost ? (
          <JudgementRulesForm
            config={room.config}
            onChange={(config) => send({ type: 'setConfig', config })}
          />
        ) : null}
        <ul className={`rules-list rules-list-dark${room.isHost ? ' lobby-rules-summary' : ''}`}>
          {JUDGEMENT_RULES_LINES(room.config).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    );
  }
  if (room.kind === 'hearts') {
    return (
      <section className="setup-panel" aria-labelledby="lobby-rules-title">
        <h2 id="lobby-rules-title">Hearts rules</h2>
        {room.isHost ? (
          <HeartsRulesForm
            config={room.config}
            onChange={(config) => send({ type: 'setConfig', config })}
          />
        ) : null}
        <ul className={`rules-list rules-list-dark${room.isHost ? ' lobby-rules-summary' : ''}`}>
          {HEARTS_RULES_LINES(room.config).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    );
  }
  if (room.kind === 'twenty-nine') {
    return (
      <section className="setup-panel" aria-labelledby="lobby-rules-title">
        <h2 id="lobby-rules-title">
          29 rules: {TWENTY_NINE_PRESET_NAMES[detectTwentyNinePreset(room.config)]}
        </h2>
        {room.isHost ? (
          <TwentyNineRulesForm
            config={room.config}
            onChange={(config) => send({ type: 'setConfig', config })}
          />
        ) : null}
        <ul className={`rules-list rules-list-dark${room.isHost ? ' lobby-rules-summary' : ''}`}>
          {TWENTY_NINE_RULES_LINES(room.config).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    );
  }
  if (room.kind === 'spades') {
    return (
      <section className="setup-panel" aria-labelledby="lobby-rules-title">
        <h2 id="lobby-rules-title">Spades rules</h2>
        <ul className="rules-list rules-list-dark">
          {SPADES_RULES_LINES(room.config).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section className="setup-panel" aria-labelledby="lobby-rules-title">
      <h2 id="lobby-rules-title">
        {room.isHost ? 'Rules' : `Rules: ${PRESET_NAMES[detectPreset(room.config)]}`}
      </h2>
      {room.isHost ? (
        <RulesForm
          config={room.config}
          onChange={(config) => send({ type: 'setConfig', config })}
        />
      ) : (
        <ul className="rules-list rules-list-dark">
          {describeRules(room.config).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- In game ---------- */

function OnlineTable({
  room,
  status,
  send,
  onLeave,
  onEditProfile,
  reactions,
  turnDeadline,
}: RoomProps & { reactions: Reaction[]; turnDeadline: number | null }) {
  const action = (a: Extract<ClientMessage, { type: 'action' }>['action']) =>
    send({ type: 'action', action: a });
  const host = room.seats.find((s) => s.host)?.name ?? 'the host';

  const shared = {
    names: room.seats.map((s) => s.name ?? 'Empty seat'),
    avatars: room.seats.map((s) => s.avatar ?? BOT_AVATARS[room.options.botLevel]),
    me: room.you,
    holding: room.holding,
    seatNotes: room.seats.map((s) => (s.kind === 'bot' ? 'bot' : s.away ? 'away' : null)),
    turnDeadline,
    reactions:
      room.you === null
        ? undefined
        : {
            items: reactions,
            choices: REACTIONS,
            send: (emoji: number) => send({ type: 'react', emoji }),
          },
    editProfile: onEditProfile,
    play: (card: Parameters<TableController['play']>[0]) => action({ type: 'play', card }),
    nextRound: () => action({ type: 'continue' }),
  } as const;

  const tableProps = {
    banner: <ConnectionBanner status={status} />,
    onLeave,
    leaveWarning:
      'A computer player will take over your seat. You can come back with the invite link.',
    gameOverActions: (
      <OnlineGameOverActions isHost={room.isHost} host={host} send={send} onLeave={onLeave} />
    ),
  };

  if (room.kind === 'hearts') {
    if (!room.game) return null;
    const controller: HeartsController = {
      ...shared,
      view: room.game,
      pass: (cards) => action({ type: 'pass', cards }),
    };
    return <HeartsTable controller={controller} {...tableProps} />;
  }

  if (room.kind === 'judgement') {
    if (!room.game) return null;
    const controller: JudgementController = {
      ...shared,
      view: room.game,
      bid: (value) => action({ type: 'bid', value }),
    };
    return <JudgementTable controller={controller} {...tableProps} />;
  }

  if (room.kind === 'twenty-nine') {
    if (!room.game) return null;
    const controller: TwentyNineController = { ...shared, view: room.game, send: action };
    return <TwentyNineTable controller={controller} {...tableProps} />;
  }

  if (room.kind === 'spades') {
    if (!room.game) return null;
    const controller: SpadesController = {
      ...shared,
      view: room.game,
      bid: (value) => action({ type: 'bid', value }),
    };
    return <SpadesTable controller={controller} {...tableProps} />;
  }

  if (!room.game) return null;
  const controller: TableController = {
    ...shared,
    view: room.game,
    canEnd: room.isHost,
    call: (value) => action({ type: 'call', value }),
    endGame: () => action({ type: 'end' }),
  };
  return <CallBridgeTable controller={controller} {...tableProps} />;
}

function OnlineGameOverActions({
  isHost,
  host,
  send,
  onLeave,
}: {
  isHost: boolean;
  host: string;
  send: (message: ClientMessage) => void;
  onLeave: () => void;
}): ReactNode {
  if (isHost) {
    return (
      <>
        <button type="button" className="btn btn-quiet-dark" onClick={onLeave}>
          Leave room
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            exitGameMode();
            send({ type: 'rematch' });
          }}
        >
          Back to the lobby
        </button>
      </>
    );
  }
  return (
    <>
      <p className="modal-wait">Waiting for {host} to set up the next game.</p>
      <button type="button" className="btn btn-quiet-dark" onClick={onLeave}>
        Leave room
      </button>
    </>
  );
}

/* ---------- Join form and messages ---------- */

function JoinForm({ code, onJoin }: { code: string; onJoin: (name: string) => void }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(getSavedAvatar);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanNickname(name);
    if (clean) onJoin(clean);
  };
  return (
    <div className="page">
      <TopBar />
      <main className="setup join">
        <h1>Join room {code}</h1>
        <p className="setup-lede">You've been invited to a card game. Pick a name and a picture.</p>
        <form className="join-form" onSubmit={submit}>
          <label className="name-field" htmlFor="join-name">
            Your name
          </label>
          <input
            id="join-name"
            className="text-input"
            value={name}
            maxLength={20}
            placeholder="e.g. Efat"
            autoComplete="nickname"
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
          <AvatarPicker
            value={avatar}
            onChange={(a) => {
              setAvatar(a);
              saveAvatar(a);
            }}
          />
          <button
            type="submit"
            className="btn btn-primary btn-large"
            disabled={!cleanNickname(name)}
          >
            Join the table
          </button>
        </form>
      </main>
    </div>
  );
}

function RoomMessage({ title, text, quiet }: { title: string; text?: string; quiet?: boolean }) {
  return (
    <div className="page">
      <TopBar />
      <main className="setup join">
        <h1>{title}</h1>
        {text ? <p className="setup-lede">{text}</p> : null}
        {quiet ? null : (
          <p>
            <a className="btn btn-primary" href="#/">
              Go to the home page
            </a>
          </p>
        )}
      </main>
    </div>
  );
}
