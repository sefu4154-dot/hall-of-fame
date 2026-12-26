-- Replace manual rank assignment with founder-only vote count adjustments.
update public.profiles
set rank_override = null
where rank_override is not null;

drop function if exists public.admin_set_rank(uuid, text);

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
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Doar fondatorul poate adăuga voturi manuale.';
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

notify pgrst, 'reload schema';
