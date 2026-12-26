-- Adds a secure report action for surveys shown in Discover.
alter table public.reports
  add column if not exists reporter_id uuid references auth.users(id) on delete set null,
  add column if not exists target_profile uuid references public.profiles(id) on delete cascade;

create index if not exists reports_target_profile_idx
  on public.reports(target_profile);

create or replace function public.submit_profile_report(
  p_target_profile uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text := nullif(trim(p_reason), '');
begin
  if auth.uid() is null then
    raise exception 'Conectează-te pentru a raporta un sondaj.';
  end if;
  if p_target_profile = auth.uid() then
    raise exception 'Nu îți poți raporta propriul sondaj.';
  end if;
  if clean_reason is null or char_length(clean_reason) < 5 then
    raise exception 'Scrie un motiv de cel puțin 5 caractere.';
  end if;
  if char_length(clean_reason) > 1000 then
    raise exception 'Motivul raportării este prea lung.';
  end if;
  if not exists (
    select 1 from public.profiles as p
    where p.id = p_target_profile and p.profile_complete is true
  ) then
    raise exception 'Sondajul nu a fost găsit.';
  end if;
  if exists (
    select 1 from public.reports as r
    where r.reporter_id = auth.uid()
      and r.target_profile = p_target_profile
      and coalesce(r.status, '') not in ('resolved', 'dismissed')
  ) then
    raise exception 'Ai raportat deja acest sondaj.';
  end if;

  insert into public.reports(reporter_id, reported_profile, target_profile, reason)
  values (auth.uid(), p_target_profile, p_target_profile, clean_reason);
end;
$$;

revoke all on function public.submit_profile_report(uuid, text) from public, anon;
grant execute on function public.submit_profile_report(uuid, text) to authenticated;

notify pgrst, 'reload schema';
