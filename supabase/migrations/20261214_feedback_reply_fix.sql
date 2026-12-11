-- Fix feedback_reply (2026-12-14). Idempotent: safe to run more than once in the Supabase SQL Editor.
-- The v3 version wrote to feedback.updated_at, a column that does not exist, so every call failed
-- and the admin page only saved replies through its direct-update fallback.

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
    replied_at = case when trim(clean_reply) <> '' and clean_reply is distinct from reply then now() else replied_at end
  where id = p_id;
  if not found then raise exception 'Feedback not found'; end if;
end;
$$;
revoke all on function public.feedback_reply(bigint, text, text) from public, anon;
grant execute on function public.feedback_reply(bigint, text, text) to authenticated;
