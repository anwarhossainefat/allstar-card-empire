import type { CSSProperties } from 'react';
import { useServerHealth } from './net/useServerHealth';
import { JoinByCode } from './JoinByCode';

interface GameTile {
  name: string;
  rules: string;
  players: string;
  href: string;
  /** A small fan of cards that stands for the game. */
  fan: readonly string[];
  /** A note on the fan (Judgement's bid). */
  badge?: string;
}

const GAMES: readonly GameTile[] = [
  {
    name: 'Call Bridge',
    rules: 'Call how many tricks you will win. Spades are always trump.',
    players: '3 to 6 players',
    href: '#/call-bridge',
    fan: ['AH', 'AC', 'AD', 'AS'],
  },
  {
    name: '29',
    rules: 'Win the bid, hide the trump. Jacks and nines rule the table.',
    players: '4 players, 2 teams',
    href: '#/29',
    fan: ['9H', 'JS', 'JH'],
  },
  {
    name: 'Judgement',
    rules: 'Bid exactly how many tricks you will take. Not one more.',
    players: '3 to 7 players',
    href: '#/judgement',
    // Counting down, like the hand that shrinks every round.
    fan: ['3H', '2H', 'AH'],
  },
  {
    name: 'Hearts',
    rules: 'Dodge every heart and the queen of spades, or take them all.',
    players: '3 to 6 players',
    href: '#/hearts',
    fan: ['KH', 'QS', 'AH'],
  },
  {
    name: 'Spades',
    rules: 'Bid with a partner, play spades as trump, and dare a nil bid.',
    players: '4 players, 2 teams',
    href: '#/spades',
    fan: ['QS', 'KS', 'AS'],
  },
];

const HEALTH_TEXT = {
  checking: 'Checking game server',
  online: 'Game server online',
  offline: 'Online play unavailable right now (playing the computer still works)',
} as const;

export function Home() {
  const health = useServerHealth();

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
          </div>
        </section>

        <section className="game-picker" aria-labelledby="games-title">
          <h2 id="games-title">Pick a game</h2>
          <ul className="game-grid">
            {GAMES.map((game) => (
              <li key={game.name}>
                <a className="game-tile" href={game.href}>
                  <span className="tile-fan" aria-hidden="true">
                    {game.fan.map((card, i) => (
                      <img
                        key={card}
                        src={`/cards/${card}.webp`}
                        alt=""
                        width={73}
                        height={102}
                        style={{ '--i': i - (game.fan.length - 1) / 2 } as CSSProperties}
                      />
                    ))}
                    {game.badge ? <span className="tile-badge">{game.badge}</span> : null}
                  </span>
                  <span className="tile-text">
                    <span className="tile-name">{game.name}</span>
                    <span className="tile-rules">{game.rules}</span>
                    <span className="tile-players">{game.players}</span>
                  </span>
                  <span className="tile-play">Play</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="game-picker-note">
            Every game has computer players and online rooms for friends. Pick one to choose your
            name, the rules, and who to play with.
          </p>
        </section>

        <JoinByCode />
      </main>

      <footer className="footer">
        <p>Allstar Card Empire. Built one game at a time.</p>
      </footer>
    </div>
  );
}
