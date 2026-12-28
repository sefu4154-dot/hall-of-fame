alter table public.profiles
  add column if not exists selected_tournament_award_id uuid
  references public.hof_tournament_awards(id) on delete set null;

create or replace function public.hof_select_tournament_award(p_award_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Trebuie să fii conectat.';
  end if;

  if p_award_id is not null and not exists (
    select 1 from public.hof_tournament_awards a
    where a.id = p_award_id and a.profile_id = auth.uid()
  ) then
    raise exception 'Poți selecta doar o insignă câștigată de tine.';
  end if;

  update public.profiles
  set selected_tournament_award_id = p_award_id
  where id = auth.uid();

  if not found then
    raise exception 'Profilul nu a fost găsit.';
  end if;
end;
$function$;

revoke all on function public.hof_select_tournament_award(uuid) from public, anon;
grant execute on function public.hof_select_tournament_award(uuid) to authenticated;

create or replace function public.hof_record_tournament_award()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_award_id uuid;
begin
  if new.winner_profile_id is not null and (old.winner_profile_id is distinct from new.winner_profile_id) then
    insert into public.hof_tournament_awards(tournament_id,profile_id,badge_name)
    values(new.id,new.winner_profile_id,regexp_replace(new.prize_badge,' Tournament$',''))
    on conflict(tournament_id) do nothing
    returning id into v_award_id;
    if v_award_id is not null then
      update public.profiles set selected_tournament_award_id=v_award_id
      where id=new.winner_profile_id and selected_tournament_award_id is null;
    end if;
  end if;
  return new;
end
$function$;

update public.profiles p
set selected_tournament_award_id = (
  select a.id from public.hof_tournament_awards a
  where a.profile_id=p.id order by a.awarded_at desc limit 1
)
where p.selected_tournament_award_id is null
and exists(select 1 from public.hof_tournament_awards a where a.profile_id=p.id);
