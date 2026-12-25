-- Owner-managed staff roles. This migration expects exactly one current
-- user_roles row with role='admin'; that account is preserved as the owner.
do $$
declare
  admin_count integer;
begin
  select count(*) into admin_count
  from public.user_roles
  where role::text = 'admin';
  if admin_count <> 1 then
    raise exception 'Expected exactly one existing admin account to become owner; found %.', admin_count;
  end if;
end;
$$;

create table if not exists public.admin_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.admin_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now()
);
insert into public.admin_owners(user_id)
select user_id from public.user_roles where role::text = 'admin'
on conflict (user_id) do nothing;

alter table public.admin_owners enable row level security;
alter table public.admin_staff enable row level security;
revoke all on public.admin_owners, public.admin_staff from public, anon, authenticated;

-- is_admin() remains owner-only, so reset_all_votes stays owner-only.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admin_owners where user_id = auth.uid());
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admin_staff where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

create or replace function public.admin_set_staff(p_user_id uuid, p_is_staff boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the project owner can manage staff'; end if;
  if p_user_id = auth.uid() then raise exception 'The owner cannot be changed through staff management'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'Profile not found'; end if;
  if p_is_staff then
    insert into public.admin_staff(user_id, granted_by) values (p_user_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from public.admin_staff where user_id = p_user_id;
  end if;
end;
$$;

create or replace function public.admin_list_profiles()
returns setof public.profiles language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis: doar administratorii pot continua.'; end if;
  return query select p.* from public.profiles as p order by p.created_at desc;
end;
$$;

create or replace function public.admin_list_reports()
returns setof public.reports language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis: doar administratorii pot continua.'; end if;
  return query select r.* from public.reports as r order by r.created_at desc;
end;
$$;

create or replace function public.admin_list_bans()
returns table(user_id uuid) language sql stable security definer set search_path = ''
as $$
  select b.user_id from public.user_bans as b where public.is_admin() or public.is_staff();
$$;

create or replace function public.admin_remove_ban(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis.'; end if;
  delete from public.user_bans where user_id = p_user_id;
end;
$$;

create or replace function public.admin_reset_profile_votes(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis.'; end if;
  delete from public.votes where target_profile = p_user_id;
  update public.profiles set known_count = 0, unknown_count = 0 where id = p_user_id;
  if not found then raise exception 'Profilul nu există.'; end if;
end;
$$;

create or replace function public.admin_resolve_report(p_report_id uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis.'; end if;
  if p_status not in ('reviewed','resolved','dismissed') then raise exception 'Status invalid.'; end if;
  update public.reports set status = p_status where id = p_report_id;
  if not found then raise exception 'Raportul nu există.'; end if;
end;
$$;

create or replace function public.admin_set_ban(p_user_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then raise exception 'Acces interzis.'; end if;
  if p_user_id = auth.uid() then raise exception 'Nu îți poți suspenda propriul cont.'; end if;
  insert into public.user_bans(user_id, reason, banned_at, banned_by)
  values (p_user_id, coalesce(nullif(trim(p_reason),''),'Suspendat de administrator'), now(), auth.uid())
  on conflict (user_id) do update set reason = excluded.reason, banned_at = now(), banned_by = auth.uid();
end;
$$;

create or replace function public.admin_set_discover_hidden(p_user_id uuid, p_hidden_until timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_staff()) then raise exception 'Only administrators can hide profiles from voting'; end if;
  if p_hidden_until is not null and p_hidden_until <= now() then raise exception 'The hide-until time must be in the future'; end if;
  update public.profiles set discover_hidden_until = p_hidden_until where id = p_user_id;
  if not found then raise exception 'Profile not found'; end if;
end;
$$;

create or replace function public.admin_set_rank(p_user_id uuid, p_rank text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_staff()) then raise exception 'Only administrators can change profile ranks'; end if;
  if p_rank is not null and p_rank not in ('NOTICED', 'NOTABLE', 'KNOWN') then raise exception 'Invalid rank: %', p_rank; end if;
  update public.profiles set rank_override = p_rank where id = p_user_id;
  if not found then raise exception 'Profile not found'; end if;
end;
$$;

-- Recreate the return type because profile controls now include staff status.
drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table (
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz,
  is_staff boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.rank_override::text, p.discover_hidden_until,
         exists (select 1 from public.admin_staff as s where s.user_id = p.id)
  from public.profiles as p
  where p.id = any(coalesce(p_user_ids, array[]::uuid[]))
    and (p.profile_complete is true or public.is_admin() or public.is_staff());
$$;

revoke all on function public.admin_set_staff(uuid, boolean) from public, anon;
grant execute on function public.admin_set_staff(uuid, boolean) to authenticated;
revoke all on function public.admin_list_profiles() from public, anon;
grant execute on function public.admin_list_profiles() to authenticated;
revoke all on function public.admin_list_reports() from public, anon;
grant execute on function public.admin_list_reports() to authenticated;
revoke all on function public.admin_list_bans() from public, anon;
grant execute on function public.admin_list_bans() to authenticated;
revoke all on function public.admin_remove_ban(uuid) from public, anon;
grant execute on function public.admin_remove_ban(uuid) to authenticated;
revoke all on function public.admin_reset_profile_votes(uuid) from public, anon;
grant execute on function public.admin_reset_profile_votes(uuid) to authenticated;
revoke all on function public.admin_resolve_report(uuid, text) from public, anon;
grant execute on function public.admin_resolve_report(uuid, text) to authenticated;
revoke all on function public.admin_set_ban(uuid, text) from public, anon;
grant execute on function public.admin_set_ban(uuid, text) to authenticated;
revoke all on function public.admin_set_discover_hidden(uuid, timestamptz) from public, anon;
grant execute on function public.admin_set_discover_hidden(uuid, timestamptz) to authenticated;
revoke all on function public.admin_set_rank(uuid, text) from public, anon;
grant execute on function public.admin_set_rank(uuid, text) to authenticated;
revoke all on function public.get_profile_controls(uuid[]) from public;
grant execute on function public.get_profile_controls(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';