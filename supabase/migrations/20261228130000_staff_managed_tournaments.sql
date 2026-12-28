-- Staff-only tournament creation. The existing tournament lifecycle and round progression remain unchanged.
create or replace function public.hof_tournament_sync()
returns void
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
 t record; v_ids uuid[]; v_count integer; v_rounds integer; v_bracket integer;
 v_round integer; v_match integer; v_a uuid; v_b uuid; v_winners uuid[];
 v_winner uuid; v_phase_end timestamptz;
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
end
$function$;

create or replace function public.hof_tournament_create(
 p_tournament_type text,
 p_registration_minutes integer default 25
)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
 v_tournament_id uuid;
 v_badges constant text[] := array[
  '⭐ Star Tournament',
  '🌟 Rising Star Tournament',
  '💎 Diamond Tournament',
  '🔥 Fire Tournament',
  '⚡ MVP Tournament',
  '👑 Legend Tournament',
  '🏆 Champion Tournament',
  '🎖️ Elite Tournament',
  '🛡️ Veteran Tournament',
  '🥇 Gold Tournament'
 ];
begin
 if auth.uid() is null or not (public.is_admin() or public.is_staff()) then
  raise exception 'Doar staff-ul poate crea turnee.';
 end if;

 if not (p_tournament_type = any(v_badges)) then
  raise exception 'Tipul de turneu selectat nu este valid.';
 end if;

 if p_registration_minutes is null or p_registration_minutes < 10 or p_registration_minutes > 120 then
  raise exception 'Perioada de înscriere trebuie să fie între 10 și 120 de minute.';
 end if;

 insert into public.hof_tournaments(title,prize_badge,status,registration_ends_at,created_by)
 values(p_tournament_type,p_tournament_type,'registration',
        now()+make_interval(mins=>p_registration_minutes),auth.uid())
 returning id into v_tournament_id;

 insert into public.hof_staff_activity(actor_id,action,target_id,details)
 values(auth.uid(),'tournament_created',v_tournament_id,
        jsonb_build_object('type',p_tournament_type,'registration_minutes',p_registration_minutes));

 return v_tournament_id;
end
$function$;

revoke all on function public.hof_tournament_create(text, integer) from public, anon, authenticated;
grant execute on function public.hof_tournament_create(text, integer) to authenticated;
