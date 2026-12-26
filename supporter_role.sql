-- Staff can grant or remove the supporter role; only profile controls expose it publicly.
create table if not exists public.supporters (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now()
);

alter table public.supporters enable row level security;
revoke all on public.supporters from public, anon, authenticated;

create or replace function public.admin_set_supporter(
  p_user_id uuid,
  p_is_supporter boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_staff()) then
    raise exception 'Doar stafful poate gestiona rolul de susținător.';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Profilul nu a fost găsit.';
  end if;

  if p_is_supporter then
    insert into public.supporters(user_id, granted_by)
    values (p_user_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from public.supporters where user_id = p_user_id;
  end if;
end;
$$;

drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table (
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz,
  is_staff boolean,
  is_founder boolean,
  is_supporter boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id,
         p.rank_override::text,
         p.discover_hidden_until,
         exists (select 1 from public.admin_staff as s where s.user_id = p.id),
         exists (select 1 from public.admin_owners as o where o.user_id = p.id),
         exists (select 1 from public.supporters as u where u.user_id = p.id)
  from public.profiles as p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]))
    and (p.profile_complete is true or public.is_admin() or public.is_staff());
$$;

revoke all on function public.admin_set_supporter(uuid, boolean) from public, anon;
grant execute on function public.admin_set_supporter(uuid, boolean) to authenticated;
revoke all on function public.get_profile_controls(uuid[]) from public;
grant execute on function public.get_profile_controls(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
