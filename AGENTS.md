# Family Feud (Laravel + Inertia React)

Game-session Family Feud app (no room codes/player phones): authenticated host controls a session; audience is a public read-only projector.

## Commands
- Setup: `composer run setup` (installs, copies `.env`, key, migrates, npm install, builds). DB must exist first (`family_feud`, MySQL/XAMPP defaults in `.env.example`).
- Dev: `composer run dev` (`php artisan dev`) or `php artisan serve` + `npm run dev`.
- PHP tests: `php artisan test --compact` (narrow: `php artisan test --compact tests/Feature/GameSessionTest.php --filter=testName`).
- JS checks: `npm test` (vitest), `npm run typecheck`, `npm run build`, `npm run check` (prettier check) / `npm run format`.
- After PHP edits: `vendor/bin/pint --dirty --format agent`.

## Architecture (real boundaries)
- `routes/web.php`: host mutations are one endpoint `POST /host/games/{game}/actions` (`action` + `version`); audience is GET-only `/audience/games/{game}` (no mutation route).
- `app/Services/GameSessionService.php`: gameplay source of truth/rules. Mutations are version-checked, transactional, and snapshot-aware.
- `app/Support/GameProjection.php`: only payload boundary for Inertia props. `host()` may include controls/full data; `audience()` must never leak unrevealed answer text/points, question prompt text, or host control data.
- `app/Http/Controllers/Host/GameController.php` dispatches host actions; keep action validation/payload mapping here, rules in service.
- Frontend: `resources/js/pages/Host/GameShow.tsx` (host), `resources/js/pages/Audience/GameShow.tsx` (public projector, polls Inertia `game` prop ~1.3s, stays polling after finish for undo, ignores stale versions), shared board/scoreboard in `resources/js/components/`.

## Domain invariants
- Sessions snapshot survey title/questions/answers/points and team names/members into `game_*` tables at creation; admin template edits/deletes must not affect existing sessions.
- Template question = exactly 6 answers totaling 100 points.
- Flow: awaiting reveal -> (first reveal sets controlling team/bank, can go to awaiting_play) -> play/pass -> open -> strikes/steal -> question_over -> next/finish. `version` rejects stale-tab actions.
- Host mutations capture one previous-state `undo_state` snapshot; `undo` restores it, clears it, and increments `version`. Audience projection must never include host control or undo snapshot fields.
- Audience payload contract is security/UX-sensitive; update projection + TS types + tests together when changing it.

## Testing notes
- PHPUnit uses in-memory sqlite (`phpunit.xml`), not MySQL. Feature tests are the main coverage (`tests/Feature/*`).
- When adding game-flow tests, save buzzer candidates before `start`/`nextQuestion` (service enforces this) and account for version bumps from save actions.
- Prefer factories/existing helpers (`createSampleSurvey`/team helpers in tests) and run the narrowest test first.
