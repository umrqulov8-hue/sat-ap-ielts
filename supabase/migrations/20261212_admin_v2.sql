-- Admin Panel v2 (2026-12-12). Idempotent: safe to run more than once in the Supabase SQL Editor.
-- Run after 20261125_admin_panel.sql, 20261204_community.sql, 20261205_teacher.sql, and 20261211_admin_presence.sql.

-- 1. Announcements ---------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  level text not null default 'info' check (level in ('info', 'warning', 'success')),
  audience text not null default 'all' check (audience in ('all', 'students', 'teachers')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;

drop policy if exists "Signed-in read active announcements" on public.announcements;
create policy "Signed-in read active announcements" on public.announcements
  for select to authenticated
  using (
    (active and starts_at <= now() and (ends_at is null or ends_at > now()))
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements" on public.announcements
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- 2. Feedback inbox --------------------------------------------------------------
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  page text not null default '',
  kind text not null default 'bug' check (kind in ('bug', 'idea', 'content', 'other')),
  body text not null check (length(body) between 3 and 4000),
  status text not null default 'new' check (status in ('new', 'seen', 'fixed', 'wontfix')),
  admin_note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists feedback_status_idx on public.feedback (status, created_at desc);
alter table public.feedback enable row level security;

drop policy if exists "Users insert own feedback" on public.feedback;
create policy "Users insert own feedback" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users read own feedback" on public.feedback;
create policy "Users read own feedback" on public.feedback
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Admins update feedback" on public.feedback;
create policy "Admins update feedback" on public.feedback
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- 3. Book Box overrides ----------------------------------------------------------
create table if not exists public.book_overrides (
  src text not null,
  book_id text not null,
  hidden boolean not null default false,
  featured boolean not null default false,
  featured_rank int not null default 0,
  note text not null default '',
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (src, book_id)
);
alter table public.book_overrides enable row level security;

drop policy if exists "Anyone read book overrides" on public.book_overrides;
create policy "Anyone read book overrides" on public.book_overrides
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins write book overrides" on public.book_overrides;
create policy "Admins write book overrides" on public.book_overrides
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- 4. Vocabulary edits ------------------------------------------------------------
create table if not exists public.vocab_edits (
  word text primary key,
  definition text,
  example text,
  synonyms text[],
  hidden boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.vocab_edits enable row level security;

drop policy if exists "Signed-in read vocab edits" on public.vocab_edits;
create policy "Signed-in read vocab edits" on public.vocab_edits
  for select to authenticated
  using (true);

drop policy if exists "Admins write vocab edits" on public.vocab_edits;
create policy "Admins write vocab edits" on public.vocab_edits
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- 5. Analytics & Detail RPCs -----------------------------------------------------
create or replace function public.admin_retention(p_weeks int default 8)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w int := greatest(1, least(coalesce(p_weeks, 8), 26));
  caller text;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;

  return coalesce((
    with cohorts as (
      select
        date_trunc('week', p.created_at)::date as cohort_week,
        p.id as uid,
        p.created_at::date as signup_date
      from public.profiles p
      where p.created_at >= date_trunc('week', now()) - make_interval(weeks => w - 1)
    ),
    hits as (
      select
        c.cohort_week,
        c.uid,
        bool_or(l.login_date between c.signup_date + 7 and c.signup_date + 13) as w1,
        bool_or(l.login_date between c.signup_date + 14 and c.signup_date + 20) as w2,
        bool_or(l.login_date between c.signup_date + 28 and c.signup_date + 34) as w4
      from cohorts c
      left join public.login_streaks l on l.user_id = c.uid
      group by c.cohort_week, c.uid
    )
    select jsonb_agg(
      jsonb_build_object(
        'week', to_char(cohort_week, 'YYYY-MM-DD'),
        'size', count(*),
        'w1', round(100.0 * count(*) filter (where w1) / greatest(count(*), 1)),
        'w2', round(100.0 * count(*) filter (where w2) / greatest(count(*), 1)),
        'w4', round(100.0 * count(*) filter (where w4) / greatest(count(*), 1))
      ) order by cohort_week desc
    ) from hits group by cohort_week
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_retention(int) from public, anon;
grant execute on function public.admin_retention(int) to authenticated;

create or replace function public.admin_funnel(p_days int default 30)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d int := greatest(1, least(coalesce(p_days, 30), 365));
  caller text;
  c_signup int := 0;
  c_practice int := 0;
  c_mock int := 0;
  c_return int := 0;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;

  with recent as (
    select p.id as uid from public.profiles p where p.created_at >= now() - make_interval(days => d)
  )
  select
    count(*),
    count(*) filter (where exists (select 1 from public.practice_tests pt where pt.user_id = r.uid and pt.total >= 1)),
    count(*) filter (where exists (select 1 from public.practice_tests pt where pt.user_id = r.uid and (pt.subject = 'SAT' or pt.total >= 40))),
    count(*) filter (where (select count(distinct ls.login_date) from public.login_streaks ls where ls.user_id = r.uid) >= 3)
  into c_signup, c_practice, c_mock, c_return
  from recent r;

  return jsonb_build_object(
    'days', d,
    'steps', jsonb_build_array(
      jsonb_build_object('label', 'Signed up', 'count', c_signup),
      jsonb_build_object('label', 'Answered ≥1 practice', 'count', c_practice),
      jsonb_build_object('label', 'Finished ≥1 mock/full test', 'count', c_mock),
      jsonb_build_object('label', 'Returned ≥3 days', 'count', c_return)
    )
  );
end;
$$;
revoke all on function public.admin_funnel(int) from public, anon;
grant execute on function public.admin_funnel(int) to authenticated;

create or replace function public.admin_user_detail(target uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  caller text;
  prof record;
  ls_seen timestamptz;
  login_days int := 0;
  cur_streak int := 0;
  d_check date := current_date;
  recent_tests jsonb;
  dom_acc jsonb;
  rep_count int := 0;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner', 'teacher') then
    raise exception 'Not authorized';
  end if;

  select p.id, p.email, p.display_name, p.role, p.suspended, p.created_at
    into prof from public.profiles p where p.id = target;
  if not found then raise exception 'User not found'; end if;

  select up.last_seen into ls_seen from public.user_presence up where up.user_id = target;
  select count(*) into login_days from public.login_streaks ls where ls.user_id = target;

  if not exists (select 1 from public.login_streaks ls where ls.user_id = target and ls.login_date = d_check) then
    d_check := d_check - 1;
  end if;
  while exists (select 1 from public.login_streaks ls where ls.user_id = target and ls.login_date = d_check) loop
    cur_streak := cur_streak + 1;
    d_check := d_check - 1;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pt.id, 'title', pt.title, 'subject', pt.subject,
    'score', pt.score, 'total', pt.total, 'minutes', pt.minutes, 'taken_at', pt.taken_at
  ) order by pt.taken_at desc), '[]'::jsonb)
  into recent_tests
  from (select * from public.practice_tests where user_id = target order by taken_at desc limit 20) pt;

  select coalesce(jsonb_agg(jsonb_build_object(
    'subject', s, 'attempts', cnt, 'accuracy', round(100.0 * ok / greatest(tot, 1))
  ) order by round(100.0 * ok / greatest(tot, 1)) asc), '[]'::jsonb)
  into dom_acc
  from (
    select coalesce(pt.subject, 'Mixed') as s, count(*) as cnt, sum(pt.score) as ok, sum(pt.total) as tot
    from public.practice_tests pt where pt.user_id = target group by coalesce(pt.subject, 'Mixed')
  ) q;

  select count(*) into rep_count
  from public.chat_reports cr
  join public.chat_messages cm on cm.id = cr.message_id
  where cm.user_id = target;

  return jsonb_build_object(
    'id', prof.id,
    'email', case when caller in ('admin', 'owner') then prof.email else null end,
    'display_name', prof.display_name,
    'role', prof.role,
    'suspended', prof.suspended,
    'created_at', prof.created_at,
    'last_seen', ls_seen,
    'login_days', login_days,
    'streak', cur_streak,
    'recent_tests', recent_tests,
    'domains', dom_acc,
    'reports_against', rep_count
  );
end;
$$;
revoke all on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;

create or replace function public.feedback_counts()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare caller text;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;
  return jsonb_build_object(
    'new', (select count(*) from public.feedback where status = 'new'),
    'seen', (select count(*) from public.feedback where status = 'seen'),
    'fixed', (select count(*) from public.feedback where status = 'fixed')
  );
end;
$$;
revoke all on function public.feedback_counts() from public, anon;
grant execute on function public.feedback_counts() to authenticated;
