create or replace function public.get_profile_controls(p_user_ids uuid[])
returns table(
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz,
  is_staff boolean,
  is_founder boolean,
  is_supporter boolean,
  is_cofounder boolean
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.id,
    p.rank_override::text,
    p.discover_hidden_until,
    exists (select 1 from public.admin_staff as s where s.user_id = p.id),
    exists (select 1 from public.admin_owners as o where o.user_id = p.id),
    exists (select 1 from public.supporters as s where s.user_id = p.id),
    exists (
      select 1 from auth.users as u
      where u.id = p.id
        and lower(u.email) = lower('jurchescudavid67@gmail.com')
    )
  from public.profiles as p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]))
    and case
      when auth.uid() is null then p.profile_complete is true
      else p.profile_complete is true or public.is_admin() or public.is_staff()
    end;
$function$;