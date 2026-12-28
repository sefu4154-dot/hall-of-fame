create table if not exists public.hof_tournament_awards(
 id uuid primary key default gen_random_uuid(),
 tournament_id uuid not null unique references public.hof_tournaments(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 badge_name text not null,
 awarded_at timestamptz not null default now()
);
alter table public.hof_tournament_awards enable row level security;
drop policy if exists "Anyone can read tournament awards" on public.hof_tournament_awards;
create policy "Anyone can read tournament awards" on public.hof_tournament_awards for select using(true);
grant select on public.hof_tournament_awards to anon,authenticated;
create or replace function public.hof_record_tournament_award()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.winner_profile_id is not null and (old.winner_profile_id is distinct from new.winner_profile_id) then
  insert into public.hof_tournament_awards(tournament_id,profile_id,badge_name)
  values(new.id,new.winner_profile_id,new.prize_badge)
  on conflict(tournament_id) do nothing;
 end if;
 return new;
end $$;
drop trigger if exists hof_tournament_award_winner on public.hof_tournaments;
create trigger hof_tournament_award_winner after update of winner_profile_id on public.hof_tournaments for each row execute function public.hof_record_tournament_award();
create or replace function public.hof_tournament_sync() returns void language plpgsql security definer set search_path=public,auth as $$
declare t record; v_ids uuid[]; v_count integer; v_rounds integer; v_bracket integer; v_round integer; v_match integer; v_a uuid; v_b uuid; v_winners uuid[]; v_winner uuid; v_phase_end timestamptz; v_active_count integer; v_profile_count integer; v_desired integer;
 v_badges text[]:=array['⭐ Star Tournament','🌟 Rising Star Tournament','💎 Diamond Tournament','🔥 Fire Tournament','⚡ MVP Tournament','👑 Legend Tournament','🏆 Champion Tournament','🎖️ Elite Tournament','🛡️ Veteran Tournament','🥇 Gold Tournament'];
begin
 perform pg_advisory_xact_lock(hashtext('hof_tournament_sync'));
 for t in select * from public.hof_tournaments where status in ('registration','active','results') order by created_at for update loop
  if t.status='registration' and t.registration_ends_at<=now() then
   select array_agg(profile_id order by random()),count(*) into v_ids,v_count from (select profile_id from public.hof_tournament_participants where tournament_id=t.id order by joined_at limit 32) p;
   if coalesce(v_count,0)<2 then update public.hof_tournaments set status='results',phase_ends_at=now()+interval '5 minutes',results_ends_at=now()+interval '5 minutes' where id=t.id;
   else
    v_rounds:=ceil(ln(v_count::numeric)/ln(2::numeric))::integer; v_bracket:=power(2,v_rounds)::integer; v_phase_end:=now()+(interval '90 minutes'/v_rounds); v_match:=0;
    for v_round in 1..v_bracket by 2 loop
     v_match:=v_match+1; v_a:=v_ids[v_round]; v_b:=v_ids[v_round+1];
     insert into public.hof_tournament_matches(tournament_id,round_no,match_no,profile_a,profile_b,starts_at,ends_at,status,winner_profile_id) values(t.id,1,v_match,v_a,v_b,now(),v_phase_end,case when v_b is null then 'completed' else 'active' end,case when v_b is null then v_a else null end);
    end loop;
    update public.hof_tournaments set status='active',started_at=now(),ends_at=now()+interval '90 minutes',phase_ends_at=v_phase_end,current_round=1,total_rounds=v_rounds where id=t.id;
   end if;
  elsif t.status='active' and t.phase_ends_at<=now() then
   select array_agg(coalesce(m.winner_profile_id,case when m.votes_a>m.votes_b then m.profile_a when m.votes_b>m.votes_a then m.profile_b when random()<0.5 then m.profile_a else m.profile_b end) order by m.match_no) into v_winners from public.hof_tournament_matches m where m.tournament_id=t.id and m.round_no=t.current_round;
   update public.hof_tournament_matches m set winner_profile_id=coalesce(m.winner_profile_id,case when m.votes_a>m.votes_b then m.profile_a when m.votes_b>m.votes_a then m.profile_b when random()<0.5 then m.profile_a else m.profile_b end),status='completed' where m.tournament_id=t.id and m.round_no=t.current_round;
   if t.current_round>=t.total_rounds then
    v_winner:=v_winners[1]; update public.hof_tournaments set status='results',winner_profile_id=v_winner,results_ends_at=now()+interval '5 minutes',phase_ends_at=now()+interval '5 minutes' where id=t.id;
   else
    v_phase_end:=least(t.ends_at,now()+(interval '90 minutes'/t.total_rounds)); v_match:=0;
    for v_round in 1..coalesce(array_length(v_winners,1),0) by 2 loop
     v_match:=v_match+1; v_a:=v_winners[v_round]; v_b:=v_winners[v_round+1];
     insert into public.hof_tournament_matches(tournament_id,round_no,match_no,profile_a,profile_b,starts_at,ends_at,status,winner_profile_id) values(t.id,t.current_round+1,v_match,v_a,v_b,now(),v_phase_end,case when v_b is null then 'completed' else 'active' end,case when v_b is null then v_a else null end);
    end loop;
    update public.hof_tournaments set current_round=current_round+1,phase_ends_at=v_phase_end where id=t.id;
   end if;
  elsif t.status='results' and t.results_ends_at<=now() then update public.hof_tournaments set status='finished' where id=t.id;
  end if;
 end loop;
 select count(*) into v_profile_count from public.profiles p where p.profile_complete=true and not exists(select 1 from public.user_bans b where b.user_id=p.id);
 v_desired:=case when v_profile_count>=1000 then 3 when v_profile_count>=500 then 2 else 1 end;
 select count(*) into v_active_count from public.hof_tournaments where status in ('registration','active','results');
 while v_active_count<v_desired loop
  insert into public.hof_tournaments(title,prize_badge,status,registration_ends_at,created_by)
  values(v_badges[1+floor(random()*array_length(v_badges,1))::integer],v_badges[1+floor(random()*array_length(v_badges,1))::integer],'registration',now()+interval '25 minutes',auth.uid());
  v_active_count:=v_active_count+1;
 end loop;
end $$;
revoke all on function public.hof_tournament_sync() from public,anon,authenticated;
grant execute on function public.hof_tournament_state() to anon,authenticated;