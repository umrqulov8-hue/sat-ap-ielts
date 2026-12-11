# RLS & Security Audit — December 2026 (F67)

Scope: All migration files in `supabase/migrations/*.sql` (`20261108_audit_fixes.sql` through `20261214_feedback_reply_fix.sql`) plus Wave 1 (`20261215_v4_wave1.sql`).

## Summary of Findings & Wave 1 Fixes

1. **RLS Coverage**: All 32 tables created across `20261108`–`20261214` have Row Level Security (`ENABLE ROW LEVEL SECURITY`) turned on.
2. **Hidden Music Tracks Exposed to Students (`public.music_tracks`)**:
   - *Hole*: `"Music read"` in `20261206_music.sql` used `for select to authenticated using (true)`, allowing students/teachers to read rows where `hidden = true` via direct REST queries.
   - *Fix (`20261215_v4_wave1.sql`)*: Restricted `"Music read"` to `not hidden` (admins/owners still read all rows).
3. **Missing `REVOKE ... FROM PUBLIC, ANON` on RPCs**:
   - *Hole*: `public.get_all_presence()` and `public.presence_offline()` (`20261211_admin_presence.sql`), `public.chat_of_file(text)` (`20261204_community.sql`), and `public.set_user_role(uuid, text)` (`20261205_teacher.sql`) did not revoke default `PUBLIC` execute privileges.
   - *Fix (`20261215_v4_wave1.sql`)*: Explicitly revoked `ALL` from `PUBLIC, anon` and granted `EXECUTE` to `authenticated` on all four functions.
4. **Owner Self-Demotion Guard Dropped (`public.set_user_role`)**:
   - *Hole*: `20261205_teacher.sql` replaced `set_user_role` without preserving the `20261108_audit_fixes.sql` check preventing an owner from demoting themselves (which could leave zero owners).
   - *Fix (`20261215_v4_wave1.sql`)*: Restored the owner self-demotion guard.
5. **Intentional `anon` Reads & Low-Severity Notes**:
   - `public.book_overrides` allows `anon` `SELECT` (`using (true)`) so the public Book Box (`learn.js`) can hide/feature items for logged-out visitors. Note that `note` (admin note) and `updated_by` (admin UUID) are technically readable by `anon` via REST; kept as-is to avoid breaking `learn.js`, and no PII/secrets should be stored in `book_overrides.note`.
   - `public.site_settings` (Wave 1) intentionally allows `anon` `SELECT` (`using (true)`) so maintenance mode and `signups_open` work before sign-in.
   - `public.client_errors` (Wave 1) intentionally allows `anon` `INSERT` only, with strict `char_length` checks and `user_id is null or user_id = (select auth.uid())`, and denies all `anon` reads/updates/deletes.

---

## Table-by-Table Audit (`supabase/migrations/*.sql`)

> **Legend**: Tables marked **"Closed (RPC-only)"** have RLS enabled with **no policies**, meaning direct PostgREST `SELECT`/`INSERT`/`UPDATE`/`DELETE` is denied for `anon` and all `authenticated` roles; access is mediated exclusively by `SECURITY DEFINER` RPCs.

| Table | Migration | RLS Enabled | `anon` Can Read | `anon` Policy | `authenticated` Student (`user`) | `teacher` | `admin` / `owner` | Security Holes / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `public.admin_audit` | `20261125_admin_panel.sql` | yes | no | None (denied) | Denied | Denied | `SELECT`, `INSERT` | None. Append-only (no `UPDATE`/`DELETE`). |
| `public.invites` | `20261125_admin_panel.sql` | yes | no | None (denied) | Denied (uses `claim_invite()` RPC) | Denied | Full CRUD (`FOR ALL`) | None. |
| `public.mock_tests` | `20261126_mock_tests.sql` | yes | no | None (denied) | `SELECT` all | `SELECT` all | Full CRUD (`FOR ALL`) | None. |
| `public.mock_test_questions` | `20261126_mock_tests.sql` | yes | no | None (denied) | `SELECT` all | `SELECT` all | Full CRUD (`FOR ALL`) | None. |
| `public.practice_progress` | `20261127_practice_progress.sql` | yes | no | None (denied) | Full CRUD on own rows (`user_id = auth.uid()`) | Own rows only | Own rows only | None. |
| `public.game_profiles` | `20261128_games.sql` | yes | no | None (denied) | Full CRUD on own row (`user_id = auth.uid()`) | Own row only | Own row only | None. |
| `public.game_runs` | `20261128_games.sql` | yes | no | None (denied) | `SELECT`, `INSERT` own rows (`user_id = auth.uid()`) | Own rows only | Own rows only | None. Immutable runs (no `UPDATE`/`DELETE`). |
| `public.game_matches` | `20261128_games.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. `password_hash` never exposed by `game_match_json`. |
| `public.game_match_players` | `20261128_games.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. Opponent `per` answers hidden until player finishes. |
| `public.user_presence` | `20261201_friends.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only; admins read via `get_all_presence()`) | `get_all_presence()` / `presence_offline()` lacked `REVOKE FROM PUBLIC, ANON`; fixed in Wave 1. |
| `public.friendships` | `20261201_friends.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.game_invites` | `20261201_friends.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.friend_nudges` | `20261202_friends_plus.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.chats` | `20261204_community.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only; moderates non-DM via RPCs) | Closed (RPC-only; moderates non-DM via RPCs) | Note: `chat_delete`/`chat_update`/`chat_mute` check `chat_is_admin()` without `not chat_is_dm(p_chat)`; DMs are unlisted and `chat_dm_guard` blocks adding non-participants. |
| `public.chat_members` | `20261204_community.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | `chat_dm_guard` trigger blocks non-participants from DM chats. |
| `public.chat_messages` | `20261204_community.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.chat_reports` | `20261204_community.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.music_tracks` | `20261206_music.sql` | yes | no | None (denied) | `SELECT` non-hidden rows (`not hidden` after Wave 1) | `SELECT` non-hidden rows | Full CRUD (`FOR ALL`) | **Fixed in Wave 1**: previously `using (true)` exposed `hidden = true` tracks to students. |
| `public.movie_rooms` | `20261208_movies.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.movie_members` | `20261208_movies.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.movie_messages` | `20261208_movies.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.movie_invites` | `20261208_movies.sql` | yes | no | None (denied) | Closed (RPC-only) | Closed (RPC-only) | Closed (RPC-only) | None. |
| `public.movie_words` | `20261208_movies.sql` | yes | no | None (denied) | Full CRUD on own rows (`user_id = auth.uid()`) | Own rows only | Own rows only | None. |
| `public.articles` | `20261211_learning.sql` | yes | no | None (denied) | `SELECT` where `published = true` | `SELECT` where `published = true` | Full CRUD (`FOR ALL`, incl. unpublished) | Minor: uses `auth.uid()` directly rather than `(select auth.uid())`. |
| `public.vocab_words` | `20261211_learning.sql` | yes | no | None (denied) | Full CRUD on own rows (`user_id = auth.uid()`) | Own rows only | Own rows only | None. |
| `public.learning_progress` | `20261211_learning.sql` | yes | no | None (denied) | Full CRUD on own rows (`user_id = auth.uid()`) | Own rows only | Own rows only | None. |
| `public.announcements` | `20261212_admin_v2.sql`, `20261213_admin_v3.sql` | yes | no | None (denied) | `SELECT` active in-window with `audience in ('all','students')` | `SELECT` active in-window with `audience in ('all','teachers')` | Full CRUD (`FOR ALL`, sees all) | Audience enforcement added in `20261213_admin_v3.sql` (A9). |
| `public.feedback` | `20261212_admin_v2.sql` | yes | no | None (denied) | `INSERT` own, `SELECT` own | `INSERT` own, `SELECT` own | `SELECT` all, `UPDATE` all (also `feedback_reply()` RPC) | None. |
| `public.book_overrides` | `20261212_admin_v2.sql` | yes | **yes** | `SELECT` all (`using (true)`) | `SELECT` all | `SELECT` all | `SELECT` + Full write (`FOR ALL`) | Intentional `anon` read for public Book Box; `note` & `updated_by` are readable by `anon` (keep `note` non-sensitive). |
| `public.vocab_edits` | `20261212_admin_v2.sql` | yes | no | None (denied) | `SELECT` all | `SELECT` all | Full CRUD (`FOR ALL`) | None. |
| `public.announcement_views` | `20261213_admin_v3.sql` | yes | no | None (denied) | `SELECT`, `INSERT`, `UPDATE` own rows | `SELECT`, `INSERT`, `UPDATE` own rows | `SELECT` all, `INSERT`/`UPDATE` own | None. |
| `public.ai_usage` | `20261213_admin_v3.sql` | yes | no | None (denied) | Denied | Denied | `SELECT` all (writes via service role) | None. |
| `public.client_errors` *(Wave 1)* | `20261215_v4_wave1.sql` | yes | no | `INSERT` only (length-checked, `user_id is null`) | `INSERT` only (length-checked, `user_id is null or = auth.uid()`) | `INSERT` only | `INSERT` + `SELECT`, `UPDATE` all | Added in Wave 1 (F65). |
| `public.site_settings` *(Wave 1)* | `20261215_v4_wave1.sql` | yes | **yes** | `SELECT` all (`using (true)`) | `SELECT` all | `SELECT` all | `SELECT`, `INSERT`, `UPDATE`, `DELETE` | Added in Wave 1 (F60). Intentional `anon` read for maintenance/signups gate. |

---

## Pre-Existing Tables Modified in Migrations

- `public.sat_tests`, `public.sat_modules`, `public.sat_questions` (`20261108_audit_fixes.sql`): `anon` read was revoked (`Authenticated can view SAT ...` for `SELECT to authenticated`, `Admins can manage SAT ...` for `admin, owner`).
- `storage.objects` (`20261108_audit_fixes.sql`, `20261204_community.sql`, `20261207_people_dm.sql`, `20261208_movies.sql`, `20261213_admin_v3.sql`):
  - `avav2`: 5 MB image-only limit; users delete own folder; admins manage all.
  - `chat`: private bucket (20 MB); members/admins read non-DM files; members read DM files; `chat_can_post` required for upload; owner or admin/teacher delete.
  - `movie`: private bucket (3 MB); room members read/insert; owner deletes.
  - `backups`: private bucket, no policies (service role only).
