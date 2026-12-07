-- One name everywhere (2026-12-10): Friends, Games, chat and the leaderboard show the profile name.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- 1. a profile name may hold spaces and apostrophes, so the old handle rule goes
alter table public.game_profiles drop constraint if exists game_profiles_nick_check;
alter table public.game_profiles add constraint game_profiles_nick_check
  check (nick = '' or (char_length(nick) between 1 and 40 and nick !~ '[[:cntrl:]]'));

-- 2. the name shown on the account's own profile
create or replace function public.profile_name(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select left(trim(regexp_replace(coalesce(
    nullif(trim(p.display_name), ''),
    nullif(trim(a.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(a.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(a.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(a.email, ''), '@', 1)), '[[:space:][:cntrl:]]+', ' ', 'g')), 36)
  from auth.users a left join public.profiles p on p.id = a.id
  where a.id = u;
$$;
revoke all on function public.profile_name(uuid) from public, anon, authenticated;

-- 3. copy it to the games nickname; two people with the same name get "Name 2", "Name 3"
create or replace function public.apply_profile_nick(u uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare base text := public.profile_name(u); candidate text; n int := 1;
begin
  if coalesce(base, '') = '' then return ''; end if;
  candidate := base;
  while exists (select 1 from public.game_profiles g where g.user_id <> u and lower(g.nick) = lower(candidate)) loop
    n := n + 1; candidate := base || ' ' || n;
  end loop;
  insert into public.game_profiles (user_id, nick) values (u, candidate)
    on conflict (user_id) do update set nick = excluded.nick, updated_at = now();
  return candidate;
end $$;
revoke all on function public.apply_profile_nick(uuid) from public, anon, authenticated;

-- 4. new accounts and renames follow automatically
create or replace function public.profile_nick_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.apply_profile_nick(new.id);
  return new;
exception when others then
  return new; -- never block a sign-up or a rename because of the nickname
end $$;
drop trigger if exists profile_nick_sync on public.profiles;
create trigger profile_nick_sync after insert or update of display_name on public.profiles
  for each row execute function public.profile_nick_sync();

-- 5. the site calls this for the signed-in person
create or replace function public.sync_my_nick() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  return public.apply_profile_nick(auth.uid());
end $$;
revoke all on function public.sync_my_nick() from public, anon;
grant execute on function public.sync_my_nick() to authenticated;

-- 6. everyone who already has an account, oldest first
do $$
declare r record;
begin
  for r in select a.id from auth.users a order by a.created_at, a.id loop
    perform public.apply_profile_nick(r.id);
  end loop;
end $$;
