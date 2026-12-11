-- Admin Panel v3 migration: bug fixes (A1, A2, A3, A7, A9) + features (B1, B2, B3, B4).
-- Idempotent. Run manually in the Supabase SQL Editor.

-- ============================================================================
-- A1. Fix admin_user_detail (email from auth.users, duration instead of minutes)
-- ============================================================================
create or replace function public.admin_user_detail(target uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  caller text;
  prof record;
  target_email text;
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

  select p.id, p.display_name, p.role, p.suspended, p.created_at
    into prof from public.profiles p where p.id = target;
  if not found then raise exception 'User not found'; end if;

  if caller in ('admin', 'owner') then
    select u.email::text into target_email from auth.users u where u.id = target;
  end if;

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
    'score', pt.score, 'total', pt.total, 'duration', pt.duration, 'taken_at', pt.taken_at
  ) order by pt.taken_at desc), '[]'::jsonb)
  into recent_tests
  from (select id, title, subject, score, total, duration, taken_at from public.practice_tests where user_id = target order by taken_at desc limit 20) pt;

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
    'email', target_email,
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

-- ============================================================================
-- A2 & A7. Fix admin_retention (no nested aggregates) + allow teachers
-- ============================================================================
create or replace function public.admin_retention(p_weeks int default 8)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  w int := greatest(1, least(coalesce(p_weeks, 8), 26));
  caller text;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner', 'teacher') then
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
    ),
    agg as (
      select
        cohort_week,
        count(*) as size,
        round(100.0 * count(*) filter (where w1) / greatest(count(*), 1)) as w1,
        round(100.0 * count(*) filter (where w2) / greatest(count(*), 1)) as w2,
        round(100.0 * count(*) filter (where w4) / greatest(count(*), 1)) as w4
      from hits
      group by cohort_week
    )
    select jsonb_agg(
      jsonb_build_object(
        'week', to_char(cohort_week, 'YYYY-MM-DD'),
        'size', size,
        'w1', w1,
        'w2', w2,
        'w4', w4
      ) order by cohort_week desc
    ) from agg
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
  if caller is null or caller not in ('admin', 'owner', 'teacher') then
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

-- ============================================================================
-- A3. Book overrides: add kind column
-- ============================================================================
alter table public.book_overrides add column if not exists kind text not null default 'books';

-- ============================================================================
-- A9. Enforce announcement audience in RLS
-- ============================================================================
drop policy if exists "Signed-in read active announcements" on public.announcements;
create policy "Signed-in read active announcements" on public.announcements
  for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role in ('admin', 'owner')
    )
    or (
      active = true
      and (starts_at is null or starts_at <= now())
      and (ends_at is null or ends_at >= now())
      and (
        audience = 'all'
        or (audience = 'students' and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('user', 'admin', 'owner')))
        or (audience = 'teachers' and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('teacher', 'admin', 'owner')))
      )
    )
  );

-- ============================================================================
-- B1. Announcement reach (views + dismissals + stats)
-- ============================================================================
create table if not exists public.announcement_views (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now(),
  dismissed_at timestamptz,
  primary key (announcement_id, user_id)
);
alter table public.announcement_views enable row level security;

drop policy if exists "Users read own announcement views" on public.announcement_views;
create policy "Users read own announcement views" on public.announcement_views
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Users insert own announcement views" on public.announcement_views;
create policy "Users insert own announcement views" on public.announcement_views
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Users update own announcement views" on public.announcement_views;
create policy "Users update own announcement views" on public.announcement_views
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.announcement_seen(p_id uuid, p_dismissed boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_id is null then return; end if;
  insert into public.announcement_views (announcement_id, user_id, seen_at, dismissed_at)
  values (p_id, uid, now(), case when p_dismissed then now() else null end)
  on conflict (announcement_id, user_id) do update
  set dismissed_at = case
    when p_dismissed and public.announcement_views.dismissed_at is null then now()
    else public.announcement_views.dismissed_at
  end;
end;
$$;
revoke all on function public.announcement_seen(uuid, boolean) from public, anon;
grant execute on function public.announcement_seen(uuid, boolean) to authenticated;

create or replace function public.admin_announcement_stats()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  caller text;
  cnt_all int := 0;
  cnt_students int := 0;
  cnt_teachers int := 0;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;

  select
    count(*),
    count(*) filter (where role = 'user'),
    count(*) filter (where role in ('teacher', 'admin', 'owner'))
  into cnt_all, cnt_students, cnt_teachers
  from public.profiles;

  return coalesce((
    with view_agg as (
      select
        av.announcement_id,
        count(*) as seen,
        count(*) filter (where av.dismissed_at is not null) as dismissed
      from public.announcement_views av
      group by av.announcement_id
    )
    select jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'seen', coalesce(v.seen, 0),
        'dismissed', coalesce(v.dismissed, 0),
        'audience_size', case
          when a.audience = 'students' then cnt_students
          when a.audience = 'teachers' then cnt_teachers
          else cnt_all
        end
      )
    )
    from public.announcements a
    left join view_agg v on v.announcement_id = a.id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_announcement_stats() from public, anon;
grant execute on function public.admin_announcement_stats() to authenticated;

-- ============================================================================
-- B2. Feedback reply columns + feedback_reply RPC
-- ============================================================================
alter table public.feedback add column if not exists reply text not null default '';
alter table public.feedback add column if not exists replied_at timestamptz;

create or replace function public.feedback_reply(p_id bigint, p_reply text, p_status text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  caller text;
  clean_reply text := coalesce(p_reply, '');
  next_status text := coalesce(nullif(trim(p_status), ''), 'seen');
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;
  if next_status not in ('new', 'seen', 'fixed', 'wontfix') then
    raise exception 'Invalid status';
  end if;

  update public.feedback
  set
    status = next_status,
    reply = clean_reply,
    replied_at = case when trim(clean_reply) <> '' then now() else replied_at end,
    updated_at = now()
  where id = p_id;
end;
$$;
revoke all on function public.feedback_reply(bigint, text, text) from public, anon;
grant execute on function public.feedback_reply(bigint, text, text) to authenticated;

-- ============================================================================
-- B3. Private Storage bucket for weekly backups
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do nothing;

-- ============================================================================
-- B4. AI usage tracking table + admin_ai_usage RPC
-- ============================================================================
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  feature text not null default '',
  model text not null default '',
  prompt_tokens int not null default 0,
  completion_tokens int not null default 0,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_created_idx on public.ai_usage(created_at desc);
create index if not exists ai_usage_user_day_idx on public.ai_usage(user_id, created_at desc);
alter table public.ai_usage enable row level security;

drop policy if exists "Admins read ai usage" on public.ai_usage;
create policy "Admins read ai usage" on public.ai_usage
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

create or replace function public.admin_ai_usage(p_days int default 30)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d int := greatest(1, least(coalesce(p_days, 30), 90));
  caller text;
  tot_calls int := 0;
  bad_calls int := 0;
  tot_prompt bigint := 0;
  tot_comp bigint := 0;
  daily_json jsonb;
  feat_json jsonb;
  model_json jsonb;
  top_json jsonb;
begin
  select p.role into caller from public.profiles p where p.id = auth.uid();
  if caller is null or caller not in ('admin', 'owner') then
    raise exception 'Not authorized';
  end if;

  select
    count(*),
    count(*) filter (where not ok),
    coalesce(sum(prompt_tokens), 0),
    coalesce(sum(completion_tokens), 0)
  into tot_calls, bad_calls, tot_prompt, tot_comp
  from public.ai_usage
  where created_at >= now() - make_interval(days => d);

  with days as (
    select generate_series(current_date - (d - 1), current_date, interval '1 day')::date as day
  ),
  agg as (
    select
      created_at::date as day,
      count(*) as calls,
      count(*) filter (where not ok) as failed
    from public.ai_usage
    where created_at >= current_date - (d - 1)
    group by created_at::date
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', to_char(days.day, 'YYYY-MM-DD'),
    'calls', coalesce(agg.calls, 0),
    'failed', coalesce(agg.failed, 0)
  ) order by days.day asc), '[]'::jsonb)
  into daily_json
  from days left join agg on agg.day = days.day;

  with feat_agg as (
    select coalesce(nullif(feature, ''), 'general') as feature, count(*) as calls
    from public.ai_usage
    where created_at >= now() - make_interval(days => d)
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('feature', feature, 'calls', calls) order by calls desc), '[]'::jsonb)
  into feat_json from feat_agg;

  with mod_agg as (
    select coalesce(nullif(model, ''), 'unknown') as model, count(*) as calls,
      coalesce(sum(prompt_tokens), 0) as prompt_tokens, coalesce(sum(completion_tokens), 0) as completion_tokens
    from public.ai_usage
    where created_at >= now() - make_interval(days => d)
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'model', model, 'calls', calls, 'prompt_tokens', prompt_tokens, 'completion_tokens', completion_tokens
  ) order by calls desc), '[]'::jsonb)
  into model_json from mod_agg;

  with user_agg as (
    select u.user_id, coalesce(nullif(p.display_name, ''), 'Student') as name, count(*) as calls
    from public.ai_usage u
    left join public.profiles p on p.id = u.user_id
    where u.user_id is not null and u.created_at >= now() - make_interval(days => d)
    group by u.user_id, p.display_name
    order by calls desc
    limit 10
  )
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'name', name, 'calls', calls) order by calls desc), '[]'::jsonb)
  into top_json from user_agg;

  return jsonb_build_object(
    'days', d,
    'total_calls', tot_calls,
    'failed_calls', bad_calls,
    'prompt_tokens', tot_prompt,
    'completion_tokens', tot_comp,
    'daily', daily_json,
    'by_feature', feat_json,
    'by_model', model_json,
    'top_users', top_json
  );
end;
$$;
revoke all on function public.admin_ai_usage(int) from public, anon;
grant execute on function public.admin_ai_usage(int) to authenticated;
