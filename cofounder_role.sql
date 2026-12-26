-- Grant co-founder capabilities to the account registered with this email.
-- Run after admin_staff.sql, founder_transfer.sql, supporter_role.sql, and
-- admin_manual_votes.sql have been applied.

do $$
begin
  if (select count(*) from auth.users where lower(email) = lower('jurchescudavid67@gmail.com')) <> 1 then
    raise exception 'Expected exactly one Supabase Auth account for jurchescudavid67@gmail.com.';
  end if;
end;
$$;

create or replace function public.is_cofounder()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where u.id = auth.uid()
      and lower(u.email) = lower('jurchescudavid67@gmail.com')
  );
$$;

revoke all on function public.is_cofounder() from public, anon;
grant execute on function public.is_cofounder() to authenticated;

-- Co-founder receives all staff permissions. The founder remains the only
-- account allowed to use the global vote reset function.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_staff as s where s.user_id = auth.uid()
  ) or public.is_cofounder();
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- The co-founder may grant or remove staff, but neither owner nor co-founder
-- accounts can be altered through this control.
create or replace function public.admin_set_staff(p_user_id uuid, p_is_staff boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_cofounder()) then
    raise exception 'Doar fondatorul sau co-fondatorul poate gestiona stafful.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Nu îți poți schimba propriul acces staff.';
  end if;
  if exists (select 1 from public.admin_owners as o where o.user_id = p_user_id)
     or exists (
       select 1 from auth.users as u
       where u.id = p_user_id
         and lower(u.email) = lower('jurchescudavid67@gmail.com')
     ) then
    raise exception 'Rolul fondatorului și al co-fondatorului este protejat.';
  end if;
  if not exists (select 1 from public.profiles as p where p.id = p_user_id) then
    raise exception 'Profilul nu a fost găsit.';
  end if;

  if p_is_staff then
    insert into public.admin_staff(user_id, granted_by)
    values (p_user_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from public.admin_staff where user_id = p_user_id;
  end if;
end;
$$;

revoke all on function public.admin_set_staff(uuid, boolean) from public, anon;
grant execute on function public.admin_set_staff(uuid, boolean) to authenticated;

-- Manual vote additions are available to the founder and co-founder only.
create or replace function public.admin_add_manual_votes(
  p_user_id uuid,
  p_known_votes integer,
  p_unknown_votes integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_cofounder()) then
    raise exception 'Doar fondatorul sau co-fondatorul poate adăuga voturi manuale.';
  end if;
  if p_known_votes is null or p_unknown_votes is null
     or p_known_votes < 0 or p_unknown_votes < 0 then
    raise exception 'Numărul de voturi trebuie să fie zero sau pozitiv.';
  end if;
  if p_known_votes = 0 and p_unknown_votes = 0 then
    raise exception 'Adaugă cel puțin un vot.';
  end if;

  update public.profiles
  set known_count = coalesce(known_count, 0) + p_known_votes,
      unknown_count = coalesce(unknown_count, 0) + p_unknown_votes,
      rank_override = null
  where id = p_user_id;

  if not found then
    raise exception 'Profilul nu a fost găsit.';
  end if;
end;
$$;

revoke all on function public.admin_add_manual_votes(uuid, integer, integer) from public, anon;
grant execute on function public.admin_add_manual_votes(uuid, integer, integer) to authenticated;

-- Refresh profile controls so the green badge is visible across the site.
drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table (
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
as $$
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
    and (p.profile_complete is true or public.is_admin() or public.is_staff());
$$;

revoke all on function public.get_profile_controls(uuid[]) from public;
grant execute on function public.get_profile_controls(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
