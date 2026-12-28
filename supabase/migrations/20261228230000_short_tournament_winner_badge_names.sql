create or replace function public.hof_record_tournament_award()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.winner_profile_id is not null and (old.winner_profile_id is distinct from new.winner_profile_id) then
  insert into public.hof_tournament_awards(tournament_id,profile_id,badge_name)
  values(new.id,new.winner_profile_id,regexp_replace(new.prize_badge,' Tournament$',''))
  on conflict(tournament_id) do nothing;
 end if;
 return new;
end $$;
update public.hof_tournament_awards
set badge_name=regexp_replace(badge_name,' Tournament$','')
where badge_name like '% Tournament';