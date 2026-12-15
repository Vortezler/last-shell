# Decisions

Choices made while building v1 where the build plan was silent, or where the build deviates from it. Each has its reason.

## Changes requested after the plan

- **Player vs Bot.** The plan listed bots as out of scope; the user asked for a bot mode. It runs on the client with a local copy of the rules (`src/shared/engine.ts`, the same module that serves as the dev mock). It is available on the standalone site (**Play vs Bot**) and inside a Game Hub lobby page (**Practice vs bot**, no lobby or backend involved). Hub multiplayer matches still run only in SQL. The bot (`src/shared/bot.ts`) decides only from its own view: public counts, items, health and its own X-Ray result, never the shell order. Reason: a server-side bot would need SQL strategy code and a seat without an Auth user for a mode that has nothing to protect; a local bot keeps the backend and its budget untouched.
- **Repository visibility:** the repository was created private as asked, but GitHub Pages is not available for private repositories on the account's free plan, so with the user's approval it was made public.

## Rules

- **Shell counts:** a load has `n` = 2–8 shells; live = `round(n/2)` ± 1, clamped to 1…n−1. Keeps loads tense instead of 7 live/1 blank extremes. Both counts are shown at the load and stay visible in the HUD (always truthful: they track revealed shells and become "unknown" after a Polarity Switch).
- **Tripwire:** "cannot be stacked" = refused while a skip is already pending. "Used twice in a row" = after the opponent's turn is skipped, the same player cannot set another Tripwire in the turn they get back; the lock clears on the next real turn change.
- **Overcharge** cannot be stacked (refused while active). **Stim Patch** is refused at full health rather than wasted.
- **Polarity Switch after your own X-Ray** flips your X-Ray result too (you could deduce it anyway). Nobody else's knowledge changes.
- **Pry Bar on the last shell** triggers a new load; the turn continues.
- **Turn clock:** 45 s of decision time. The server deadline adds 5–10 s for the client's animations (50 s after a shot, 52 s after a load, 55 s at a round start); the bar counts the 45 s.
- **Both players' leases expire** during a match: the lobby closes with no winner. One expired lease forfeits.
- **Rematch:** after a match both players can consent to a rematch in the same lobby (same settings, new match id). The plan did not mention rematches; tic-tac-toe already uses consent-based rematches.
- **Items are public:** both players see both item rows, as on a real table.

## Server

- `shell_action` takes a seventh optional argument, `p_since`, so an action returns the events after the caller's last seen event. The six arguments from the plan are unchanged.
- The room's starting arena is resolved once (Random picks at start); settings lock at Start.
- Event log: the latest 200 events per lobby are kept; a view returns at most 64 after `p_since`. A client that falls further behind jumps to the current state.
- The migration (`20261215030000_last_shell_rooms.sql`) runs after the hub's `20261215013538_embedded_multiplayer_games` and replaces `dispatch_room_game` with that version plus a `last-shell` branch; no other branch changes.
- The catalog row ships with `playable=false`, as the plan says.

## Client

- **Shooting is two steps:** *Pick up the shotgun* raises it and starts the heartbeat and slow-motion beat; then *Shoot opponent*, *Shoot yourself* or *Put it down*. This makes "slow motion while a shot is being decided" literal. The opponent's shots get the same beat before firing.
- **Mouse only, no keyboard shortcuts.** Items are used by clicking them on the table (hover shows the description).
- **Performance:** internal resolution is capped at about 900 rendered lines and drops in 10% steps (to 55%) if frames average over 18.5 ms, then recovers. Bloom renders at quarter resolution. Measured on Intel UHD Graphics with `npm run check:performance` at 1920x1080: bunker 69, casino 65, ship 70, saloon 61 fps. The saloon uses an additive moonlight cone instead of a fourth light for this reason.
- **Assets:** the user allowed free packs from reputable sources. None were downloaded: the plan's look (flat-shaded low-poly, intensity from light and camera) was reached with code-built geometry, which keeps the build self-contained and license-simple. The only external asset is the CC0 shotgun the plan named.
- **Player arms** appear only while you hold the gun in the ready or aim-at-opponent pose; when aiming at yourself the gun faces the camera without arms.
- `?mock=<arena>` (dev server only) jumps straight into a bot match for that arena.

## Testing

- **No Docker on the build machine**, so local Supabase could not run. Instead:
  - `npm run test:sql` replays all hub migrations in PGlite (in-process Postgres 17 with pgcrypto) using the hub's own Auth/Realtime/cron stub approach, then runs 33 shared rule scenarios plus security, randomness and lifecycle tests against the real SQL. The same 33 scenarios run against the local engine.
  - `scripts/local-backend.ts` serves that database with the Supabase endpoints the hub page needs, so the hub's Playwright suite (`tests/browser/last-shell.spec.js`) ran a real two-player match from a hub lobby in every arena.
  - The hub's supabase-js integration test (`scripts/test-last-shell.mjs`) follows the existing suites and still needs to be run once against Docker-based local Supabase.
- Browser tests ran in installed Microsoft Edge (`channel: 'msedge'`) with GPU acceleration; Playwright's own Chromium build for 1.65.1 was not installed and was not downloaded.

## Hub integration

- Built on branch `add-last-shell` in a separate worktree, `Desktop/Game-Hub-last-shell`, so the existing checkout on `add-prop-hunt` was left untouched. Rebased onto `main` 4bf39fc (Prop Hunt and Sniper Duels) and registered in the hub's `src/embedded-games.js` behind `VITE_ENABLE_LAST_SHELL`; the room page stays Last Shell's own because its matches run on the server, not in the host's browser.
- The match frame opens automatically for both players when the match starts (and after a refresh); **Reopen match** brings it back if closed. The frame reuses the hub's existing full-screen match stage styles.
- Opened as Kumori1313/game-hub#4 from the Vortezler fork. No migration applied and no Actions variable set: those need the user's go-ahead because they touch a friend's shared project.
