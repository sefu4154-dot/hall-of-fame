-- Separate head-to-head votes. Battle votes never change known_count or
-- unknown_count and each user may vote only once per pair.
create table if not exists public.battle_votes (
  id bigint generated always as identity primary key,
  voter_id uuid not null references auth.users(id) on delete cascade,
  profile_a uuid not null references public.profiles(id) on delete cascade,
  profile_b uuid not null references public.profiles(id) on delete cascade,
  selected_profile uuid not null references public.profiles(id) on delete cascade,
  cycle_id bigint not null default 1,
  created_at timestamptz not null default now(),
  constraint battle_votes_distinct_profiles check (profile_a < profile_b),
  constraint battle_votes_selected_profile check (selected_profile = profile_a or selected_profile = profile_b)
);

alter table public.battle_votes add column if not exists cycle_id bigint not null default 1;
alter table public.battle_votes drop constraint if exists battle_votes_one_vote_per_pair;
create unique index if not exists battle_votes_one_vote_per_pair_and_cycle_idx
  on public.battle_votes(voter_id, profile_a, profile_b, cycle_id);

alter table public.battle_votes enable row level security;
revoke all on public.battle_votes from public, anon, authenticated;
create index if not exists battle_votes_pair_counts_idx
  on public.battle_votes(profile_a, profile_b, selected_profile);

create table if not exists public.battle_settings (
  singleton boolean primary key default true check (singleton is true),
  closed_until timestamptz,
  closed_message text,
  cycle_id bigint not null default 1,
  cycle_started_at timestamptz not null default now(),
  cycle_ends_at timestamptz not null default (now() + interval '7 days'),
  phase text not null default 'voting' check (phase in ('voting', 'results')),
  results_until timestamptz,
  matching_version integer not null default 0
);
alter table public.battle_settings add column if not exists cycle_id bigint not null default 1;
alter table public.battle_settings add column if not exists cycle_started_at timestamptz not null default now();
alter table public.battle_settings add column if not exists cycle_ends_at timestamptz not null default (now() + interval '7 days');
alter table public.battle_settings add column if not exists phase text not null default 'voting';
alter table public.battle_settings add column if not exists results_until timestamptz;
alter table public.battle_settings add column if not exists matching_version integer not null default 0;
alter table public.battle_settings enable row level security;
revoke all on public.battle_settings from public, anon, authenticated;
insert into public.battle_settings(singleton) values (true) on conflict (singleton) do nothing;

create table if not exists public.battle_matchups (
  cycle_id bigint not null,
  profile_a uuid not null references public.profiles(id) on delete cascade,
  profile_b uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (cycle_id, profile_a, profile_b),
  constraint battle_matchups_distinct_profiles check (profile_a < profile_b)
);
alter table public.battle_matchups enable row level security;
revoke all on public.battle_matchups from public, anon, authenticated;
create index if not exists battle_matchups_cycle_idx on public.battle_matchups(cycle_id);

-- Start one clean fixed-matchup cycle when this version is first installed.
update public.battle_settings
set cycle_id = cycle_id + 1,
    cycle_started_at = now(),
    cycle_ends_at = now() + interval '7 days',
    phase = 'voting',
    results_until = null,
    matching_version = 1
where singleton is true and matching_version = 0;

create table if not exists public.battle_cycle_results (
  cycle_id bigint not null,
  profile_a uuid not null references public.profiles(id) on delete cascade,
  profile_b uuid not null references public.profiles(id) on delete cascade,
  votes_a bigint not null default 0,
  votes_b bigint not null default 0,
  primary key (cycle_id, profile_a, profile_b),
  constraint battle_cycle_results_distinct_profiles check (profile_a < profile_b)
);
alter table public.battle_cycle_results enable row level security;
revoke all on public.battle_cycle_results from public, anon, authenticated;
create index if not exists battle_cycle_results_leaderboard_idx
  on public.battle_cycle_results(cycle_id, (votes_a + votes_b) desc);

create or replace function public.ensure_battle_matchups()
returns void
language plpgsql
security definer
set search_path = ''
as $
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
$;
revoke all on function public.ensure_battle_matchups() from public, anon, authenticated;

drop function if exists public.get_battle_status();
create function public.get_battle_status()
returns table (
  is_closed boolean,
  closed_until timestamptz,
  closed_message text,
  active_confrontations bigint,
  phase text,
  phase_ends_at timestamptz,
  cycle_id bigint
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_settings public.battle_settings%rowtype;
begin
  insert into public.battle_settings(singleton) values (true) on conflict (singleton) do nothing;
  select * into current_settings
  from public.battle_settings as settings
  where settings.singleton is true
  for update;

  loop
    if current_settings.phase = 'voting' and current_settings.cycle_ends_at <= now() then
      if now() < current_settings.cycle_ends_at + interval '2 hours' then
        insert into public.battle_cycle_results(cycle_id, profile_a, profile_b, votes_a, votes_b)
        select current_settings.cycle_id, bv.profile_a, bv.profile_b,
               count(*) filter (where bv.selected_profile = bv.profile_a)::bigint,
               count(*) filter (where bv.selected_profile = bv.profile_b)::bigint
        from public.battle_votes as bv
        where bv.cycle_id = current_settings.cycle_id
        group by bv.profile_a, bv.profile_b
        on conflict (cycle_id, profile_a, profile_b) do update
          set votes_a = excluded.votes_a, votes_b = excluded.votes_b;

        update public.battle_settings as settings
        set phase = 'results', results_until = current_settings.cycle_ends_at + interval '2 hours'
        where settings.singleton is true
        returning * into current_settings;
        exit;
      else
        update public.battle_settings as settings
        set cycle_id = settings.cycle_id + 1,
            cycle_started_at = settings.cycle_ends_at + interval '2 hours',
            cycle_ends_at = settings.cycle_ends_at + interval '2 hours' + interval '7 days',
            phase = 'voting', results_until = null
        where settings.singleton is true
        returning * into current_settings;
      end if;
    elsif current_settings.phase = 'results' and current_settings.results_until <= now() then
      update public.battle_settings as settings
      set cycle_id = settings.cycle_id + 1,
          cycle_started_at = settings.results_until,
          cycle_ends_at = settings.results_until + interval '7 days',
          phase = 'voting', results_until = null
      where settings.singleton is true
      returning * into current_settings;
    else
      exit;
    end if;
  end loop;

  if current_settings.phase = 'voting' then
    perform public.ensure_battle_matchups();
    select * into current_settings from public.battle_settings as settings where settings.singleton is true;
  end if;

  return query
  select
    coalesce(current_settings.closed_until > now(), false),
    current_settings.closed_until,
    coalesce(current_settings.closed_message, ''),
    (select count(*)::bigint from (
      select matchup.profile_a, matchup.profile_b
      from public.battle_matchups as matchup
      where matchup.cycle_id = current_settings.cycle_id
    ) as active_pairs),
    current_settings.phase,
    case when current_settings.phase = 'results' then current_settings.results_until else current_settings.cycle_ends_at end,
    current_settings.cycle_id;
end;
$$;

create or replace function public.get_battle_leaderboard()
returns table (
  profile_one uuid, profile_one_name text, profile_one_username text, profile_one_city text, profile_one_avatar text, profile_one_votes bigint,
  profile_two uuid, profile_two_name text, profile_two_username text, profile_two_city text, profile_two_avatar text, profile_two_votes bigint,
  total_votes bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.display_name, a.username, a.city, a.avatar_url, result.votes_a,
         b.id, b.display_name, b.username, b.city, b.avatar_url, result.votes_b,
         result.votes_a + result.votes_b
  from public.battle_settings as settings
  join public.battle_cycle_results as result on result.cycle_id = settings.cycle_id
  join public.profiles as a on a.id = result.profile_a
  join public.profiles as b on b.id = result.profile_b
  where settings.singleton is true and settings.phase = 'results'
  order by result.votes_a + result.votes_b desc, greatest(result.votes_a, result.votes_b) desc,
           a.display_name asc, b.display_name asc;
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
  delete from public.battle_cycle_results;
end;
$$;

create or replace function public.get_next_battle()
returns table (profile_one uuid, profile_two uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  current_cycle_id bigint;
begin
  if auth.uid() is null then return; end if;
  perform public.get_battle_status();
  perform public.ensure_battle_matchups();
  select settings.cycle_id into current_cycle_id
  from public.battle_settings as settings
  where settings.singleton is true
    and settings.phase = 'voting'
    and settings.cycle_ends_at > now()
    and (settings.closed_until is null or settings.closed_until <= now());

  if current_cycle_id is null then return; end if;
  return query
  select matchup.profile_a, matchup.profile_b
  from public.battle_matchups as matchup
  join public.profiles as first_profile on first_profile.id = matchup.profile_a
  join public.profiles as second_profile on second_profile.id = matchup.profile_b
  where matchup.cycle_id = current_cycle_id
    and auth.uid() <> matchup.profile_a and auth.uid() <> matchup.profile_b
    and first_profile.profile_complete is true and second_profile.profile_complete is true
    and (first_profile.discover_hidden_until is null or first_profile.discover_hidden_until <= now())
    and (second_profile.discover_hidden_until is null or second_profile.discover_hidden_until <= now())
    and not exists (select 1 from public.user_bans as ub where ub.user_id in (matchup.profile_a, matchup.profile_b))
    and not exists (
      select 1 from public.battle_votes as bv
      where bv.voter_id = auth.uid()
        and bv.cycle_id = current_cycle_id
        and bv.profile_a = matchup.profile_a
        and bv.profile_b = matchup.profile_b
    )
  order by random()
  limit 1;
end;
$$;

create or replace function public.get_battle_pair(p_profile_one uuid, p_profile_two uuid)
returns table (profile_one uuid, profile_two uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select first_profile.id, second_profile.id
  from public.battle_settings as settings
  join public.battle_matchups as matchup
    on matchup.cycle_id = settings.cycle_id
   and matchup.profile_a = least(p_profile_one, p_profile_two)
   and matchup.profile_b = greatest(p_profile_one, p_profile_two)
  join public.profiles as first_profile on first_profile.id = p_profile_one
  join public.profiles as second_profile on second_profile.id = p_profile_two
  where auth.uid() is not null
    and p_profile_one is not null and p_profile_two is not null and p_profile_one <> p_profile_two
    and settings.singleton is true and settings.phase = 'voting' and settings.cycle_ends_at > now()
    and (settings.closed_until is null or settings.closed_until <= now())
    and first_profile.profile_complete is true and second_profile.profile_complete is true
    and (first_profile.discover_hidden_until is null or first_profile.discover_hidden_until <= now())
    and (second_profile.discover_hidden_until is null or second_profile.discover_hidden_until <= now())
    and not exists (select 1 from public.user_bans as ub where ub.user_id in (first_profile.id, second_profile.id));
$$;

create or replace function public.get_battle_for_profile(p_profile_id uuid)
returns table (profile_one uuid, profile_two uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then return; end if;
  perform public.get_battle_status();
  perform public.ensure_battle_matchups();
  return query
  select matchup.profile_a, matchup.profile_b
  from public.battle_matchups as matchup
  join public.battle_settings as settings on settings.cycle_id = matchup.cycle_id
  where settings.singleton is true
    and settings.phase = 'voting'
    and settings.cycle_ends_at > now()
    and (settings.closed_until is null or settings.closed_until <= now())
    and p_profile_id in (matchup.profile_a, matchup.profile_b)
    and exists (select 1 from public.profiles as voter where voter.id = auth.uid() and voter.profile_complete is true)
    and not exists (
      select 1 from public.battle_votes as bv
      where bv.voter_id = auth.uid() and bv.cycle_id = settings.cycle_id
        and bv.profile_a = matchup.profile_a and bv.profile_b = matchup.profile_b
    )
    and not exists (select 1 from public.user_bans as ub where ub.user_id in (matchup.profile_a, matchup.profile_b))
    and not exists (
      select 1 from public.profiles as p
      where p.id in (matchup.profile_a, matchup.profile_b)
        and (p.profile_complete is not true or (p.discover_hidden_until is not null and p.discover_hidden_until > now()))
    )
  limit 1;
end;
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
declare
  current_cycle_id bigint;
  current_phase text;
  current_cycle_ends_at timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Conectează-te pentru a vota în Battles.';
  end if;
  if exists (select 1 from public.user_bans as ub where ub.user_id = auth.uid()) then
    raise exception 'Contul este suspendat.';
  end if;
  perform public.get_battle_status();
  select settings.cycle_id, settings.phase, settings.cycle_ends_at
  into current_cycle_id, current_phase, current_cycle_ends_at
  from public.battle_settings as settings
  where settings.singleton is true
  for share;
  if current_phase <> 'voting' or current_cycle_ends_at <= now() then
    raise exception 'Săptămâna de votare s-a încheiat.';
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
  if not exists (
    select 1 from public.battle_matchups as matchup
    where matchup.cycle_id = current_cycle_id
      and matchup.profile_a = least(p_profile_one, p_profile_two)
      and matchup.profile_b = greatest(p_profile_one, p_profile_two)
  ) then
    raise exception 'Această pereche nu face parte din confruntările săptămânii.';
  end if;

  insert into public.battle_votes(voter_id, profile_a, profile_b, selected_profile, cycle_id)
  values (
    auth.uid(),
    least(p_profile_one, p_profile_two),
    greatest(p_profile_one, p_profile_two),
    p_selected_profile,
    current_cycle_id
  );

  return query
    select
      count(*) filter (where bv.selected_profile = p_profile_one),
      count(*) filter (where bv.selected_profile = p_profile_two)
    from public.battle_votes as bv
    where bv.cycle_id = current_cycle_id
      and bv.profile_a = least(p_profile_one, p_profile_two)
      and bv.profile_b = greatest(p_profile_one, p_profile_two);
end;
$$;

revoke all on function public.get_next_battle() from public, anon;
grant execute on function public.get_next_battle() to authenticated;
revoke all on function public.get_battle_pair(uuid, uuid) from public, anon;
grant execute on function public.get_battle_pair(uuid, uuid) to authenticated;
revoke all on function public.get_battle_for_profile(uuid) from public, anon;
grant execute on function public.get_battle_for_profile(uuid) to authenticated;
revoke all on function public.cast_battle_vote(uuid, uuid, uuid) from public, anon;
grant execute on function public.cast_battle_vote(uuid, uuid, uuid) to authenticated;
revoke all on function public.get_battle_status() from public;
grant execute on function public.get_battle_status() to anon, authenticated;
revoke all on function public.get_battle_leaderboard() from public;
grant execute on function public.get_battle_leaderboard() to anon, authenticated;
revoke all on function public.admin_close_battles(timestamptz, text) from public, anon;
grant execute on function public.admin_close_battles(timestamptz, text) to authenticated;
revoke all on function public.admin_open_battles() from public, anon;
grant execute on function public.admin_open_battles() to authenticated;
revoke all on function public.admin_reset_battle_votes() from public, anon;
grant execute on function public.admin_reset_battle_votes() to authenticated;

notify pgrst, 'reload schema';
