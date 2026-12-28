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