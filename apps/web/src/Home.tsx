import { useState } from 'react';
import { Hand } from './cards/Hand';
import { useServerHealth } from './net/useServerHealth';
import { JoinByCode } from './JoinByCode';
import { dealDemo, type DemoMode } from './demo';

interface GameRow {
  name: string;
  rules: string;
  players: string;
  status: string;
  /** Missing while a game is still to come. */
  href?: string;
}

const GAMES: readonly GameRow[] = [
  {
    name: 'Call Bridge',
    rules: 'Call how many tricks you will win. Spades are always trump.',
    players: '3 to 6 players',
    status: 'Play now',
    href: '#/call-bridge',
  },
  {
    name: 'Spades',
    rules: 'Bid with a partner, play spades as trump, and dare a nil bid.',
    players: '4 players, 2 teams',
    status: 'Play now',
    href: '#/spades',
  },
  {
    name: 'Hearts',
    rules: 'Dodge every heart and the queen of spades, or take them all.',
    players: '3 to 6 players',
    status: 'Play now',
    href: '#/hearts',
  },
  {
    name: '29',
    rules: 'Win the bid, pick a hidden trump. Jacks and nines rule the table.',
    players: '4 players, 2 teams',
    status: 'Play now',
    href: '#/29',
  },
  {
    name: 'Judgement',
    rules: 'Call exactly how many tricks you will take. Not one more.',
    players: '3 to 7 players',
    status: 'Play now',
    href: '#/judgement',
  },
];

const HEALTH_TEXT = {
  checking: 'Checking game server',
  online: 'Game server online',
  offline: 'Online play unavailable right now (playing the computer still works)',
} as const;

export function Home() {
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
          <img
            className="brand-mark"
            src="/brand/crest-small.webp"
            alt=""
            width={112}
            height={112}
          />
          <span className="brand-name">Allstar Card Empire</span>
        </a>
        <p className={`health health-${health}`} role="status">
          <span className="health-dot" aria-hidden="true" />
          {HEALTH_TEXT[health]}
        </p>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <img
            className="hero-crest"
            src="/brand/crest.webp"
            alt="Allstar Card Empire crest: ACE under a jewelled crown"
            width={640}
            height={640}
          />
          <div className="hero-copy">
            <h1 id="hero-title">All cards, everyone.</h1>
            <p className="lede">
              Play 29, Call Bridge, Judgement, Hearts and Spades with friends wherever they are, or
              against the computer. No sign-up: pick a nickname and share an invite link.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary btn-large" href="#/call-bridge">
                Play Call Bridge
              </a>
              <span className="hero-note">Against the computer, or create a room for friends.</span>
            </div>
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
                  <th scope="row">{game.href ? <a href={game.href}>{game.name}</a> : game.name}</th>
                  <td>{game.rules}</td>
                  <td className="nowrap">{game.players}</td>
                  <td>
                    {game.href ? (
                      <a className="status status-play" href={game.href}>
                        {game.status}
                      </a>
                    ) : (
                      <span className="status">{game.status}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <JoinByCode />
      </main>

      <footer className="footer">
        <p>Allstar Card Empire. Built one game at a time.</p>
      </footer>
    </div>
  );
}
