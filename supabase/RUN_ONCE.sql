-- Push subscriptions repair (2026-12-20). Idempotent. Run in the Supabase SQL Editor.
-- The site already had a push_subscriptions table (columns id, user_id, subscription, created_at), so
-- "create table if not exists" in 20261218_v4_wave4.sql left it as it was and the new code could not find
-- the 'endpoint' column. This adds what the code uses and keeps the old rows.

alter table public.push_subscriptions add column if not exists endpoint text;
alter table public.push_subscriptions add column if not exists keys jsonb not null default '{}'::jsonb;

do $$
declare c record;
begin
  -- fill the new columns from the old combined column, if there is one with data
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'push_subscriptions' and column_name = 'subscription') then
    execute $q$
      update public.push_subscriptions
         set endpoint = coalesce(endpoint, (subscription::text)::jsonb ->> 'endpoint'),
             keys = case when keys = '{}'::jsonb then coalesce((subscription::text)::jsonb -> 'keys', '{}'::jsonb) else keys end
       where endpoint is null
    $q$;
  end if;
  -- rows with no usable endpoint cannot be pushed to
  delete from public.push_subscriptions where endpoint is null;
  -- any other old column must not block the new inserts (they do not write it)
  for c in select column_name from information_schema.columns
            where table_schema = 'public' and table_name = 'push_subscriptions'
              and is_nullable = 'NO' and column_default is null and is_identity = 'NO'
              and column_name not in ('id', 'user_id', 'endpoint', 'keys', 'created_at') loop
    execute format('alter table public.push_subscriptions alter column %I drop not null', c.column_name);
  end loop;
end $$;

alter table public.push_subscriptions alter column endpoint set not null;

-- upsert "on_conflict=endpoint" needs a unique index on it; keep the newest row per endpoint first
delete from public.push_subscriptions a using public.push_subscriptions b
 where a.endpoint = b.endpoint and a.ctid < b.ctid;
create unique index if not exists push_subscriptions_endpoint_key on public.push_subscriptions (endpoint);

alter table public.push_subscriptions enable row level security;
drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

notify pgrst, 'reload schema';

-- Real-time Online / Last-seen presence for Admin Users table (2026-12-11). Idempotent.

create or replace function public.get_all_presence()
returns table(user_id uuid, last_seen timestamptz, activity text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  return query select p.user_id, p.last_seen, p.activity from public.user_presence p;
end;
$$;

create or replace function public.presence_offline() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  update public.user_presence
     set last_seen = now() - interval '2 minutes'
   where user_id = me;
end;
$$;

grant execute on function public.get_all_presence() to authenticated;
grant execute on function public.presence_offline() to authenticated;

-- Owner-away rule (2026-11-30). Run after 20261129_games_lobbies.sql. Idempotent.
-- While the owner is anywhere on the site, only the owner starts the match.
-- Owner away: two or more players waiting -> the match starts by itself; fewer -> the lobby closes.

create or replace function public.game_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
declare m record; waiting int; gone constant interval := interval '150 seconds';
begin
  for m in select * from public.game_matches where status = 'lobby' for update skip locked loop
    -- people who closed the page free their seat (the owner is handled below)
    delete from public.game_match_players where match_id = m.id and user_id <> m.host and last_seen < now() - gone;
    if m.created_at < now() - interval '1 hour' then
      delete from public.game_matches where id = m.id;
    elsif not exists (select 1 from public.game_match_players where match_id = m.id and user_id = m.host and last_seen >= now() - gone) then
      select count(*) into waiting from public.game_match_players where match_id = m.id and user_id <> m.host;
      if waiting >= 2 then
        delete from public.game_match_players where match_id = m.id and user_id = m.host;
        update public.game_matches set status = 'playing', started_at = now() where id = m.id;
      else
        delete from public.game_matches where id = m.id;
      end if;
    end if;
  end loop;
  -- a running match nobody is attending any more is finished
  update public.game_matches g set status = 'done'
   where g.status = 'playing' and g.started_at < now() - interval '3 minutes'
     and not exists (select 1 from public.game_match_players p where p.match_id = g.id and not p.finished and p.last_seen >= now() - gone);
end $$;
revoke all on function public.game_cleanup() from public, anon, authenticated;

-- the owner's other pages on the site call this so the lobby knows they are still around
create or replace function public.game_heartbeat() returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is null then return false; end if;
  update public.game_match_players p set last_seen = now() from public.game_matches g
   where g.id = p.match_id and g.status = 'lobby' and g.host = auth.uid() and p.user_id = auth.uid();
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.game_heartbeat() from public, anon;
grant execute on function public.game_heartbeat() to authenticated;
