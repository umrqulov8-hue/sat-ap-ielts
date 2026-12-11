-- Wave 1 foundations (2026-12-15): F65 client_errors, F60 site_settings, F67 RLS/security fixes.
-- Idempotent: safe to run more than once in the Supabase SQL Editor.

begin;

-- ============================================================================
-- 1. F65: Error tracking (public.client_errors)
-- ============================================================================
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  page text not null default '',
  message text not null default '',
  stack text not null default '',
  ua text not null default '',
  resolved boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists client_errors_created_idx on public.client_errors (created_at desc);
create index if not exists client_errors_resolved_idx on public.client_errors (resolved, created_at desc);

alter table public.client_errors enable row level security;

revoke all on public.client_errors from anon, authenticated;
grant insert on public.client_errors to anon, authenticated;
grant select, update on public.client_errors to authenticated;

drop policy if exists "Anyone can report client errors" on public.client_errors;
create policy "Anyone can report client errors" on public.client_errors
  for insert to anon, authenticated
  with check (
    char_length(page) <= 300
    and char_length(message) between 1 and 2000
    and char_length(stack) <= 8000
    and char_length(ua) <= 500
    and (user_id is null or user_id = (select auth.uid()))
  );

drop policy if exists "Admins read client errors" on public.client_errors;
create policy "Admins read client errors" on public.client_errors
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

drop policy if exists "Admins update client errors" on public.client_errors;
create policy "Admins update client errors" on public.client_errors
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

-- ============================================================================
-- 2. F60: Site settings and maintenance mode (public.site_settings)
-- ============================================================================
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.site_settings enable row level security;

revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;

drop policy if exists "Anyone can read site settings" on public.site_settings;
create policy "Anyone can read site settings" on public.site_settings
  for select to anon, authenticated
  using (true);

drop policy if exists "Admins insert site settings" on public.site_settings;
create policy "Admins insert site settings" on public.site_settings
  for insert to authenticated
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

drop policy if exists "Admins update site settings" on public.site_settings;
create policy "Admins update site settings" on public.site_settings
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

drop policy if exists "Admins delete site settings" on public.site_settings;
create policy "Admins delete site settings" on public.site_settings
  for delete to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner')));

insert into public.site_settings (key, value)
values
  ('ai_daily_limit', '{"limit": 200}'::jsonb),
  ('signups_open', '{"open": true}'::jsonb),
  ('maintenance', '{"on": false, "message": "Ufq is undergoing scheduled maintenance. Please check back shortly."}'::jsonb)
on conflict (key) do nothing;

-- ============================================================================
-- 3. F67: RLS & RPC security fixes from 2026-12 audit
-- ============================================================================

-- 3a. Hide unpublished/hidden music tracks from non-admin users (only if table exists).
do $$
begin
  if to_regclass('public.music_tracks') is not null then
    execute 'drop policy if exists "Music read" on public.music_tracks';
    execute $p$
      create policy "Music read" on public.music_tracks
        for select to authenticated
        using (
          not hidden
          or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'owner'))
        )
    $p$;
  end if;
end $$;

-- 3b. Restore owner self-demotion guard in set_user_role (dropped in 20261205_teacher.sql)
--     and ensure execute is revoked from public/anon.
create or replace function public.set_user_role(target_user_id uuid, new_role text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  caller_role text;
  target_role text;
begin
  select p.role into caller_role from public.profiles p where p.id = (select auth.uid());
  if caller_role is null or caller_role not in ('owner', 'admin') then
    raise exception 'Not authorized';
  end if;
  if new_role is null or new_role not in ('user', 'teacher', 'admin', 'owner') then
    raise exception 'Invalid role';
  end if;
  if target_user_id = (select auth.uid()) and caller_role = 'owner' and new_role <> 'owner' then
    raise exception 'Owners cannot demote themselves';
  end if;
  select p.role into target_role from public.profiles p where p.id = target_user_id;
  if target_role is null then
    raise exception 'User not found';
  end if;
  if caller_role = 'admin' and (new_role not in ('user', 'teacher') or target_role not in ('user', 'teacher')) then
    raise exception 'Only an owner can change admin or owner roles';
  end if;
  update public.profiles set role = new_role, updated_at = pg_catalog.now()
  where id = target_user_id;
end;
$$;

-- 3c. Revoke default PUBLIC/anon EXECUTE on RPCs that omitted REVOKE in earlier migrations.
do $$
declare f text;
begin
  foreach f in array array[
    'public.set_user_role(uuid, text)',
    'public.get_all_presence()',
    'public.presence_offline()',
    'public.chat_of_file(text)'
  ]
  loop
    if to_regprocedure(f) is not null then
      execute format('revoke all on function %s from public, anon', f);
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;

-- 3d. Re-assert least-privilege table grants for anon (keeping only client_errors INSERT).
revoke update, delete, truncate, references, trigger on all tables in schema public from anon;

commit;
