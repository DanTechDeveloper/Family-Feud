# Family Feud

A game-session-centric Family Feud app built with Laravel, React, Inertia.js, and Tailwind CSS. It replaces the previous room-code/player-phone flow with one operator-controlled host screen and a public, read-only audience projector.

## Setup

Requires PHP 8.3+, Composer, Node 22+, and MySQL/MariaDB (e.g. XAMPP).

```bash
composer install
npm install
cp .env.example .env
php artisan key:generate
```

Create the `family_feud` database (in phpMyAdmin or via CLI):

```bash
/opt/lampp/bin/mysql -u root -e "CREATE DATABASE family_feud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

The `.env.example` defaults to XAMPP MySQL (`DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, `DB_DATABASE=family_feud`, `DB_USERNAME=root`, empty password). Adjust if your XAMPP setup uses different credentials.

```bash
php artisan migrate --seed
npm run build
php artisan serve
```

Older SQLite databases live in `.data/survey-showdown.db`; back them up before migrating.

The seeder creates one operator account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (defaults: `operator@familyfeud.test` / `password` — change these before seeding a real deployment) plus the sample "School Survey" with the six-answer question:

> Name something people bring to school. — School Bag 35, Notebook 25, Ballpen 20, Lunch Box 10, Water Bottle 7, Books 3

## Routes

| Area | URL | Access |
| --- | --- | --- |
| Login | `/login` | Public |
| Host sessions | `/host/games`, `/host/games/{game}` | Authenticated operator |
| Audience projector | `/audience/games/{game}` | Public, GET only |
| Teams admin | `/admin/teams` | Authenticated operator |
| Questions admin | `/admin/questions` | Authenticated operator |
| Surveys admin | `/admin/surveys` | Authenticated operator |

Route IDs are database IDs. There are no room codes, player join screens, or audience mutation endpoints. The audience page polls its Inertia `game` prop every 1.3 seconds with sequential partial reloads, stops once the game finishes, and ignores stale versions.

## Gameplay rules

- A session snapshots the survey title, ordered questions, answers/points, and team names into `game_*` tables; later admin edits or deletes never alter an existing session.
- Every template question requires exactly six answers totaling 100 points.
- Games start with team 1 controlling question 1. At the start of each question the host reveals the first matching answer on the board (after a YES/NO confirmation), then the controlling team chooses **PLAY** (keeps control) or **PASS** (switches control).
- Revealed answers add their points to the question bank. Clearing all six answers awards the bank to the controlling team and ends the question.
- The third strike moves the question to a steal chance for the other team. A successful steal reveals one chosen answer and awards the bank plus that answer's points to the stealing team; a failed steal awards the bank to the controlling team.
- After a question ends, the host advances manually; control alternates by question order. The game finishes after the final question is resolved, with ties supported.
- Host actions validate the submitted game version to reject stale-tab actions.
- The audience projection only includes revealed answer text/points. Unrevealed answers are sent as slot index + revealed flag only.

## Development & checks

```bash
php artisan test
npm test
npm run typecheck
npm run check
npm run build
```

Use `npm run dev` alongside `php artisan serve` for frontend hot reload. In production, serve `public/` from the web server and run `npm run build`.
