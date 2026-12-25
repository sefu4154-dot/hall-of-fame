-- Run this in the Supabase SQL Editor.
-- The admin panel calls this function with p_user_id and p_rank.
create or replace function public.admin_set_rank(p_user_id uuid, p_rank text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only administrators can change profile ranks';
  end if;

  if p_rank is not null and p_rank not in ('NOTICED', 'NOTABLE', 'KNOWN') then
    raise exception 'Invalid rank: %', p_rank;
  end if;

  update public.profiles
  set rank_override = p_rank
  where id = p_user_id;

  if not found then
    raise exception 'Profile not found';
  end if;
end;
$$;

revoke all on function public.admin_set_rank(uuid, text) from public;
grant execute on function public.admin_set_rank(uuid, text) to authenticated;
