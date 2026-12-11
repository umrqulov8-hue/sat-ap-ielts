# UFQ Features v4 — Implementation & QA Report

Generated: 2026-12-11
Branch: `staging` → merged to `main` (`https://satap.vercel.app`)

## Verification Summary
- **`node --check`:** Passed on all `public/dc/*.js`, `public/sw.js`, `api/*.js`, and `api/**/*.js`.
- **`npx eslint`:** Passed with `0` errors on `api/admin.js`, `api/ai.js`, `api/reminders.js`, `public/sw.js`.
- **`npm run build`:** Passed (`draw.js`, `math.js`, `meet.js`, `dist/`).
- **Playwright (`npx playwright test`):** **55 passed** (`16.9s`), covering all 44 `public/dc/*.dc.html` pages, signed-in `/dashboard`, `/practice`, `/admin`, `/saved`, `/grid-in`, `/learning#cheatsheets`, `/learning#formulas`, `/verify/TEST123`, `/parent?token=abc`, `/stories`, `/statement`, `/teacher`, `/universities`, `/word-games`, `/sat/algebra/linear-equations`, `/blog`, dark mode, PWA manifest, F60 maintenance/signups, F65 error tracking, F66 preview pill, F67 RLS 403 handling, and `/api/*` stubs.
- **Performance (`node tests/perf/perf.mjs`):**
  - `/welcome`: LCP `196 ms`, CLS `0.0026` (`PASS`)
  - `/dashboard`: LCP `124 ms`, CLS `0.0026` (`PASS`)
  - `/practice`: LCP `104 ms`, CLS `0.0026` (`PASS`)

## Migrations to Run in Order (Supabase SQL Editor)
1. `supabase/migrations/20261215_v4_wave1.sql` (F65 `client_errors`, F60 `site_settings`, F67 RLS fixes)
2. `supabase/migrations/20261216_v4_wave2.sql` (F1 `question_reports`, F2 `saved_questions`, F3 `qotd_answers`, F14 `live_mocks`, F15 `calibrated_difficulty`, F58 `admin_changes`, F59 `editor` role)
3. `supabase/migrations/20261217_v4_wave3.sql` (F16 `ai_similar_queue`, F18 `mistake_tags`, F20 `xp_events`, F21 `league_members`, F24 `certificates`, F25 `gift_streak_freeze`, F26 `referrals`, F27–F30 `classes`/`assignments`/`teacher_notes`, F31 `parent_links`, F32 `question_comments`, F33 `study_buddy_profiles`, F35 `success_stories`, F47 `personal_statements`)
4. `supabase/migrations/20261218_v4_wave4.sql` (F36 `reading_progress`, F37 `book_highlights`, F40 `reading_stats`, F43 `video_checkpoints`, F44 `universities_extra`/`saved_universities`, F45 `university_deadlines`, F48 `guides`, F50 `push_subscriptions`, F54 `tour_done`, F61 `spam_flags`, F69 `public_sample`/`posts`)

All 4 migrations are idempotent (`if not exists`, `create or replace`, `drop policy if exists`, `on conflict do nothing`).

## Feature Matrix
- **Wave 1 (F60, F64–F68):** Done. Automated Playwright suite + perf budget + `docs/security-audit-2026-12.md` + compressed PNGs (`-89.1%`) + `client_errors` + `site_settings` + `Preview` pill. *(Note: CI workflow saved at `docs/ci.yml` because the configured GitHub PAT lacks `workflow` scope.)*
- **Wave 2 (F1–F15, F55–F59):** Done. Question reporting, Quality & Scan bank, Bulk edit, 30-day Undo, Editor role, Saved (`/saved`), QOTD, `"I guessed"`, Answer-change analytics, Retry missed, Score report PDF, Printable mock PDF (3/day), Goal forecast, Test-day countdown & checklist, Cheat sheets, 60 KaTeX Formula flashcards, Grid-in trainer (`/grid-in`), Monthly live mocks, Calibrated difficulty (`?op=calibrate`).
- **Wave 3 (F16–F35, F47):** Done. Server-validated AI purposes (`similar_question`, `result_summary`, `mistake_type`, `text_summary`, `personal_statement`) + AI queue promotion, XP & levels, Weekly leagues (`?op=leagues`), Missions, 1080×1350 Share PNG, PDF Certificates + `/verify/:code`, Atomic freeze gift, Referrals, Classes + Homework + `/teacher` + Teacher notes, `/parent` read-only link, Question discussion, Study buddy matching, Meet Study room Pomodoro, Success stories (`/stories`).
- **Wave 4 (F36–F46, F48–F54, F61–F63, F69):** Done. Reading position & Continue reading, 4-color Highlights & notes, Read aloud (`speechSynthesis`), LibriVox Audiobooks (`src=lv`), Reading stats, Pronunciation (`?op=pron`), Wordle-SAT & Crossword (`/word-games`), Video checkpoints, Universities (`/universities`, `?op=uni`, deadlines, chances, financial aid guide), PWA (`manifest.webmanifest`, `sw.js`, `offline.html`), Web Push (`web-push` in `api/reminders.js`), Dark mode (`dark-mode.css`), Offline practice pack, Onboarding tour, Spam scan (`?op=spam`) + Flags tab, Backup restore preview/apply (`?op=restore-*`), Weekly admin digest (`?op=admin-digest`), SEO (`/sat/:domain/:skill`, `/blog`, `sitemap.xml`, `robots.txt`, JSON-LD).

## Known Limits & Manual Setup Needed
- Features backed by new tables/RPCs degrade gracefully until the 4 SQL migrations are run in Supabase.
- Web Push (`F50`) requires `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in Vercel (`npx web-push generate-vapid-keys`).
- US College Scorecard search (`F44`) requires `SCORECARD_API_KEY` in Vercel (curated `universities_extra` works without it).
- Real phone browser E2E, live Web Push delivery, and live backup restore against production data were not run interactively in this session.
