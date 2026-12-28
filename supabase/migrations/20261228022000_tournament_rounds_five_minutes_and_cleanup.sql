-- Use five minutes for every tournament round, and hide abandoned empty tournaments.
create or replace function public.hof_tournament_sync()
returns void
language plpgsql
security definer
set search_path = 'public', 'auth'
as $function$
declare
 t record; v_ids uuid[]; v_count integer; v_rounds integer; v_bracket integer;
 v_round integer; v_match integer; v_a uuid; v_b uuid; v_winners uuid[];
 v_winner uuid; v_phase_end timestamptz; v_active_count integer;
 v_profile_count integer; v_desired integer; v_badge text;
 v_badges text[]:=array['⭐ Star Tournament','🌟 Rising Star Tournament','💎 Diamond Tournament','🔥 Fire Tournament','⚡ MVP Tournament','👑 Legend Tournament','🏆 Champion Tournament','🎖️ Elite Tournament','🛡️ Veteran Tournament','🥇 Gold Tournament'];
begin
 perform pg_advisory_xact_lock(hashtext('hof_tournament_sync'));
 for t in select * from public.hof_tournaments where status in ('registration','active','results') order by created_at for update loop
  if t.status='registration' and t.registration_ends_at<=now() then
   select array_agg(profile_id order by random()),count(*) into v_ids,v_count
   from (select profile_id from public.hof_tournament_participants where tournament_id=t.id order by joined_at limit 32) p;
   if coalesce(v_count,0)<2 then
    update public.hof_tournaments set status='results',phase_ends_at=now()+interval '5 minutes',results_ends_at=now()+interval '5 minutes' where id=t.id;
   else
    v_rounds:=ceil(ln(v_count::numeric)/ln(2::numeric))::integer;
    v_bracket:=power(2,v_rounds)::integer;
    v_phase_end:=now()+interval '5 minutes';
    v_match:=0;
    for v_round in 1..v_bracket by 2 loop
     v_match:=v_match+1; v_a:=v_ids[v_round]; v_b:=v_ids[v_round+1];
     insert into public.hof_tournament_matches(tournament_id,round_no,match_no,profile_a,profile_b,starts_at,ends_at,status,winner_profile_id)
     values(t.id,1,v_match,v_a,v_b,now(),v_phase_end,case when v_b is null then 'completed' else 'active' end,case when v_b is null then v_a else null end);
    end loop;
    update public.hof_tournaments set status='active',started_at=now(),
      ends_at=now()+(interval '5 minutes'*v_rounds),phase_ends_at=v_phase_end,
      current_round=1,total_rounds=v_rounds where id=t.id;
   end if;
  elsif t.status='active' and t.phase_ends_at<=now() then
   select array_agg(coalesce(m.winner_profile_id,
     case when m.votes_a>m.votes_b then m.profile_a
          when m.votes_b>m.votes_a then m.profile_b
          when random()<0.5 then m.profile_a else m.profile_b end)
     order by m.match_no) into v_winners
   from public.hof_tournament_matches m where m.tournament_id=t.id and m.round_no=t.current_round;
   update public.hof_tournament_matches m set
     winner_profile_id=coalesce(m.winner_profile_id,
       case when m.votes_a>m.votes_b then m.profile_a
            when m.votes_b>m.votes_a then m.profile_b
            when random()<0.5 then m.profile_a else m.profile_b end),
     status='completed'
   where m.tournament_id=t.id and m.round_no=t.current_round;
   if t.current_round>=t.total_rounds then
    v_winner:=v_winners[1];
    update public.hof_tournaments set status='results',winner_profile_id=v_winner,
      results_ends_at=now()+interval '5 minutes',phase_ends_at=now()+interval '5 minutes' where id=t.id;
   else
    v_phase_end:=now()+interval '5 minutes'; v_match:=0;
    for v_round in 1..coalesce(array_length(v_winners,1),0) by 2 loop
     v_match:=v_match+1; v_a:=v_winners[v_round]; v_b:=v_winners[v_round+1];
     insert into public.hof_tournament_matches(tournament_id,round_no,match_no,profile_a,profile_b,starts_at,ends_at,status,winner_profile_id)
     values(t.id,t.current_round+1,v_match,v_a,v_b,now(),v_phase_end,case when v_b is null then 'completed' else 'active' end,case when v_b is null then v_a else null end);
    end loop;
    update public.hof_tournaments set current_round=current_round+1,
      phase_ends_at=v_phase_end,
      ends_at=now()+(interval '5 minutes'*(t.total_rounds-t.current_round)) where id=t.id;
   end if;
  elsif t.status='results' and t.results_ends_at<=now() then
   update public.hof_tournaments set status='finished' where id=t.id;
  end if;
 end loop;
 select count(*) into v_profile_count from public.profiles p
 where p.profile_complete=true and not exists(select 1 from public.user_bans b where b.user_id=p.id);
 v_desired:=case when v_profile_count>=1000 then 3 when v_profile_count>=500 then 2 else 1 end;
 select count(*) into v_active_count from public.hof_tournaments where status in ('registration','active','results');
 while v_active_count<v_desired loop
  v_badge:=v_badges[1+floor(random()*array_length(v_badges,1))::integer];
  insert into public.hof_tournaments(title,prize_badge,status,registration_ends_at,created_by)
  values(v_badge,v_badge,'registration',now()+interval '25 minutes',auth.uid());
  v_active_count:=v_active_count+1;
 end loop;
end
$function$;

-- Existing live tournament: shorten the current and remaining rounds too.
update public.hof_tournaments
set phase_ends_at=now()+interval '5 minutes',
    ends_at=now()+(interval '5 minutes'*(greatest(total_rounds-current_round+1,1)))
where status='active';
update public.hof_tournament_matches m
set ends_at=now()+interval '5 minutes'
from public.hof_tournaments t
where m.tournament_id=t.id and t.status='active'
  and m.round_no=t.current_round and m.status='active';

-- Keep legitimate completed winners visible briefly, but suppress abandoned empty brackets.
create or replace function public.hof_tournament_state()
returns table(
 id uuid,title text,prize_badge text,status text,
 registration_ends_at timestamptz,started_at timestamptz,ends_at timestamptz,
 phase_ends_at timestamptz,results_ends_at timestamptz,current_round integer,
 total_rounds integer,winner_profile_id uuid,winner_name text,
 participant_count bigint,my_registered boolean,round_matches jsonb,vote_count bigint
)
language plpgsql
security definer
set search_path = 'public', 'auth'
as $function$
begin
 perform public.hof_tournament_sync();
 return query
 select t.id,t.title,t.prize_badge,t.status,t.registration_ends_at,t.started_at,t.ends_at,
   t.phase_ends_at,t.results_ends_at,t.current_round,t.total_rounds,t.winner_profile_id,w.display_name,
   (select count(*) from public.hof_tournament_participants p where p.tournament_id=t.id),
   exists(select 1 from public.hof_tournament_participants p where p.tournament_id=t.id and p.profile_id=auth.uid()),
   coalesce((select jsonb_agg(jsonb_build_object(
     'id',m.id,'round_no',m.round_no,'match_no',m.match_no,'profile_a',m.profile_a,'profile_b',m.profile_b,
     'name_a',pa.display_name,'name_b',pb.display_name,'avatar_a',pa.avatar_url,'avatar_b',pb.avatar_url,
     'votes_a',m.votes_a,'votes_b',m.votes_b,'winner_profile_id',m.winner_profile_id,'status',m.status,
     'starts_at',m.starts_at,'ends_at',m.ends_at,
     'my_vote',(select v.selected_profile_id from public.hof_tournament_votes v where v.match_id=m.id and v.voter_id=auth.uid() limit 1)
   ) order by m.round_no,m.match_no)
   from public.hof_tournament_matches m
   left join public.profiles pa on pa.id=m.profile_a
   left join public.profiles pb on pb.id=m.profile_b
   where m.tournament_id=t.id),'[]'::jsonb),
   (select count(*) from public.hof_tournament_votes v where v.tournament_id=t.id)
 from public.hof_tournaments t
 left join public.profiles w on w.id=t.winner_profile_id
 where (t.status in ('registration','active','results')
    or (t.status='finished' and t.results_ends_at>now()-interval '1 hour'))
   and not (t.status='finished' and t.winner_profile_id is null
     and (select count(*) from public.hof_tournament_participants p where p.tournament_id=t.id)<2)
 order by t.created_at desc;
end
$function$;

revoke all on function public.hof_tournament_state() from public;
grant execute on function public.hof_tournament_state() to anon,authenticated;
