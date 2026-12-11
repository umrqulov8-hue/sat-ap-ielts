-- v4 review fixes (2026-12-12). Idempotent: safe to run more than once in the Supabase SQL Editor.
-- Run after 20261218_v4_wave4.sql.
--   1. XP can no longer be farmed from the browser (per-kind daily caps, no client "referral" XP)
--   2. Certificates are issued by the server from real results, not written by the student
--   3. League tier can only be changed by the weekly job, not by the student
--   4. Homework is marked done by the server after it sees real work
--   5. Discussion: author name, vote counts and flags are set by the server
--   6. Referral codes must be the full 8-character code
--   7. SEO sample questions: anonymous read of public samples only; questions can be hidden
--   8. Parent weekly emails can be switched off from the email's link
--   9. Classes: the class / class_members policies pointed at each other ("infinite recursion"); they now use helper functions

-- ============================================================================
-- 1. XP: daily caps per kind; "referral" XP only through claim_referral
-- ============================================================================
create or replace function public.xp_award(p_kind text, p_ref text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  amt int := 0;
  cap int := 0;
  today_n int := 0;
  today_xp bigint := 0;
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
    when 'word_game' then 10
    when 'reading' then 5
    else 0   -- 'referral' is not here on purpose: only claim_referral may give it
  end;
  if amt = 0 then raise exception 'Invalid XP kind'; end if;

  -- how many of this kind a person can honestly earn in one day
  cap := case p_kind
    when 'q_right' then 600
    when 'q_wrong' then 600
    when 'set_done' then 40
    when 'mock' then 6
    when 'qotd' then 1
    when 'mistake_fixed' then 150
    when 'lesson_done' then 30
    when 'vocab_review' then 400
    when 'mission' then 4
    when 'word_game' then 3
    when 'reading' then 12
    else 0
  end;

  select count(*), coalesce(sum(amount), 0) into today_n, today_xp
    from public.xp_events
   where user_id = uid and created_at >= date_trunc('day', now());
  select count(*) into today_n from public.xp_events
   where user_id = uid and kind = p_kind and created_at >= date_trunc('day', now());

  if today_n < cap and today_xp < 2500 then
    if clean_ref = '' then
      insert into public.xp_events (user_id, kind, amount, ref) values (uid, p_kind, amt, '');
      inserted := true;
    else
      insert into public.xp_events (user_id, kind, amount, ref) values (uid, p_kind, amt, clean_ref)
      on conflict (user_id, kind, ref) where ref <> '' do nothing;
      inserted := found;
    end if;
  end if;

  select coalesce(sum(amount), 0) into total_xp from public.xp_events where user_id = uid;
  lvl := greatest(1, floor(sqrt(total_xp::numeric / 25.0))::int + 1);
  return jsonb_build_object('awarded', inserted, 'amount', case when inserted then amt else 0 end, 'total_xp', total_xp, 'level', lvl);
end;
$$;
revoke all on function public.xp_award(text, text) from public, anon;
grant execute on function public.xp_award(text, text) to authenticated;

-- ============================================================================
-- 2. Certificates: read-only for students; issue_certificates() checks the real numbers
-- ============================================================================
drop policy if exists "Users manage own certificates" on public.certificates;
drop policy if exists "Users read own certificates" on public.certificates;
create policy "Users read own certificates" on public.certificates
  for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on public.certificates from authenticated, anon;

-- one certificate per person per milestone
delete from public.certificates c
 where exists (select 1 from public.certificates d
                where d.user_id = c.user_id and d.milestone = c.milestone
                  and (d.issued_at, d.id) < (c.issued_at, c.id));
create unique index if not exists certificates_user_milestone_idx on public.certificates (user_id, milestone);

create or replace function public.issue_certificates()
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  pname text;
  solved bigint := 0;
  best_mock numeric := 0;
  best_streak int := 0;
  earned text[] := '{}';
  m text;
  made int := 0;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select coalesce(nullif(trim(display_name), ''), 'Student') into pname from public.profiles where id = uid;
  pname := coalesce(pname, 'Student');

  select coalesce(sum(total), 0) into solved from public.practice_tests where user_id = uid;
  -- a mock is a practice_tests row with subject 'SAT'; a 20-question sample or longer counts
  select coalesce(max(800.0 * score / nullif(total, 0)), 0) into best_mock
    from public.practice_tests where user_id = uid and subject = 'SAT' and total >= 20;
  select coalesce(max(cnt), 0) into best_streak from (
    select count(*) as cnt from (
      select login_date, login_date - (row_number() over (order by login_date))::int as grp
        from (select distinct login_date from public.login_streaks where user_id = uid) d
    ) x group by grp
  ) y;

  if solved >= 1000 then earned := array_append(earned, '1,000 questions solved'::text); end if;
  if best_mock >= 600 then earned := array_append(earned, 'Mock test 600+'::text); end if;
  if best_mock >= 700 then earned := array_append(earned, 'Mock test 700+'::text); end if;
  if best_streak >= 30 then earned := array_append(earned, '30-day streak'::text); end if;

  foreach m in array earned loop
    insert into public.certificates (code, user_id, recipient_name, milestone)
    values (upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 10)), uid, pname, m)
    on conflict (user_id, milestone) do nothing;
    if found then made := made + 1; end if;
  end loop;

  return jsonb_build_object('issued', made, 'solved', solved, 'best_mock', round(best_mock), 'best_streak', best_streak);
end;
$$;
revoke all on function public.issue_certificates() from public, anon;
grant execute on function public.issue_certificates() to authenticated;

-- ============================================================================
-- 3. League: students may only join or leave; tier and cohort belong to the weekly job
-- ============================================================================
revoke insert, update on public.league_members from authenticated, anon;
grant insert (user_id, opt_in, updated_at) on public.league_members to authenticated;
grant update (user_id, opt_in, updated_at) on public.league_members to authenticated;

-- ============================================================================
-- 4. Homework: completion is checked by the server
-- ============================================================================
drop policy if exists "Users manage own assignment status" on public.assignment_status;
drop policy if exists "Read own or taught assignment status" on public.assignment_status;
create policy "Read own or taught assignment status" on public.assignment_status
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.assignments a where a.id = assignment_id and a.teacher_id = (select auth.uid()))
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );
revoke insert, update, delete on public.assignment_status from authenticated, anon;

create or replace function public.complete_assignment(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  asg record;
  sc int := null;
  tot int := null;
  ok boolean := false;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  select a.id, a.kind, a.spec, a.created_at into asg
    from public.assignments a
    join public.class_members cm on cm.class_id = a.class_id and cm.user_id = uid
   where a.id = p_id;
  if not found then raise exception 'This homework is not assigned to you'; end if;

  if asg.kind = 'practice' then
    select score, total into sc, tot from public.practice_tests
     where user_id = uid and taken_at >= asg.created_at and total >= 1
     order by taken_at desc limit 1;
    ok := found;
  elsif asg.kind = 'mock' then
    select score, total into sc, tot from public.practice_tests
     where user_id = uid and subject = 'SAT' and taken_at >= asg.created_at
     order by taken_at desc limit 1;
    ok := found;
  elsif asg.kind = 'video' then
    ok := exists (select 1 from public.learning_progress
                   where user_id = uid and kind = 'video' and done_at >= asg.created_at);
  elsif asg.kind = 'vocab' then
    ok := (select count(*) from public.xp_events
            where user_id = uid and kind = 'vocab_review' and created_at >= asg.created_at) >= 10;
  end if;

  if not ok then
    raise exception 'We did not find finished work for this homework yet. Do it first, then try again.';
  end if;

  insert into public.assignment_status (assignment_id, user_id, completed_at, score, total)
  values (p_id, uid, now(), sc, tot)
  on conflict (assignment_id, user_id) do update
    set completed_at = excluded.completed_at, score = excluded.score, total = excluded.total;
  return jsonb_build_object('ok', true, 'score', sc, 'total', tot);
end;
$$;
revoke all on function public.complete_assignment(uuid) from public, anon;
grant execute on function public.complete_assignment(uuid) to authenticated;

-- ============================================================================
-- 5. Discussion: name, votes and visibility are set by the server
-- ============================================================================
create or replace function public.question_comment_before_insert()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.author_name := coalesce(nullif(trim((select display_name from public.profiles where id = new.user_id)), ''), 'Student');
  new.upvotes := 0;
  new.hidden := false;
  return new;
end;
$$;
drop trigger if exists question_comment_before_insert on public.question_comments;
create trigger question_comment_before_insert
  before insert on public.question_comments
  for each row execute function public.question_comment_before_insert();

create or replace function public.question_comment_votes_count()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare cid bigint;
begin
  if tg_op = 'DELETE' then cid := old.comment_id; else cid := new.comment_id; end if;
  update public.question_comments
     set upvotes = (select count(*) from public.question_comment_votes where comment_id = cid)
   where id = cid;
  return null;
end;
$$;
drop trigger if exists question_comment_votes_count on public.question_comment_votes;
create trigger question_comment_votes_count
  after insert or delete on public.question_comment_votes
  for each row execute function public.question_comment_votes_count();

-- make the existing numbers right
update public.question_comments c
   set upvotes = (select count(*) from public.question_comment_votes v where v.comment_id = c.id);

-- ============================================================================
-- 6. Referral: the full 8-character code only
-- ============================================================================
create or replace function public.claim_referral(p_code text, p_device_hash text default '')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ref_uid uuid;
  has_practice boolean := false;
  clean_code text := lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-fA-F]', '', 'g'));
  clean_hash text := left(coalesce(p_device_hash, ''), 64);
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if exists (select 1 from public.referrals where referred_id = uid) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;
  if length(clean_code) <> 8 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;
  select id into ref_uid from public.profiles
    where substr(replace(id::text, '-', ''), 1, 8) = clean_code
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
  values (ref_uid, uid, clean_code, clean_hash, true);
  insert into public.xp_events (user_id, kind, amount, ref) values (uid, 'referral', 100, 'ref:' || uid::text) on conflict do nothing;
  insert into public.xp_events (user_id, kind, amount, ref) values (ref_uid, 'referral', 100, 'ref:' || uid::text) on conflict do nothing;
  return jsonb_build_object('ok', true, 'xp', 100);
end;
$$;
revoke all on function public.claim_referral(text, text) from public, anon;
grant execute on function public.claim_referral(text, text) to authenticated;

-- ============================================================================
-- 7. Questions: hidden flag, and public samples readable by anyone (SEO pages)
-- ============================================================================
alter table public.questions add column if not exists hidden boolean not null default false;

drop policy if exists "Anyone reads public sample questions" on public.questions;
create policy "Anyone reads public sample questions" on public.questions
  for select to anon
  using (public_sample = true and hidden = false);

-- ============================================================================
-- 8. Parent weekly email: switch off from the link in the email (no sign-in needed)
-- ============================================================================
create or replace function public.parent_unsubscribe(p_token text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.parent_links set weekly_email = false where token = trim(coalesce(p_token, ''));
  return found;
end;
$$;
revoke all on function public.parent_unsubscribe(text) from public;
grant execute on function public.parent_unsubscribe(text) to anon, authenticated;

-- ============================================================================
-- 9. Classes: break the policy loop (classes -> class_members -> classes ...)
-- ============================================================================
create or replace function public.is_class_teacher(p_class uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.classes c where c.id = p_class and c.teacher_id = auth.uid());
$$;
create or replace function public.is_class_member(p_class uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_members m where m.class_id = p_class and m.user_id = auth.uid());
$$;
revoke all on function public.is_class_teacher(uuid) from public, anon;
revoke all on function public.is_class_member(uuid) from public, anon;
grant execute on function public.is_class_teacher(uuid) to authenticated;
grant execute on function public.is_class_member(uuid) to authenticated;

drop policy if exists "Students read joined classes" on public.classes;
create policy "Students read joined classes" on public.classes
  for select to authenticated
  using (public.is_class_member(id));

drop policy if exists "Users read own class memberships" on public.class_members;
create policy "Users read own class memberships" on public.class_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_class_teacher(class_id)
    or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
  );

drop policy if exists "Students read class assignments" on public.assignments;
create policy "Students read class assignments" on public.assignments
  for select to authenticated
  using (public.is_class_member(class_id));
