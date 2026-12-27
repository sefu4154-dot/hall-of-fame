-- HALL OF FAME: incremental Battles matchmaking
-- Apply this migration once in Supabase SQL Editor.
-- Existing matchups and votes are preserved.
create or replace function public.ensure_battle_matchups()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_cycle_id bigint;
  current_phase text;
  next_profile_id uuid;
  pending_profile_id uuid;
begin
  -- Serialize pairing generation to prevent duplicate assignments.
  select settings.cycle_id, settings.phase
  into current_cycle_id, current_phase
  from public.battle_settings as settings
  where settings.singleton is true
  for update;

  if current_phase is distinct from 'voting' then return; end if;

  -- Keep every matchup already created in this cycle. Only profiles that
  -- have no matchup yet can be paired, including profiles completed later.
  for next_profile_id in
    select p.id
    from public.profiles as p
    where p.profile_complete is true
      and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
      and not exists (select 1 from public.user_bans as ub where ub.user_id = p.id)
      and not exists (
        select 1
        from public.battle_matchups as matchup
        where matchup.cycle_id = current_cycle_id
          and p.id in (matchup.profile_a, matchup.profile_b)
      )
    order by coalesce(p.known_count, 0), p.id
  loop
    if pending_profile_id is null then
      pending_profile_id := next_profile_id;
    else
      insert into public.battle_matchups(cycle_id, profile_a, profile_b)
      values (current_cycle_id, least(pending_profile_id, next_profile_id), greatest(pending_profile_id, next_profile_id))
      on conflict (cycle_id, profile_a, profile_b) do nothing;
      pending_profile_id := null;
    end if;
  end loop;
end;
$$;
