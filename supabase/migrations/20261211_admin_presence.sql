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
