-- Public leaderboard data: only completed profiles are ranked.
-- Positions use known_count descending, then account creation time and id
-- for a stable order when two profiles have the same vote count.

create or replace function public.get_profile_positions(p_user_ids uuid[])
returns table (user_id uuid, leaderboard_position bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with ordered_profiles as (
    select
      p.id,
      row_number() over (
        order by coalesce(p.known_count, 0) desc, p.created_at asc, p.id asc
      ) as leaderboard_position
    from public.profiles as p
    where p.profile_complete is true
      and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
  )
  select ranked.id, ranked.leaderboard_position
  from ordered_profiles as ranked
  where ranked.id = any(coalesce(p_user_ids, array[]::uuid[]));
$$;

create or replace function public.get_leaderboard_top10()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select p.*
  from public.profiles as p
  where p.profile_complete is true
    and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
  order by coalesce(p.known_count, 0) desc, p.created_at asc, p.id asc
  limit 10;
$$;

revoke all on function public.get_profile_positions(uuid[]) from public;
revoke all on function public.get_leaderboard_top10() from public;
grant execute on function public.get_profile_positions(uuid[]) to anon, authenticated;
grant execute on function public.get_leaderboard_top10() to anon, authenticated;

notify pgrst, 'reload schema';
