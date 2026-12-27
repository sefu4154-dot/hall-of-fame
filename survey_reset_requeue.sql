alter table public.profiles
  add column if not exists survey_reset_at timestamptz;

create or replace function public.admin_reset_profile_votes(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_admin() or public.is_staff()) then
    raise exception 'Acces interzis.';
  end if;

  update public.profiles
  set known_count = 0,
      unknown_count = 0,
      survey_reset_at = now()
  where id = p_user_id;

  if not found then
    raise exception 'Profilul nu există.';
  end if;

  delete from public.votes
  where target_profile = p_user_id;
end;
$$;

revoke all on function public.admin_reset_profile_votes(uuid) from public, anon;
grant execute on function public.admin_reset_profile_votes(uuid) to authenticated;

create or replace function public.get_recently_reset_profile_ids()
returns table (profile_id uuid, reset_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.survey_reset_at
  from public.profiles as p
  where p.profile_complete is true
    and p.survey_reset_at is not null
  order by p.survey_reset_at desc
  limit 100;
$$;

revoke all on function public.get_recently_reset_profile_ids() from public;
grant execute on function public.get_recently_reset_profile_ids() to anon, authenticated;

notify pgrst, 'reload schema';
