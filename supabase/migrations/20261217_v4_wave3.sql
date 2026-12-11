-- UFQ Features v4 - Wave 3 migration (F16, F18, F20-F35, F47)
-- Idempotent. Run manually in the Supabase SQL Editor.

-- ============================================================================
-- F16. AI Similar Question Queue
-- ============================================================================
create table if not exists public.ai_similar_queue (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  source_question_id uuid references public.questions(id) on delete set null,
  domain text not null default '',
  difficulty text not null default 'medium',
  stem text not null,
  options jsonb not null default '[]'::jsonb,
  correct_index int not null default 0,
  answer text not null default '',
  explanation text not null default '',
  status text not null default 'pending' check (status in ('pending', 'promoted', 'dismissed')),
  created_at timestamptz not null default now()
);
alter table public.ai_similar_queue enable row level security;

drop policy if exists "Users insert own similar questions" on public.ai_similar_queue;
create policy "Users insert own similar questions" on public.ai_similar_queue
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Staff manage similar question queue" on public.ai_similar_queue;
create policy "Staff manage similar question queue" on public.ai_similar_queue
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner', 'editor')));

-- ============================================================================
-- F18. Mistake types
-- ============================================================================
create table if not exists public.mistake_tags (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  mistake_type text not null check (mistake_type in ('Calculation', 'Misread', 'Didn''t know', 'Ran out of time', 'Guessed wrong')),
  ai_suggested boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
alter table public.mistake_tags enable row level security;

drop policy if exists "Users manage own mistake tags" on public.mistake_tags;
create policy "Users manage own mistake tags" on public.mistake_tags
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F47. Personal statement drafts & versions
-- ============================================================================
create table if not exists public.personal_statements (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Personal Statement',
  draft text not null default '',
  feedback jsonb,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.personal_statements enable row level security;

drop policy if exists "Users manage own personal statements" on public.personal_statements;
create policy "Users manage own personal statements" on public.personal_statements
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F20. XP and levels
-- ============================================================================
create table if not exists public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('q_right', 'q_wrong', 'set_done', 'mock', 'qotd', 'mistake_fixed', 'lesson_done', 'vocab_review', 'mission', 'referral', 'word_game', 'reading')),
  amount int not null check (amount > 0 and amount <= 200),
  ref text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists xp_events_dedup_idx on public.xp_events (user_id, kind, ref) where ref <> '';
create index if not exists xp_events_user_idx on public.xp_events (user_id, created_at desc);
alter table public.xp_events enable row level security;

drop policy if exists "Users read own xp events" on public.xp_events;
create policy "Users read own xp events" on public.xp_events
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.xp_award(p_kind text, p_ref text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  amt int := 0;
  clean_ref text := left(coalesce(trim(p_ref), ''), 120);
  total_xp bigint := 0;
  lvl int := 1;
  inserted boolean := false;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  amt := case p_kind
    when 'q_right' then 2
    when 'q_wrong' then 1
    when 'set_done' then 10
    when 'mock' then 50
    when 'qotd' then 5
    when 'mistake_fixed' then 3
    when 'lesson_done' then 5
    when 'vocab_review' then 1
    when 'mission' then 25
    when 'referral' then 100
    when 'word_game' then 10
    when 'reading' then 5
    else 0
  end;
  if amt = 0 then raise exception 'Invalid XP kind'; end if;

  if clean_ref = '' then
    insert into public.xp_events (user_id, kind, amount, ref) values (uid, p_kind, amt, '');
    inserted := true;
  else
    insert into public.xp_events (user_id, kind, amount, ref) values (uid, p_kind, amt, clean_ref)
    on conflict (user_id, kind, ref) where ref <> '' do nothing;
    inserted := found;
  end if;

  select coalesce(sum(amount), 0) into total_xp from public.xp_events where user_id = uid;
  lvl := greatest(1, floor(sqrt(total_xp::numeric / 25.0))::int + 1);
  return jsonb_build_object('awarded', inserted, 'amount', case when inserted then amt else 0 end, 'total_xp', total_xp, 'level', lvl);
end;
$$;
revoke all on function public.xp_award(text, text) from public, anon;
grant execute on function public.xp_award(text, text) to authenticated;

-- ============================================================================
-- F21. Weekly XP Leagues
-- ============================================================================
create table if not exists public.league_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'Bronze' check (tier in ('Bronze', 'Silver', 'Gold', 'Platinum')),
  cohort int not null default 1,
  opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.league_members enable row level security;

drop policy if exists "Read opt-in league members" on public.league_members;
create policy "Read opt-in league members" on public.league_members
  for select to authenticated
  using (opt_in = true or user_id = (select auth.uid()));

drop policy if exists "Users manage own league opt-in" on public.league_members;
create policy "Users manage own league opt-in" on public.league_members
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.get_weekly_league()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  my_tier text := 'Bronze';
  my_cohort int := 1;
  week_start timestamptz := date_trunc('week', now());
  rows_json jsonb;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select tier, cohort into my_tier, my_cohort from public.league_members where user_id = uid;
  if my_tier is null then
    my_tier := 'Bronze';
    my_cohort := 1;
  end if;

  with board as (
    select
      lm.user_id,
      coalesce(nullif(p.display_name, ''), 'Student') as name,
      lm.tier,
      coalesce(sum(x.amount), 0)::int as weekly_xp
    from public.league_members lm
    join public.profiles p on p.id = lm.user_id
    left join public.xp_events x on x.user_id = lm.user_id and x.created_at >= week_start
    where lm.opt_in = true and lm.tier = my_tier and lm.cohort = my_cohort
    group by lm.user_id, p.display_name, lm.tier
    order by weekly_xp desc, name asc
    limit 30
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', user_id, 'name', name, 'tier', tier, 'weekly_xp', weekly_xp, 'is_me', (user_id = uid)
  )), '[]'::jsonb) into rows_json from board;

  return jsonb_build_object('tier', my_tier, 'cohort', my_cohort, 'members', rows_json);
end;
$$;
revoke all on function public.get_weekly_league() from public, anon;
grant execute on function public.get_weekly_league() to authenticated;

-- ============================================================================
-- F24. Certificates + public verify RPC
-- ============================================================================
create table if not exists public.certificates (
  id uuid default gen_random_uuid() primary key,
  code text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  milestone text not null,
  issued_at timestamptz not null default now()
);
alter table public.certificates enable row level security;

drop policy if exists "Users manage own certificates" on public.certificates;
create policy "Users manage own certificates" on public.certificates
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.verify_certificate(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  rec record;
begin
  select recipient_name, milestone, issued_at
    into rec from public.certificates where code = trim(coalesce(p_code, ''));
  if not found then return null; end if;
  return jsonb_build_object('name', rec.recipient_name, 'milestone', rec.milestone, 'issued_at', rec.issued_at);
end;
$$;
revoke all on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ============================================================================
-- F25. Gift a streak freeze (atomic, max 1/week, friends only)
-- ============================================================================
alter table public.profiles add column if not exists streak_freezes int not null default 1;

create table if not exists public.streak_freeze_gifts (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.streak_freeze_gifts enable row level security;

drop policy if exists "Users read own freeze gifts" on public.streak_freeze_gifts;
create policy "Users read own freeze gifts" on public.streak_freeze_gifts
  for select to authenticated
  using (from_user = (select auth.uid()) or to_user = (select auth.uid()));

create or replace function public.gift_streak_freeze(target_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  my_freezes int := 0;
  is_friend boolean := false;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if target_user_id is null or target_user_id = uid then raise exception 'Invalid friend'; end if;

  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.user_id = uid and f.friend_id = target_user_id) or (f.user_id = target_user_id and f.friend_id = uid))
  ) into is_friend;
  if not is_friend then raise exception 'You can only gift a freeze to a friend'; end if;

  if exists (
    select 1 from public.streak_freeze_gifts g
    where g.from_user = uid and g.created_at >= now() - interval '7 days'
  ) then
    raise exception 'You can gift at most one streak freeze per week';
  end if;

  select coalesce(streak_freezes, 0) into my_freezes from public.profiles where id = uid for update;
  if my_freezes < 1 then raise exception 'No streak freezes left to gift'; end if;

  update public.profiles set streak_freezes = streak_freezes - 1 where id = uid;
  update public.profiles set streak_freezes = coalesce(streak_freezes, 0) + 1 where id = target_user_id;
  insert into public.streak_freeze_gifts (from_user, to_user) values (uid, target_user_id);

  return jsonb_build_object('ok', true, 'remaining', my_freezes - 1);
end;
$$;
revoke all on function public.gift_streak_freeze(uuid) from public, anon;
grant execute on function public.gift_streak_freeze(uuid) to authenticated;

-- ============================================================================
-- F26. Referrals
-- ============================================================================
create table if not exists public.referrals (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_id uuid not null unique references auth.users(id) on delete cascade,
  code text not null,
  device_hash text not null default '',
  rewarded boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.referrals enable row level security;

drop policy if exists "Users read own referrals" on public.referrals;
create policy "Users read own referrals" on public.referrals
  for select to authenticated
  using (referrer_id = (select auth.uid()) or referred_id = (select auth.uid()));

create or replace function public.claim_referral(p_code text, p_device_hash text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ref_uid uuid;
  has_practice boolean := false;
  clean_hash text := left(coalesce(p_device_hash, ''), 64);
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.referrals where referred_id = uid) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select id into ref_uid from public.profiles
    where lower(replace(id::text, '-', '')) like lower(trim(coalesce(p_code, ''))) || '%'
    limit 1;
  if ref_uid is null or ref_uid = uid then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  if clean_hash <> '' and exists (
    select 1 from public.referrals where device_hash = clean_hash and created_at >= now() - interval '24 hours'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  select exists (select 1 from public.practice_tests where user_id = uid and total >= 1) into has_practice;
  if not has_practice then
    return jsonb_build_object('ok', false, 'reason', 'needs_practice');
  end if;

  insert into public.referrals (referrer_id, referred_id, code, device_hash, rewarded)
  values (ref_uid, uid, trim(p_code), clean_hash, true);

  insert into public.xp_events (user_id, kind, amount, ref) values (uid, 'referral', 100, 'ref:' || uid::text) on conflict do nothing;
  insert into public.xp_events (user_id, kind, amount, ref) values (ref_uid, 'referral', 100, 'ref:' || uid::text) on conflict do nothing;

  return jsonb_build_object('ok', true, 'xp', 100);
end;
$$;
revoke all on function public.claim_referral(text, text) from public, anon;
grant execute on function public.claim_referral(text, text) to authenticated;

-- ============================================================================
-- F27, F28, F29, F30. Classes, Homework, Teacher Notes
-- ============================================================================
create table if not exists public.classes (
  id uuid default gen_random_uuid() primary key,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.classes enable row level security;

create table if not exists public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (class_id, user_id)
);
alter table public.class_members enable row level security;

drop policy if exists "Teachers manage own classes" on public.classes;
create policy "Teachers manage own classes" on public.classes
  for all to authenticated
  using (
    teacher_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  )
  with check (
    teacher_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Students read joined classes" on public.classes;
create policy "Students read joined classes" on public.classes
  for select to authenticated
  using (exists (select 1 from public.class_members cm where cm.class_id = id and cm.user_id = (select auth.uid())));

drop policy if exists "Users read own class memberships" on public.class_members;
create policy "Users read own class memberships" on public.class_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.classes c where c.id = class_id and c.teacher_id = (select auth.uid()))
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Students leave own classes" on public.class_members;
create policy "Students leave own classes" on public.class_members
  for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.join_class_by_code(p_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  c record;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select id, name, code into c from public.classes where upper(code) = upper(trim(coalesce(p_code, '')));
  if not found then raise exception 'Class code not found'; end if;
  insert into public.class_members (class_id, user_id) values (c.id, uid) on conflict do nothing;
  return jsonb_build_object('id', c.id, 'name', c.name, 'code', c.code);
end;
$$;
revoke all on function public.join_class_by_code(text) from public, anon;
grant execute on function public.join_class_by_code(text) to authenticated;

create table if not exists public.assignments (
  id uuid default gen_random_uuid() primary key,
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('practice', 'mock', 'video', 'vocab')),
  title text not null,
  spec jsonb not null default '{}'::jsonb,
  due_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.assignments enable row level security;

drop policy if exists "Teachers manage own assignments" on public.assignments;
create policy "Teachers manage own assignments" on public.assignments
  for all to authenticated
  using (
    teacher_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  )
  with check (
    teacher_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Students read class assignments" on public.assignments;
create policy "Students read class assignments" on public.assignments
  for select to authenticated
  using (exists (select 1 from public.class_members cm where cm.class_id = assignments.class_id and cm.user_id = (select auth.uid())));

create table if not exists public.assignment_status (
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now(),
  score int,
  total int,
  primary key (assignment_id, user_id)
);
alter table public.assignment_status enable row level security;

drop policy if exists "Users manage own assignment status" on public.assignment_status;
create policy "Users manage own assignment status" on public.assignment_status
  for all to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.teacher_id = (select auth.uid())
    )
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  )
  with check (user_id = (select auth.uid()));

create table if not exists public.teacher_notes (
  id bigint generated always as identity primary key,
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('attempt', 'assignment')),
  target_id text not null,
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now()
);
alter table public.teacher_notes enable row level security;

drop policy if exists "Teachers and students read teacher notes" on public.teacher_notes;
create policy "Teachers and students read teacher notes" on public.teacher_notes
  for select to authenticated
  using (
    student_id = (select auth.uid())
    or teacher_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Teachers write own notes" on public.teacher_notes;
create policy "Teachers write own notes" on public.teacher_notes
  for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('teacher', 'admin', 'owner'))
  );

-- ============================================================================
-- F31. Parent view links
-- ============================================================================
create table if not exists public.parent_links (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_email text not null default '',
  weekly_email boolean not null default false,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.parent_links enable row level security;

drop policy if exists "Users manage own parent links" on public.parent_links;
create policy "Users manage own parent links" on public.parent_links
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.parent_summary(p_token text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  lnk record;
  sname text;
  tests_json jsonb;
  days_count int := 0;
begin
  select user_id, revoked into lnk from public.parent_links where token = trim(coalesce(p_token, ''));
  if not found or lnk.revoked then return null; end if;
  select coalesce(nullif(display_name, ''), 'Student') into sname from public.profiles where id = lnk.user_id;
  select count(*) into days_count from public.login_streaks where user_id = lnk.user_id;
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', pt.title, 'subject', pt.subject, 'score', pt.score, 'total', pt.total, 'taken_at', pt.taken_at
  ) order by pt.taken_at desc), '[]'::jsonb)
  into tests_json
  from (select title, subject, score, total, taken_at from public.practice_tests where user_id = lnk.user_id order by taken_at desc limit 15) pt;

  return jsonb_build_object('student_name', sname, 'login_days', days_count, 'recent_tests', tests_json);
end;
$$;
revoke all on function public.parent_summary(text) from public;
grant execute on function public.parent_summary(text) to anon, authenticated;

-- ============================================================================
-- F32. Question discussion
-- ============================================================================
create table if not exists public.question_comments (
  id bigint generated always as identity primary key,
  question_id uuid not null references public.questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default 'Student',
  body text not null check (char_length(body) between 1 and 1000),
  upvotes int not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists question_comments_q_idx on public.question_comments (question_id, created_at desc);
alter table public.question_comments enable row level security;

drop policy if exists "Read visible question comments" on public.question_comments;
create policy "Read visible question comments" on public.question_comments
  for select to authenticated
  using (
    not hidden
    or user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('teacher', 'admin', 'owner'))
  );

drop policy if exists "Insert own question comments" on public.question_comments;
create policy "Insert own question comments" on public.question_comments
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Staff moderate question comments" on public.question_comments;
create policy "Staff moderate question comments" on public.question_comments
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('teacher', 'admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('teacher', 'admin', 'owner')));

create table if not exists public.question_comment_votes (
  comment_id bigint not null references public.question_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (comment_id, user_id)
);
alter table public.question_comment_votes enable row level security;

drop policy if exists "Users manage own comment votes" on public.question_comment_votes;
create policy "Users manage own comment votes" on public.question_comment_votes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F33. Study buddy matching
-- ============================================================================
create table if not exists public.study_buddy_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Student',
  target_score int not null default 1400,
  test_month text not null default '',
  study_days text[] not null default '{}',
  opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.study_buddy_profiles enable row level security;

drop policy if exists "Read opt-in study buddies" on public.study_buddy_profiles;
create policy "Read opt-in study buddies" on public.study_buddy_profiles
  for select to authenticated
  using (opt_in = true or user_id = (select auth.uid()));

drop policy if exists "Users manage own study buddy profile" on public.study_buddy_profiles;
create policy "Users manage own study buddy profile" on public.study_buddy_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ============================================================================
-- F35. Success stories
-- ============================================================================
create table if not exists public.success_stories (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  author_name text not null check (char_length(author_name) between 1 and 60),
  score_before int not null,
  score_after int not null,
  months int not null default 3,
  tips text not null check (char_length(tips) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
alter table public.success_stories enable row level security;

drop policy if exists "Public read approved stories" on public.success_stories;
create policy "Public read approved stories" on public.success_stories
  for select to anon, authenticated
  using (
    status = 'approved'
    or user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Users submit own story" on public.success_stories;
create policy "Users submit own story" on public.success_stories
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

drop policy if exists "Admins moderate stories" on public.success_stories;
create policy "Admins moderate stories" on public.success_stories
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));
