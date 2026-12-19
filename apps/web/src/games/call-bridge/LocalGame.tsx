import { useState } from 'react';
import { BOT_AVATARS } from '@ace/protocol';
import { getSavedAvatar } from '../../net/session';
import type { GameSession } from '../../App';
import { navigate } from '../../router';
import { exitGameMode } from '../../ui/gameMode';
import { CallBridgeTable, type TableController } from './Table';
import { HUMAN_SEAT, useLocalGame } from './useLocalGame';

/** You against computer players, all in this browser. */
export function LocalGame({
  session,
  onPlayAgain,
}: {
  session: GameSession;
  onPlayAgain: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const game = useLocalGame(session.config, session.playerName, paused, session.botLevel);

  const controller: TableController = {
    view: game.view,
    names: game.names,
    avatars: game.names.map((_, seat) =>
      seat === HUMAN_SEAT ? getSavedAvatar() : BOT_AVATARS[session.botLevel],
    ),
    seatNotes: game.names.map((_, seat) => (seat === HUMAN_SEAT ? null : 'bot')),
    me: HUMAN_SEAT,
    holding: game.holding,
    canEnd: true,
    call: game.call,
    play: game.play,
    nextRound: game.nextRound,
    endGame: game.endGame,
    setPaused,
  };

  const toSetup = () => {
    exitGameMode();
    navigate('/call-bridge');
  };

  return (
    <CallBridgeTable
      controller={controller}
      onLeave={toSetup}
      leaveWarning="This game will end and its scores won't be saved."
      gameOverActions={
        <>
          <button type="button" className="btn btn-quiet-dark" onClick={toSetup}>
            Change rules
          </button>
          <button type="button" className="btn btn-primary" onClick={onPlayAgain}>
            Play again
          </button>
        </>
      }
    />
  );
}
