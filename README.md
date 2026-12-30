# Family Feud

Game-session Family Feud built with Laravel, Inertia.js (React + TypeScript), and Tailwind CSS. One authenticated host controls the game; the audience gets a read-only projector view.

## Stack & Architecture

- **Backend**: Laravel, `GameSessionService` (transactional state machine, optimistic locking via `version`, single-step `undo_state` snapshots), `GameProjection` (strict host vs. audience payload boundary).
- **Frontend**: React + TypeScript via Inertia.js, polling (`~1.3s`) on the audience projector with stale-version filtering and preloaded sound effects (`Family Feud Strike SFX.mp3`, `Family Feud Correct Sound Effect.mp3`).
- **Database**: Snapshots survey title, questions, answers/points, Fast Money segment, and team rosters into `game_*` tables at session creation so later admin edits never mutate active games.

## Quick Setup

Requires PHP 8.3+, Composer, Node 22+, and MySQL/MariaDB (XAMPP defaults in `.env.example`).

```bash
composer install
npm install
cp .env.example .env
php artisan key:generate
```

Create the `family_feud` database, then migrate and seed:

```bash
/opt/lampp/bin/mysql -u root -e "CREATE DATABASE family_feud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
php artisan migrate --seed
npm run build
php artisan serve
```

Default seeded operator: `operator@familyfeud.test` / `password` (override via `ADMIN_EMAIL` / `ADMIN_PASSWORD`). Non-production environments also seed a sample survey and game.

## Routes

| Area | URL | Access |
| --- | --- | --- |
| Login | `/login` | Public |
| Host Console | `/host/games`, `/host/games/{game}` | Authenticated |
| Audience Projector | `/audience/games/{game}` | Public (GET only) |
| Admin (Teams, Questions, Surveys) | `/admin/teams`, `/admin/questions`, `/admin/surveys` | Authenticated |

## Gameplay Notes

- **Main Game**: Host reveals answers (YES/NO confirm) → assigns controlling team → Play or Pass → open play, strikes, steal on 3rd strike → manual advance to next question.
- **Fast Money** (optional 5×5 segment): Highest-scoring team plays (host breaks ties). P1 answers & is judged → P2 answers (duplicates rejected, per-question strikes supported) & is judged. Judging highlights matching survey answers and warns on mismatch; judging P2's final answer transitions directly to Fast Money results.
- **Audience Security**: Audience payload never exposes unrevealed answer text/points, question prompts, host controls, or undo snapshots.

## Checks

```bash
php artisan test --compact
npm test
npm run typecheck
npm run check
npm run build
```
