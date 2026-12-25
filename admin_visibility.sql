-- Temporary hiding of a profile from the voting/discovery page.
alter table public.profiles
  add column if not exists discover_hidden_until timestamptz;

create or replace function public.admin_set_discover_hidden(
  p_user_id uuid,
  p_hidden_until timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only administrators can hide profiles from voting';
  end if;

  if p_hidden_until is not null and p_hidden_until <= now() then
    raise exception 'The hide-until time must be in the future';
  end if;

  update public.profiles
  set discover_hidden_until = p_hidden_until
  where id = p_user_id;

  if not found then
    raise exception 'Profile not found';
  end if;
end;
$$;

revoke all on function public.admin_set_discover_hidden(uuid, timestamptz) from public;
grant execute on function public.admin_set_discover_hidden(uuid, timestamptz) to authenticated;

-- The browser uses this function to read the rank and temporary visibility
-- state for profiles returned by the existing discovery/admin list functions.
create or replace function public.get_profile_controls(p_user_ids uuid[])
returns table (
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.rank_override::text, p.discover_hidden_until
  from public.profiles as p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]))
    and (p.profile_complete is true or public.is_admin());
$$;

revoke all on function public.get_profile_controls(uuid[]) from public;
grant execute on function public.get_profile_controls(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
