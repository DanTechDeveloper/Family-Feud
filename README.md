# Survey Showdown

An original live party survey game: two teams, five answers, three strikes and one big steal. The host runs the board from one screen; players join from their phones with just a room code and a display name.

> Survey Showdown is an original party game. It is not affiliated with any TV survey show, and all starter questions are fictional.

## Quick start

Requires **Node.js 22.5 or newer** (the local backend uses the built-in `node:sqlite` module). Tested on Node 22.23.1.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. To play across devices on the same network, use the Network URL printed by Vite and share `http://<your-lan-ip>:3000/?room=CODE`.

| Script              | What it does                            |
| ------------------- | --------------------------------------- |
| `npm run dev`       | Start the dev server on port 3000       |
| `npm run build`     | Build client and SSR server bundles     |
| `npm run preview`   | Serve the production build on port 3000 |
| `npm run typecheck` | TypeScript check (`tsc --noEmit`)       |
| `npm test`          | Run all Vitest tests                    |
| `npm run lint`      | ESLint                                  |
| `npm run check`     | Prettier check                          |
| `npm run format`    | Format the repository with Prettier     |

### Environment variables

| Variable                         | Default                             | Purpose                                                               |
| -------------------------------- | ----------------------------------- | --------------------------------------------------------------------- |
| `SURVEY_SHOWDOWN_DB`             | `.data/survey-showdown.db`          | SQLite database file for rooms                                        |
| `SURVEY_SHOWDOWN_SESSION_SECRET` | generated in `.data/session-secret` | HMAC secret that signs the anonymous session cookie                   |
| `SURVEY_SHOWDOWN_SECURE_COOKIE`  | unset                               | Set to `true` when serving over HTTPS to add the `Secure` cookie flag |

`.data/` and the SQLite database are git-ignored.

### Exploring the whole game locally (`SEED5`)

In dev mode, the server automatically seeds one fixed demo room, **`SEED5`**, the first time it starts: a full 12-seat lobby (`Demo Host` + 11 fictional players) auto-balanced to 6v6. It is stored in the same SQLite database as every other room and is only created when missing, so your progress survives dev-server restarts.

1. Run `npm run dev` and open `http://localhost:3000/?room=SEED5` (the landing page also links to it in dev).
2. Pick any seat — `Demo Host` or any seeded player — to set this browser's session to that seat.
3. In the lobby or game screen, use the **Demo seat bar** to switch seats (**Play as**) or recreate the fresh 12-seat lobby (**Reset demo**). Switch to a player on the active team to send guesses, then switch back to the host to judge them.
4. Resetting recreates `SEED5` only; other rooms are untouched. Delete `.data/` (or your `SURVEY_SHOWDOWN_DB` file) to wipe every room and the session secret.

The seed room and seat switcher are **dev-only and localhost-only**:

- Auto-seeding is off in production builds (`npm run build` / `npm run preview`).
- Demo server functions reject requests unless the server is a dev build and the request host is `localhost`, `127.0.0.1` or `[::1]`; they also only operate on `SEED5`.
- The normal **Create a room** / **Join with a code** flow is unchanged, so use that for real multi-device/LAN testing.

## How a game flows

1. The host creates a room and gets a 5-character code (alphabet excludes `0`, `1`, `I` and `O`), or shares the invite link.
2. Players open the link, pick a display name and join the lobby. Joiners are auto-balanced onto the least-populated team. Names are unique per room, case-insensitively. The cap is 12 players including the host.
3. In the lobby the host can move any player (including themselves) between teams or to Spectate. Every team needs at least one player before the game can start.
4. The host starts the game. Team A controls round 1; control rotates every round (round index modulo team count, so the model works for any number of teams, not just two).
5. Players on the active team send guesses from their phones (one pending guess per player). The host manually judges each guess: select a pending guess, then either accept it by tapping the matching unrevealed answer tile, or record a strike. Accepting a tile adds its points to the round bank. A strike rejects every pending guess from the controlling team.
6. The third strike opens a steal chance for the next team. The steal team gets one guess:
   - **Matched:** the steal team receives the round bank plus the matched tile's points.
   - **Missed:** the controlling team keeps the bank already on the board.
7. Clearing all five tiles awards the full bank to the controlling team. Points are settled to team scores at round end.
8. After the last round the room enters `finished`, showing the winner or tied winners plus final standings. **Play again** returns everyone to the lobby with the same roster and teams and zeroed scores.

Starter content lives in `src/game/rounds.ts`: 3 original rounds, 5 answers each, with points summing to 100 per round. Tests enforce those invariants.

### Adding a round

Append an object to `ROUNDS` in `src/game/rounds.ts`:

```ts
{
  id: 'unique-id',
  question: 'Name something ...',
  answers: [
    { text: 'Most popular answer', points: 34 },
    // ... four more answers whose points total 100
  ],
}
```

## Architecture

```text
src/
  game/          Pure, framework-free game domain
    rounds.ts      Starter survey rounds
    rules.ts       State machine: lobby, turns, strikes, steal, scoring, play again
    projection.ts  Viewer-specific snapshot redaction (server -> client)
    actions.ts     Wire action parser/allowlist
    validation.ts  Input cleaning and normalization
    codes.ts       Room code alphabet/format/normalization
    demo.ts        Fixed dev seed room code, roster and demo result types
  server/        Local server backend (server-only modules)
    rooms.server.ts         RoomService + SQLite RoomStore
    seed.server.ts          Deterministic demo ids, SEED5 seeder and dev/loopback guard
    runtime.server.ts       Per-process RoomService singleton + dev auto-seed
    session.server.ts       Signed anonymous HttpOnly session cookie
    functions.ts            TanStack Start server functions (only client boundary)
  lib/           Client helpers: polling/cache guard, action mutation hook
  components/    React UI: landing, join gate, lobby, board, scoreboard, host panel, guess panel, summaries
  routes/        TanStack Start routes (single `/` route driven by `?room=CODE`)
  styles.css     Tailwind 4 theme tokens and board visual system
```

### Server authority and consistency

- Room state is a single versioned aggregate (`rooms.state` JSON + integer `rooms.version`), with a mirrored `room_signals` row for lightweight version/update timestamps.
- Every command goes through `RoomService.execute`, which requires an exact `expectedVersion` and performs a compare-and-swap on `version`. Stale clients get a `conflict` result and refresh. Never trust client-supplied roles, team ids, turn state or scores; the pure engine re-checks host membership, active team, stage and scoring for every action.
- Wire actions are parsed through `parseRoomAction`; unknown or malformed actions are rejected. Server handlers defensively re-parse inputs.
- Live updates use TanStack Query polling about every 1.2 seconds while a room is open. A small version guard prevents an older poll response from overwriting a newer cached snapshot after a mutation.

### Hidden information

`toRoomSnapshot` produces a viewer-specific payload:

- **Players** never receive hidden answer text or points (`{ text: null, points: null, visible: false }`), see only their own guesses, and get `pendingForHost: null`.
- **Host** receives the answer key for unrevealed tiles plus all pending guesses so they can judge.
- Once a round ends or the game finishes, every answer is visible and the board is read-only.

### Local backend notes

Lovable Cloud is not available yet in this environment, so the app runs on a local backend that preserves the same server-authority and persistence boundaries:

- `node:sqlite` (`DatabaseSync`) with WAL mode, foreign keys and a 3-second busy timeout, stored in `.data/survey-showdown.db`.
- Anonymous sessions are a random viewer id in an HMAC-SHA256-signed `ss_session` cookie (`HttpOnly`, `SameSite=Lax`, 1-year expiry). No profiles, accounts or chat exist.
- All room server functions live in `src/server/functions.ts` for a later swap to a Cloud-backed store/service.

## Tests

`npm test` runs 79 Vitest tests across 8 files:

- `src/game/rules.test.ts` — turn order, guess acceptance, strikes, steals, scoring, round/phase transitions, `playAgain`, permission failures.
- `src/game/projection.test.ts` — host vs player redaction, own-guesses-only, hidden answers until round end/finished.
- `src/game/actions.test.ts` — wire action allowlist/parser.
- `src/game/codes.test.ts` — room code format and normalization.
- `src/lib/room-client.test.ts` — stale-poll version guard and UI copy helpers.
- `src/server/session-token.server.test.ts` — cookie token signing/verification/tamper rejection and viewer id validation.
- `src/server/rooms.server.test.ts` — SQLite persistence across reopen, code collisions, join/lookup privacy, version conflicts, stale replay rejection, host checks, room deletion cascade.
- `src/server/seed.server.test.ts` — `SEED5` spec/roster, deterministic viewer ids, dev/loopback guard, 6v6 lobby build, seeding/ensure/replace, seat listing.

## Known limitations / next steps

- **Lovable Cloud is not wired up.** Rooms are stored in local SQLite, and two-device play works on the same server (e.g. LAN). Migrating persistence/auth to Lovable Cloud is the next step.
- **Polling, not push.** Updates arrive on a ~1.2s poll; there is no SSE/WebSocket transport yet.
- **Single-process, synchronous SQLite store.** Suitable for a local party room, not a horizontally scaled deployment. Rooms are currently kept indefinitely; there is no cleanup/expiry job.
- **No rate limiting or abuse controls** beyond input validation, room capacity, one pending guess per player and host-only actions.
- **Dev seed tools are not a production feature.** `SEED5` auto-seeding and seat switching exist only for localhost development; production builds neither seed the room nor accept demo seat/reset calls.
- `node:sqlite` emits an `ExperimentalWarning` on startup; it is built into Node 22 and requires no native dependency.
- Clipboard copy falls back to an error message with the room code if browser clipboard access is blocked (for example on an insecure LAN origin).
