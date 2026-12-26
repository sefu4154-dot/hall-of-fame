-- Transfer project ownership to the requested existing Supabase account.
do $$
declare
  target_count integer;
  target_user_id uuid;
begin
  select count(*) into target_count
  from auth.users
  where lower(email) = lower('metaxaantonio@gmail.com');

  if target_count <> 1 then
    raise exception 'Expected exactly one auth account for metaxaantonio@gmail.com; found %.', target_count;
  end if;

  select id into target_user_id
  from auth.users
  where lower(email) = lower('metaxaantonio@gmail.com')
  limit 1;

  delete from public.admin_owners where user_id <> target_user_id;
  insert into public.admin_owners(user_id)
  values (target_user_id)
  on conflict (user_id) do nothing;
end;
$$;

-- Expose the founder flag with the profile controls used by the app badges.
drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table (
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz,
  is_staff boolean,
  is_founder boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id,
         p.rank_override::text,
         p.discover_hidden_until,
         exists (select 1 from public.admin_staff as s where s.user_id = p.id),
         exists (select 1 from public.admin_owners as o where o.user_id = p.id)
  from public.profiles as p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]))
    and (p.profile_complete is true or public.is_admin() or public.is_staff());
$$;

revoke all on function public.get_profile_controls(uuid[]) from public;
grant execute on function public.get_profile_controls(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
