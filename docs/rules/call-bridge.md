# Call Bridge rules in ACE

Call Bridge (also called Call Break) is a trick-taking game for players who each play alone. Spades are always trump. Before each round, every player calls how many tricks they will win.

The rules differ between regions, so every difference is a setting. The host picks a preset and can change any setting (Custom).

## Same in every preset

- 3 to 6 players (the engine supports up to 8), each playing alone.
- Cards rank A K Q J 10 9 8 7 6 5 4 3 2. Spades beat every other suit.
- The deal and the play go counter-clockwise. The deal passes to the next player each round.
- The player after the dealer calls first and leads the first trick. Any card may be led, including a spade.
- You must follow the suit that was led if you can.
- The trick goes to the highest spade, or if no spade was played, the highest card of the led suit.

### Cards removed for other table sizes

Cards are removed in the order 2♣, 2♦, 2♥, 2♠ until the deck splits evenly. No other spade is ever removed.

| Players | Cards each | Removed     | Big call at |
| ------- | ---------- | ----------- | ----------- |
| 3       | 17         | 2♣          | 11+         |
| 4       | 13         | none        | 8+          |
| 5       | 10         | 2♣ 2♦       | 6+          |
| 6       | 8          | 2♣ 2♦ 2♥ 2♠ | 5+          |
| 7       | 7          | 2♣ 2♦ 2♥    | 5+          |
| 8       | 6          | 2♣ 2♦ 2♥ 2♠ | 4+          |

A big call is 60% of the tricks or more, rounded up. When made, it scores 13.

## Presets

| Setting                                           | International                                                 | Bangladesh classic                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Scoring                                           | At least your call: +call, +0.1 per extra trick. Short: −call | Exactly your call or one more: +call. Otherwise: −call                                |
| Lowest call                                       | 1                                                             | 2                                                                                     |
| Highest call                                      | All tricks in the hand                                        | All tricks in the hand                                                                |
| Big call scores 13                                | Yes                                                           | Yes                                                                                   |
| Must beat when following suit                     | Yes                                                           | No (you may play low and keep your big card)                                          |
| Must trump when out of the led suit               | Yes (a spade that beats the trick, if you have one)           | No (play any card)                                                                    |
| Side-off announcement                             | Off                                                           | On: before calling, the game names everyone missing a suit, without saying which suit |
| Redeals (no spades, no face cards, calls too low) | Available, off by default                                     | None                                                                                  |
| Rounds                                            | Host chooses (3, 5, 10 or until you stop)                     | Host chooses                                                                          |

The "calls too low" redeal triggers when all calls add up to less than 10 with 4 players (scaled for other table sizes).

## Computer players

| Level  | How it plays                                                                                                                                                     |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Easy   | Calls roughly, and about a third of the time plays a random legal card                                                                                           |
| Normal | Counts played cards, aims to make its call exactly, dumps high cards once it has enough                                                                          |
| Hard   | Everything Normal does, plus it remembers who is out of which suit, and in the last 7 tricks it imagines many possible deals and picks the card that scores best |

## Online room options (host, in the lobby)

- **Turn timer:** Off, 20, 30 or 60 seconds. When time runs out, the computer plays for that player.
- **Computer players:** the level used for empty seats.
- A player who goes offline gets 30 seconds, then the computer plays for them until they return.

## Where this lives in the code

- `packages/games/call-bridge/src/config.ts`: settings, presets, deck sizes, thresholds
- `packages/games/call-bridge/src/rules.ts`: legal plays, trick winner, scoring
- `packages/games/call-bridge/src/game.ts`: the full game as a state machine
- `packages/games/call-bridge/src/ai.ts`: the computer player
