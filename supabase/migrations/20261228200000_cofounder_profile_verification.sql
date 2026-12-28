create or replace function public.hof_founder_set_verified(p_user_id uuid,p_verified boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not (
       exists (select 1 from public.admin_owners where user_id = auth.uid())
       or public.is_cofounder()
     ) then
    raise exception 'Doar fondatorul sau co-fondatorul poate verifica profiluri.';
  end if;

  update public.profiles
  set is_verified = coalesce(p_verified, false)
  where id = p_user_id and profile_complete = true;

  if not found then
    raise exception 'Profilul nu a fost găsit.';
  end if;

  insert into public.hof_staff_activity(actor_id, action, target_id, details)
  values (
    auth.uid(),
    case when p_verified then 'profile_verified' else 'profile_verification_removed' end,
    p_user_id,
    jsonb_build_object('is_verified', p_verified)
  );
end;
$$;

revoke all on function public.hof_founder_set_verified(uuid, boolean) from public, anon;
grant execute on function public.hof_founder_set_verified(uuid, boolean) to authenticated;
