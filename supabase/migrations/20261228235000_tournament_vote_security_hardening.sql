-- Tighten tournament voting and remove direct execution from the award trigger.
create or replace function public.hof_tournament_vote(p_match_id uuid, p_selected_profile uuid)
returns void
language plpgsql
security definer
set search_path = 'public', 'auth'
as $function$
declare
  m public.hof_tournament_matches%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Conectează-te pentru a vota.';
  end if;

  if exists (select 1 from public.user_bans where user_id = auth.uid()) then
    raise exception 'Contul este suspendat și nu poate vota.';
  end if;

  select * into m
  from public.hof_tournament_matches
  where id = p_match_id
  for update;

  if not found or m.status <> 'active' or now() < m.starts_at or now() >= m.ends_at then
    raise exception 'Această rundă nu este activă.';
  end if;

  if p_selected_profile not in (m.profile_a, m.profile_b) then
    raise exception 'Opțiune invalidă.';
  end if;

  insert into public.hof_tournament_votes(tournament_id, match_id, voter_id, selected_profile_id)
  values (m.tournament_id, m.id, auth.uid(), p_selected_profile);

  if p_selected_profile = m.profile_a then
    update public.hof_tournament_matches set votes_a = votes_a + 1 where id = m.id;
  else
    update public.hof_tournament_matches set votes_b = votes_b + 1 where id = m.id;
  end if;
end;
$function$;

-- Trigger execution does not require client roles to have EXECUTE on its trigger function.
revoke all on function public.hof_record_tournament_award() from public, anon, authenticated;
