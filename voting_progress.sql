-- Return the profile IDs the signed-in user has already voted on.
create or replace function public.get_voted_profile_ids()
returns table (target_profile uuid)
language sql
stable
security definer
set search_path = public
as $$
  select v.target_profile
  from public.votes as v
  where auth.uid() is not null
    and v.voter_id = auth.uid();
$$;

revoke all on function public.get_voted_profile_ids() from public, anon;
grant execute on function public.get_voted_profile_ids() to authenticated;

notify pgrst, 'reload schema';
