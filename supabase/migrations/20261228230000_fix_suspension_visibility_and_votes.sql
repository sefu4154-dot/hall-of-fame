drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table(
  id uuid,
  rank_override text,
  discover_hidden_until timestamptz,
  is_staff boolean,
  is_founder boolean,
  is_supporter boolean,
  is_cofounder boolean,
  is_banned boolean
)
language sql stable security definer set search_path to ''
as $function$
  select p.id, p.rank_override::text, p.discover_hidden_until,
    exists (select 1 from public.admin_staff s where s.user_id=p.id),
    exists (select 1 from public.admin_owners o where o.user_id=p.id),
    exists (select 1 from public.supporters s where s.user_id=p.id),
    exists (select 1 from auth.users u where u.id=p.id and lower(u.email)=lower('jurchescudavid67@gmail.com')),
    exists (select 1 from public.user_bans b where b.user_id=p.id)
  from public.profiles p
  where p.id=any(coalesce(p_user_ids,array[]::uuid[]))
    and case when auth.uid() is null then p.profile_complete is true
      else p.profile_complete is true or public.is_admin() or public.is_staff() end;
$function$;

drop function if exists public.admin_list_bans();
create function public.admin_list_bans()
returns table(user_id uuid,email text)
language sql stable security definer set search_path to ''
as $function$
  select b.user_id, case when public.is_admin() then u.email else null::text end
  from public.user_bans b left join auth.users u on u.id=b.user_id
  where public.is_admin() or public.is_staff();
$function$;
revoke all on function public.admin_list_bans() from public,anon;
grant execute on function public.admin_list_bans() to authenticated;

create or replace function public.get_leaderboard_top10()
returns setof public.profiles language sql stable security definer set search_path to ''
as $function$
  select p.* from public.profiles p
  where p.profile_complete is true
    and (p.discover_hidden_until is null or p.discover_hidden_until<=now())
    and not exists(select 1 from public.user_bans b where b.user_id=p.id)
  order by coalesce(p.known_count,0) desc,p.created_at asc,p.id asc limit 10;
$function$;

create or replace function public.get_profile_positions(p_user_ids uuid[])
returns table(user_id uuid,leaderboard_position bigint)
language sql stable security definer set search_path to ''
as $function$
  with ordered_profiles as (
    select p.id,row_number() over(order by coalesce(p.known_count,0) desc,p.created_at asc,p.id asc) leaderboard_position
    from public.profiles p
    where p.profile_complete is true
      and (p.discover_hidden_until is null or p.discover_hidden_until<=now())
      and not exists(select 1 from public.user_bans b where b.user_id=p.id)
  )
  select ranked.id,ranked.leaderboard_position from ordered_profiles ranked
  where ranked.id=any(coalesce(p_user_ids,array[]::uuid[]));
$function$;

create or replace function public.get_battle_leaderboard()
returns table(
 profile_one uuid,profile_one_name text,profile_one_username text,profile_one_city text,profile_one_avatar text,profile_one_votes bigint,
 profile_two uuid,profile_two_name text,profile_two_username text,profile_two_city text,profile_two_avatar text,profile_two_votes bigint,total_votes bigint
)
language sql stable security definer set search_path to ''
as $function$
  select a.id,a.display_name,a.username,a.city,a.avatar_url,result.votes_a,
    b.id,b.display_name,b.username,b.city,b.avatar_url,result.votes_b,result.votes_a+result.votes_b
  from public.battle_settings settings
  join public.battle_cycle_results result on result.cycle_id=settings.cycle_id
  join public.profiles a on a.id=result.profile_a
  join public.profiles b on b.id=result.profile_b
  where settings.singleton is true and settings.phase='results'
    and not exists(select 1 from public.user_bans ub where ub.user_id in(a.id,b.id))
  order by result.votes_a+result.votes_b desc,greatest(result.votes_a,result.votes_b) desc,a.display_name asc,b.display_name asc;
$function$;

create or replace function public.cast_vote(target_profile uuid,vote_choice text,voter_token text)
returns void language plpgsql security definer set search_path to ''
as $function$
declare current_user_id uuid:=auth.uid();
begin
  if current_user_id is null then raise exception 'Trebuie să fii autentificat.'; end if;
  if vote_choice not in('known','unknown') then raise exception 'Vot invalid.'; end if;
  if target_profile=current_user_id then raise exception 'Nu poți vota propriul profil.'; end if;
  if exists(select 1 from public.user_bans where user_id=current_user_id) then raise exception 'Contul tău este suspendat.'; end if;
  if not exists(select 1 from public.profiles p where p.id=target_profile and p.profile_complete is true
    and not exists(select 1 from public.user_bans b where b.user_id=p.id)) then
    raise exception 'Acest sondaj nu este disponibil.';
  end if;
  insert into public.votes(target_profile,voter_id,vote_choice) values(target_profile,current_user_id,vote_choice);
  if vote_choice='known' then update public.profiles set known_count=known_count+1 where id=target_profile;
  else update public.profiles set unknown_count=unknown_count+1 where id=target_profile; end if;
end;
$function$;
