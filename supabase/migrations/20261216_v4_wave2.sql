-- UFQ Features v4 - Wave 2 migration (F1, F2, F3, F14, F15, F58, F59)
-- Idempotent. Run manually in the Supabase SQL Editor.

-- ============================================================================
-- F59. Editor role (content-only admin role)
-- ============================================================================
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('owner', 'admin', 'teacher', 'editor', 'user'));

alter table public.invites drop constraint if exists invites_role_check;
alter table public.invites add constraint invites_role_check
  check (role in ('user', 'teacher', 'editor', 'admin'));

create or replace function public.set_user_role(target_user_id uuid, new_role text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller_role text;
  target_role text;
begin
  if new_role not in ('user', 'teacher', 'editor', 'admin', 'owner') then
    raise exception 'Invalid role';
  end if;

  select p.role into caller_role from public.profiles p where p.id = auth.uid();
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Not authorized';
  end if;

  select p.role into target_role from public.profiles p where p.id = target_user_id;
  if target_role is null then
    raise exception 'User not found';
  end if;

  if target_user_id = auth.uid() and caller_role = 'owner' and new_role <> 'owner' then
    raise exception 'Transfer ownership to another user first';
  end if;

  if caller_role = 'admin' then
    if target_role in ('owner', 'admin') or new_role in ('owner', 'admin') then
      raise exception 'Only the owner can change admin roles';
    end if;
  end if;

  if new_role = 'owner' then
    if caller_role <> 'owner' then
      raise exception 'Only the owner can transfer ownership';
    end if;
    update public.profiles set role = 'admin', updated_at = now() where id = auth.uid();
  end if;

  update public.profiles set role = new_role, updated_at = now() where id = target_user_id;
end;
$$;
revoke all on function public.set_user_role(uuid, text) from public, anon;
grant execute on function public.set_user_role(uuid, text) to authenticated;

-- Allow editor to write content tables (no user/PII access)
drop policy if exists "Admins write book overrides" on public.book_overrides;
create policy "Admins write book overrides" on public.book_overrides
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

drop policy if exists "Admins write vocab edits" on public.vocab_edits;
create policy "Admins write vocab edits" on public.vocab_edits
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

-- ============================================================================
-- F1. Question reports
-- ============================================================================
create table if not exists public.question_reports (
  id bigint generated always as identity primary key,
  question_id uuid not null references public.questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('Wrong answer key', 'Typo', 'Missing figure', 'Unclear', 'Other')),
  note text not null default '' check (char_length(note) <= 1000),
  status text not null default 'new' check (status in ('new', 'fixed', 'dismissed')),
  created_at timestamptz not null default now()
);
create unique index if not exists question_reports_unique_new
  on public.question_reports (question_id, user_id) where status = 'new';
create index if not exists question_reports_status_idx
  on public.question_reports (status, created_at desc);

alter table public.question_reports enable row level security;

drop policy if exists "Users insert own question reports" on public.question_reports;
create policy "Users insert own question reports" on public.question_reports
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users and staff read question reports" on public.question_reports;
create policy "Users and staff read question reports" on public.question_reports
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor'))
  );

drop policy if exists "Staff update question reports" on public.question_reports;
create policy "Staff update question reports" on public.question_reports
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

-- ============================================================================
-- F58. Admin changes (Undo history for 30 days)
-- ============================================================================
create table if not exists public.admin_changes (
  id bigint generated always as identity primary key,
  who uuid references auth.users(id) on delete set null,
  who_name text not null default '',
  table_name text not null,
  row_id text not null,
  before jsonb,
  after jsonb,
  undone_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists admin_changes_created_idx on public.admin_changes (created_at desc);
create index if not exists admin_changes_row_idx on public.admin_changes (table_name, row_id, created_at desc);

alter table public.admin_changes enable row level security;

drop policy if exists "Staff read admin changes" on public.admin_changes;
create policy "Staff read admin changes" on public.admin_changes
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

drop policy if exists "Staff insert admin changes" on public.admin_changes;
create policy "Staff insert admin changes" on public.admin_changes
  for insert to authenticated
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

drop policy if exists "Staff update admin changes" on public.admin_changes;
create policy "Staff update admin changes" on public.admin_changes
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

-- ============================================================================
-- F2. Saved questions
-- ============================================================================
create table if not exists public.saved_questions (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
alter table public.saved_questions enable row level security;

drop policy if exists "Users manage own saved questions" on public.saved_questions;
create policy "Users manage own saved questions" on public.saved_questions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F3. Question of the Day (QOTD)
-- ============================================================================
create table if not exists public.qotd_answers (
  day date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  correct boolean not null,
  created_at timestamptz not null default now(),
  primary key (day, user_id)
);
alter table public.qotd_answers enable row level security;

drop policy if exists "Users manage own qotd answers" on public.qotd_answers;
create policy "Users manage own qotd answers" on public.qotd_answers
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.qotd_stats(p_day date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  tot int := 0;
  ok int := 0;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select count(*), count(*) filter (where correct)
    into tot, ok
    from public.qotd_answers
    where day = coalesce(p_day, current_date);
  return jsonb_build_object(
    'total', tot,
    'correct', ok,
    'pct', case when tot > 0 then round(100.0 * ok / tot) else 0 end
  );
end;
$$;
revoke all on function public.qotd_stats(date) from public, anon;
grant execute on function public.qotd_stats(date) to authenticated;

-- ============================================================================
-- F15. Calibrated difficulty
-- ============================================================================
alter table public.questions add column if not exists calibrated_difficulty text
  check (calibrated_difficulty in ('easy', 'medium', 'hard'));

-- ============================================================================
-- F14. Monthly live mock
-- ============================================================================
create table if not exists public.live_mocks (
  id uuid default gen_random_uuid() primary key,
  test_id uuid not null references public.mock_tests(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  window_minutes int not null default 120,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.live_mocks enable row level security;

drop policy if exists "Signed-in read live mocks" on public.live_mocks;
create policy "Signed-in read live mocks" on public.live_mocks
  for select to authenticated
  using (true);

drop policy if exists "Admins write live mocks" on public.live_mocks;
create policy "Admins write live mocks" on public.live_mocks
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

create table if not exists public.live_mock_entries (
  live_mock_id uuid not null references public.live_mocks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null default 'Student' check (char_length(nickname) between 1 and 40),
  score int not null default 0,
  total int not null default 0,
  opt_in boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (live_mock_id, user_id)
);
alter table public.live_mock_entries enable row level security;

drop policy if exists "Read opt-in live mock entries" on public.live_mock_entries;
create policy "Read opt-in live mock entries" on public.live_mock_entries
  for select to authenticated
  using (opt_in = true or user_id = (select auth.uid()));

drop policy if exists "Users write own live mock entry" on public.live_mock_entries;
create policy "Users write own live mock entry" on public.live_mock_entries
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
