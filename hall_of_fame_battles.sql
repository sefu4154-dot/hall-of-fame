-- Separate head-to-head votes. Battle votes never change known_count or
-- unknown_count and each user may vote only once per pair.
create table if not exists public.battle_votes (
  id bigint generated always as identity primary key,
  voter_id uuid not null references auth.users(id) on delete cascade,
  profile_a uuid not null references public.profiles(id) on delete cascade,
  profile_b uuid not null references public.profiles(id) on delete cascade,
  selected_profile uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint battle_votes_distinct_profiles check (profile_a < profile_b),
  constraint battle_votes_selected_profile check (selected_profile = profile_a or selected_profile = profile_b),
  constraint battle_votes_one_vote_per_pair unique (voter_id, profile_a, profile_b)
);

alter table public.battle_votes enable row level security;
revoke all on public.battle_votes from public, anon, authenticated;
create index if not exists battle_votes_pair_counts_idx
  on public.battle_votes(profile_a, profile_b, selected_profile);

create table if not exists public.battle_settings (
  singleton boolean primary key default true check (singleton is true),
  closed_until timestamptz,
  closed_message text
);
alter table public.battle_settings enable row level security;
revoke all on public.battle_settings from public, anon, authenticated;
insert into public.battle_settings(singleton) values (true) on conflict (singleton) do nothing;

create or replace function public.get_battle_status()
returns table (
  is_closed boolean,
  closed_until timestamptz,
  closed_message text,
  active_confrontations bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(settings.closed_until > now(), false),
    settings.closed_until,
    coalesce(settings.closed_message, ''),
    (select count(*)::bigint from (
      select bv.profile_a, bv.profile_b
      from public.battle_votes as bv
      group by bv.profile_a, bv.profile_b
    ) as active_pairs)
  from (select true as singleton) as required_row
  left join public.battle_settings as settings on settings.singleton = required_row.singleton;
$$;

create or replace function public.admin_close_battles(p_closed_until timestamptz, p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Doar fondatorul poate închide Battles.';
  end if;
  if p_closed_until is null or p_closed_until <= now() then
    raise exception 'Alege o perioadă de închidere validă.';
  end if;
  if nullif(trim(p_message), '') is null or length(trim(p_message)) > 500 then
    raise exception 'Mesajul trebuie să aibă între 1 și 500 de caractere.';
  end if;

  insert into public.battle_settings(singleton, closed_until, closed_message)
  values (true, p_closed_until, trim(p_message))
  on conflict (singleton) do update
    set closed_until = excluded.closed_until,
        closed_message = excluded.closed_message;
end;
$$;

create or replace function public.admin_open_battles()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Doar fondatorul poate redeschide Battles.';
  end if;
  update public.battle_settings
  set closed_until = null, closed_message = null
  where singleton is true;
end;
$$;

create or replace function public.admin_reset_battle_votes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Doar fondatorul poate reseta voturile Battles.';
  end if;
  delete from public.battle_votes;
end;
$$;

create or replace function public.get_next_battle()
returns table (profile_one uuid, profile_two uuid)
language sql
volatile
security definer
set search_path = ''
as $$
  with eligible_profiles as (
    select p.id, coalesce(p.known_count, 0) as known_count
    from public.profiles as p
    where auth.uid() is not null
      and p.profile_complete is true
      and p.id <> auth.uid()
      and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
      and not exists (select 1 from public.user_bans as ub where ub.user_id = p.id)
      and not exists (
        select 1 from public.battle_settings as settings
        where settings.singleton is true and settings.closed_until > now()
      )
  ), chosen_profile as (
    select a.id, a.known_count
    from eligible_profiles as a
    where exists (
      select 1
      from eligible_profiles as b
      where b.id <> a.id
        and not exists (
          select 1
          from public.battle_votes as bv
          where bv.voter_id = auth.uid()
            and bv.profile_a = least(a.id, b.id)
            and bv.profile_b = greatest(a.id, b.id)
        )
    )
    order by random()
    limit 1
  ), opponent_profile as (
    select b.id
    from eligible_profiles as b
    cross join chosen_profile as a
    where b.id <> a.id
      and not exists (
        select 1
        from public.battle_votes as bv
        where bv.voter_id = auth.uid()
          and bv.profile_a = least(a.id, b.id)
          and bv.profile_b = greatest(a.id, b.id)
      )
    order by abs(a.known_count - b.known_count), random()
    limit 1
  )
  select a.id, b.id
  from chosen_profile as a
  cross join opponent_profile as b;
$$;

create or replace function public.cast_battle_vote(
  p_profile_one uuid,
  p_profile_two uuid,
  p_selected_profile uuid
)
returns table (profile_one_votes bigint, profile_two_votes bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Conectează-te pentru a vota în Battles.';
  end if;
  if exists (select 1 from public.user_bans as ub where ub.user_id = auth.uid()) then
    raise exception 'Contul este suspendat.';
  end if;
  if exists (
    select 1 from public.battle_settings as settings
    where settings.singleton is true and settings.closed_until > now()
  ) then
    raise exception 'Battles sunt închise temporar.';
  end if;
  if p_profile_one is null or p_profile_two is null or p_profile_one = p_profile_two then
    raise exception 'Confruntarea nu este validă.';
  end if;
  if p_selected_profile is null or (p_selected_profile <> p_profile_one and p_selected_profile <> p_profile_two) then
    raise exception 'Alege una dintre persoanele din confruntare.';
  end if;
  if p_profile_one = auth.uid() or p_profile_two = auth.uid() then
    raise exception 'Nu poți vota o confruntare în care apare propriul profil.';
  end if;
  if not exists (
    select 1 from public.profiles as voter
    where voter.id = auth.uid() and voter.profile_complete is true
  ) then
    raise exception 'Completează profilul înainte să votezi în Battles.';
  end if;
  if not exists (
    select 1 from public.profiles as p
    where p.id = p_profile_one
      and p.profile_complete is true
      and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
      and not exists (select 1 from public.user_bans as ub where ub.user_id = p.id)
  ) or not exists (
    select 1 from public.profiles as p
    where p.id = p_profile_two
      and p.profile_complete is true
      and (p.discover_hidden_until is null or p.discover_hidden_until <= now())
      and not exists (select 1 from public.user_bans as ub where ub.user_id = p.id)
  ) then
    raise exception 'Unul dintre sondaje nu este disponibil.';
  end if;

  insert into public.battle_votes(voter_id, profile_a, profile_b, selected_profile)
  values (
    auth.uid(),
    least(p_profile_one, p_profile_two),
    greatest(p_profile_one, p_profile_two),
    p_selected_profile
  );

  return query
    select
      count(*) filter (where bv.selected_profile = p_profile_one),
      count(*) filter (where bv.selected_profile = p_profile_two)
    from public.battle_votes as bv
    where bv.profile_a = least(p_profile_one, p_profile_two)
      and bv.profile_b = greatest(p_profile_one, p_profile_two);
end;
$$;

revoke all on function public.get_next_battle() from public, anon;
grant execute on function public.get_next_battle() to authenticated;
revoke all on function public.cast_battle_vote(uuid, uuid, uuid) from public, anon;
grant execute on function public.cast_battle_vote(uuid, uuid, uuid) to authenticated;
revoke all on function public.get_battle_status() from public;
grant execute on function public.get_battle_status() to anon, authenticated;
revoke all on function public.admin_close_battles(timestamptz, text) from public, anon;
grant execute on function public.admin_close_battles(timestamptz, text) to authenticated;
revoke all on function public.admin_open_battles() from public, anon;
grant execute on function public.admin_open_battles() to authenticated;
revoke all on function public.admin_reset_battle_votes() from public, anon;
grant execute on function public.admin_reset_battle_votes() to authenticated;

notify pgrst, 'reload schema';
