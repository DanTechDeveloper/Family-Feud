# Family Feud

A game-session Family Feud app built with Laravel, React, Inertia.js, and Tailwind CSS. One authenticated operator runs the host screen; the audience gets a public, read-only projector view.

## Setup

Requires PHP 8.3+, Composer, Node 22+, and MySQL/MariaDB (e.g. XAMPP).

```bash
composer install
npm install
cp .env.example .env
php artisan key:generate
```

Create the `family_feud` database (phpMyAdmin or CLI):

```bash
/opt/lampp/bin/mysql -u root -e "CREATE DATABASE family_feud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

`.env.example` defaults to XAMPP MySQL (`DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, `DB_DATABASE=family_feud`, `DB_USERNAME=root`, empty password). Adjust if needed.

```bash
php artisan migrate --seed
npm run build
php artisan serve
```

The seeder creates one operator account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (defaults: `operator@familyfeud.test` / `password` — change before a real deployment). Outside production it also seeds the sample “School Survey” (Main Game + Fast Money questions) plus a deterministic sample game.

## Routes

| Area | URL | Access |
| --- | --- | --- |
| Login | `/login` | Public |
| Host sessions | `/host/games`, `/host/games/{game}` | Authenticated operator |
| Audience projector | `/audience/games/{game}` | Public, GET only |
| Teams admin | `/admin/teams` | Authenticated operator |
| Questions admin | `/admin/questions` | Authenticated operator |
| Surveys admin | `/admin/surveys` | Authenticated operator |

No room codes, no player-join screens, no audience mutation endpoints. The audience page polls the Inertia `game` prop (~1.3s), keeps polling after finish so a host undo can restore the projector, and ignores stale versions.

## Gameplay rules

- A session snapshots the survey title, ordered questions, answers/points, complete Fast Money segment (if present), and team names/members into `game_*` tables; later admin edits/deletes do not affect existing sessions.
- Admin answer ordering is enforced server-side on create and edit: answers must be entered highest points to lowest, ties allowed. Main Game questions require exactly 6 answers totaling 100 points; Fast Money questions require exactly 5 answers with no point total.
- Board and Fast Money answer text is displayed in UPPERCASE; stored and input values keep their original case.
- Main Game: at question start the host reveals the first matching answer (YES/NO confirm). The revealed answer appears on the board before the host picks which team got it, then the controlling team chooses **PLAY** or **PASS**.
- Revealed answers add points to the bank during open play. Clearing all 6 answers awards the bank to the controlling team.
- Third strike opens a steal chance for the other team. Successful steal reveals one chosen answer and awards bank + that answer’s points to the stealing team; failed steal awards the bank to the controlling team. After steal resolution, the host may optionally reveal remaining unrevealed answers one by one (cosmetic only; no score/bank change) before advancing.
- Host advances manually after question end (Next Question stays available while remaining answers are being revealed); the game finishes after the final resolved question (ties supported).
- Fast Money is optional per survey and requires a complete segment (5 questions × 5 answers). After the final Main Game question is resolved, the host can switch to Fast Money; the highest-scoring team plays (host picks on a tie).
- Fast Money flow: host picks P1/P2 from the selected Fast Money team’s members (different members; manual entry only if the team has fewer than 2 members, validated server-side). P1 answers all 5 questions privately with host judging each answer, then the host continues to P2. P2 answers all 5 (a duplicate of P1’s same-question answer is rejected), and the host can record per-question P2 strikes while answering. Each player’s run pauses after the final judgment until the host continues. Combined Fast Money points are shown separately from Main Game team scores.
- Host actions send `version` to reject stale-tab actions.
- Host can undo the last state-changing action, including Main Game steps (reveal, team assignment, play/pass, strike, steal outcome, next question, start) and Fast Money steps (switch, setup, submissions, strikes, judgments, continue). Undo restores the previous snapshot, clears it, and increments `version`. Existing YES/NO confirmations remain the primary guard; a mistaken reveal can still be visible briefly on the audience screen before undo.

## Audience projection

The audience payload is read-only and intentionally limited:
- no unrevealed answer text/points (only slot index + revealed flag)
- no question prompt text (host is the question/prompt surface)
- no host controls/actions or undo snapshot data (`can_undo`/`undo_label`)
- Fast Money submitted answer text is shown before judgment, but points stay hidden until judged; P1 answers are hidden from the audience while P2 is answering

## Development & checks

```bash
php artisan test --compact
npm test
npm run typecheck
npm run check
npm run build
```

Use `npm run dev` alongside `php artisan serve` for frontend hot reload. For production, serve `public/` and run `npm run build`.
