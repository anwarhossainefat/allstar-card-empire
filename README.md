# Allstar Card Empire (ACE)

**All Cards, Everyone.** Play 29, Call Bridge, Hearts, Spades and more online with friends from anywhere, or against the computer.

## Project layout

```
allstar-card-empire/
├── apps/
│   ├── web/            React website (Vite)
│   └── server/         Cloudflare Worker: website, API, and one Durable Object per game room
├── packages/
│   ├── engine-core/    Cards, decks, seeded shuffle, dealing, the game plugin contract
│   ├── protocol/       Messages between browsers and game rooms (shared by web and server)
│   └── games/
│       └── call-bridge/  Call Bridge rules (all regional presets) and the computer player
├── docs/rules/         Plain-language rules for each game
└── .github/workflows/  CI: type-check, lint, test and build on every push
```

Each game gets its own folder under `packages/games/`.

## Everyday commands

Run these from the project folder.

| Command        | What it does                                                          |
| -------------- | --------------------------------------------------------------------- |
| `pnpm install` | Install everything (first time, and after pulling new dependencies)   |
| `pnpm dev`     | Start the website and game server locally. Open http://localhost:5173 |
| `pnpm test`    | Run all tests                                                         |
| `pnpm check`   | Type-check, lint and test (do this before every commit)               |
| `pnpm format`  | Auto-format all files                                                 |
| `pnpm release` | Build and deploy to Cloudflare (the live site)                        |

Stop `pnpm dev` with **Control + C**.

## How it works

- **The server is the referee.** Each room is a Cloudflare Durable Object that holds the deck and every hand. Browsers only ever receive what that player is allowed to see.
- **Rules are pure TypeScript.** Game logic lives in `packages/` with no UI or network code, so the server, the browser (vs-AI mode) and tests all share it.
- **Rooms survive hiccups.** Room state is saved after every move. If a player drops, a computer player covers their turns after 30 seconds, and they get their seat back when they return.
- **Every shuffle has a seed.** The same seed always gives the same deal, so any game can be replayed exactly.

## Roadmap

- [x] Phase 0: foundation, card design, first deploy
- [x] Phase 1: Call Bridge vs AI (International, Bangladesh classic and Custom rules, 3–6 players)
- [x] Phase 2: online rooms with invite links, lobby, computer players for empty seats, reconnects
- [x] Phase 3: polish (card animations, sounds with mute, emoji reactions, turn timer, Easy / Normal / Hard computer players)
- [ ] Phase 4+: Spades, Hearts, 29, Judgement
