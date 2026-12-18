import { useState } from 'react';
import { Hand } from './cards/Hand';
import { SuitIcon } from './cards/SuitShape';
import { useServerHealth } from './net/useServerHealth';
import { ConnectionCheck } from './ConnectionCheck';
import { dealDemo, type DemoMode } from './demo';

const GAMES = [
  {
    name: 'Call Bridge',
    rules: 'Bid how many tricks you will win. Spades are always trump.',
    players: '4 players',
    status: 'Building next',
  },
  {
    name: 'Spades',
    rules: 'Bid with a partner, play spades as trump, and dare a nil bid.',
    players: '4 players, 2 teams',
    status: 'Planned',
  },
  {
    name: 'Hearts',
    rules: 'Dodge every heart and the queen of spades, or take them all.',
    players: '4 players',
    status: 'Planned',
  },
  {
    name: '29',
    rules: 'Win the bid, pick a hidden trump. Jacks and nines rule the table.',
    players: '4 players, 2 teams',
    status: 'Planned',
  },
  {
    name: 'Judgement',
    rules: 'Call exactly how many tricks you will take. Not one more.',
    players: '3 to 7 players',
    status: 'Later',
  },
] as const;

const HEALTH_TEXT = {
  checking: 'Checking game server',
  online: 'Game server online',
  offline: 'Game server offline',
} as const;

export function App() {
  const health = useServerHealth();
  const [mode, setMode] = useState<DemoMode>('bridge');
  const [deal, setDeal] = useState(() => dealDemo('bridge'));

  const redeal = (nextMode: DemoMode = mode) => {
    setMode(nextMode);
    setDeal(dealDemo(nextMode));
  };

  return (
    <div className="page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Allstar Card Empire home">
          <span className="brand-mark" aria-hidden="true">
            <SuitIcon suit="S" />
          </span>
          <span className="brand-name">Allstar Card Empire</span>
        </a>
        <p className={`health health-${health}`} role="status">
          <span className="health-dot" aria-hidden="true" />
          {HEALTH_TEXT[health]}
        </p>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <h1 id="hero-title">All cards, everyone.</h1>
            <p className="lede">
              Play 29, Call Bridge, Hearts and Spades with friends wherever they are, or against the
              computer. No sign-up: pick a nickname and share an invite link.
            </p>
          </div>

          <div className="table">
            <Hand cards={deal.cards} dealKey={deal.seed} />

            <div className="deal-controls">
              <div className="segmented" role="radiogroup" aria-label="Deck">
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'bridge'}
                  onClick={() => redeal('bridge')}
                >
                  Bridge hand <small>13 of 52</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === 'twentynine'}
                  onClick={() => redeal('twentynine')}
                >
                  29 hand <small>8 of 32</small>
                </button>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => redeal()}>
                Deal again
              </button>
            </div>
            <p className="seed">
              Shuffle <code>{deal.seed.slice(0, 8)}</code>, sorted the way {deal.sortedFor} players
              hold them
            </p>
          </div>
        </section>

        <section className="scorepad" aria-labelledby="games-title">
          <h2 id="games-title">The games</h2>
          <p className="scorepad-note">
            One table at a time. Each game ships with online play and a computer opponent.
          </p>
          <table className="games">
            <thead>
              <tr>
                <th scope="col">Game</th>
                <th scope="col">How it plays</th>
                <th scope="col">Table</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {GAMES.map((game) => (
                <tr key={game.name}>
                  <th scope="row">{game.name}</th>
                  <td>{game.rules}</td>
                  <td className="nowrap">{game.players}</td>
                  <td>
                    <span className={`status status-${game.status.split(' ')[0]?.toLowerCase()}`}>
                      {game.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <ConnectionCheck />
      </main>

      <footer className="footer">
        <p>Allstar Card Empire, Phase 0 preview. Built one game at a time.</p>
      </footer>
    </div>
  );
}
