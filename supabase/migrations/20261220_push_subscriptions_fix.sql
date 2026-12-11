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
