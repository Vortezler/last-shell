# Last Shell

A turn-based 1v1 shotgun duel in low-poly 3D. Two players sit across a table. The shotgun holds a known number of live and blank shells in a secret order. Each turn you use items, then shoot yourself or your opponent.

- **Online:** play from a [Game Hub](https://kumori1313.github.io/game-hub/?game=last-shell) lobby. The hub owns identity, lobbies, codes and Start; the rules and the secret shell order live only in the hub's Supabase database. This site runs in the hub's frame and only ever receives its own player's view.
- **Player vs Bot:** open the site directly (<https://vortezler.github.io/last-shell/>) and choose **Play vs Bot**, or use **Practice vs bot** in a Game Hub lobby. Bot matches run locally and never touch the backend.

Last Shell is an original game. Its name, characters, arenas, items, art, interface and sounds were made for it.

## Rules

| | |
| --- | --- |
| Players | 2 |
| Health | 4 per round |
| Loads | 2–8 shells, at least one live and one blank; counts shown, order secret |
| Items | 2 random items per player per load, at most 6 held; reset between rounds |
| Turn | Use any number of items, then shoot yourself or your opponent (45 s clock; on timeout you shoot your opponent) |
| Shots | Live: −1 health (−2 overcharged), turn passes. Blank at yourself: keep your turn. Blank at opponent: turn passes |
| Match | 1 round, best of 3 (default) or best of 5; the loser of a round starts the next |

| Item | Effect |
| --- | --- |
| X-Ray Slide | Privately shows whether the chambered shell is live |
| Pry Bar | Ejects the chambered shell and shows it to both |
| Stim Patch | Restores 1 health, up to 4 |
| Tripwire | Opponent loses their next turn. Cannot be stacked or used twice in a row |
| Overcharge Coil | Your next shot does 2 damage if live. Spent either way |
| Polarity Switch | Flips the chambered shell between live and blank; not shown. Counts become unknown for the rest of the load |
| Hand Crank | Reshuffles the remaining shells |

Arenas: Flooded Bunker, Abandoned Casino, Storm Cargo Ship, Frontier Saloon. Settings include **Reduced flashing**, which softens flashes, shake and lightning.

## Develop

Node 22.12 or later.

```sh
npm ci
npm run dev            # http://127.0.0.1:5180/last-shell/  (?mock=bunker jumps into a bot match)
npm run build          # dist/ with the /last-shell/ base path
npm test               # engine, bot and shared rule scenarios
npm run test:sql       # the same scenarios plus security and lifecycle checks against the hub SQL
npm run test:browser   # standalone client in a browser (BROWSER_CHANNEL=msedge to use Edge)
npm run check:performance  # fps per arena at 1920x1080 (dev server running)
```

`npm run test:sql` replays every Game Hub migration into an in-process Postgres (PGlite) with the same Auth/Realtime/cron stubs the hub's own upgrade replay uses. It reads migrations from `HUB_DIR` (default `../../../Game-Hub-last-shell`, the hub worktree on branch `add-last-shell`). `npm run backend:local` serves that database on `http://127.0.0.1:54321` with the few Supabase endpoints the hub page uses, for full two-player browser tests without Docker. It is a test tool only; never point a deployed build at it.

## Layout

```
src/
  main.ts            entry: hub launch, bot mode, title screen
  game.ts            scene, input and the event-driven animation queue
  net/hub.ts         MessagePort bridge to the Game Hub page (exact origin checks)
  net/mock.ts        local server for Player vs Bot and the dev mock
  shared/view.ts     view shape shared with the SQL shell_view
  shared/engine.ts   local rules, mirroring the hub SQL
  shared/bot.ts      bot that decides only from its own view
  scene/             table, shotgun, opponent, items, effects
  arenas/            bunker, casino, ship, saloon
  ui/                hud, setup (title + how to play), results
  audio.ts           synthesized sound
tests/               engine scenarios, SQL suite (tests/sql), browser tests
```

The SQL rules, room adapter and hub page module are in the Game Hub repository (branch `add-last-shell`): `supabase/migrations/20261214120000_last_shell_rooms.sql`, `src/last-shell-room.js` and `docs/last-shell.md`.

See [DECISIONS.md](DECISIONS.md) for choices made during the build and [THIRD_PARTY.md](THIRD_PARTY.md) for asset sources.

## License

MIT. The shotgun model is CC0 (see `public/models/LICENSE-polyy-guns.txt`).
