-- Only the project owner may change profile ranks; staff retain other admin tools.
create or replace function public.admin_set_rank(p_user_id uuid, p_rank text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Doar fondatorul poate schimba rankurile.';
  end if;
  if p_rank is not null and p_rank not in ('NOTICED', 'NOTABLE', 'KNOWN') then
    raise exception 'Rank invalid: %', p_rank;
  end if;

  update public.profiles
  set rank_override = p_rank
  where id = p_user_id;

  if not found then
    raise exception 'Profilul nu a fost găsit.';
  end if;
end;
$$;

revoke all on function public.admin_set_rank(uuid, text) from public, anon;
grant execute on function public.admin_set_rank(uuid, text) to authenticated;

notify pgrst, 'reload schema';
