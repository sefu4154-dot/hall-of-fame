alter table public.profiles
 add column if not exists bio text not null default '',
 add column if not exists profile_theme text not null default 'midnight',
 add column if not exists profile_accent text not null default 'violet';
alter table public.profiles add constraint profiles_profile_theme_check check(profile_theme in ('midnight','ocean','forest','sunset'));
alter table public.profiles add constraint profiles_profile_accent_check check(profile_accent in ('violet','blue','green','gold','pink'));
alter table public.profiles add constraint profiles_bio_length_check check(char_length(bio)<=180);
create table if not exists public.hof_suggestions(id uuid primary key default gen_random_uuid(),submitted_by uuid not null references auth.users(id) on delete cascade,display_name text not null check(char_length(display_name) between 2 and 80),instagram_username text not null check(char_length(instagram_username) between 3 and 30),city text not null check(char_length(city) between 2 and 80),reason text not null default '' check(char_length(reason)<=500),status text not null default 'pending' check(status in ('pending','approved','rejected')),created_at timestamptz not null default now(),reviewed_by uuid references auth.users(id),reviewed_at timestamptz);
alter table public.hof_suggestions enable row level security;
create policy "Users submit own suggestions" on public.hof_suggestions for insert to authenticated with check(submitted_by=auth.uid());
create policy "Users read own suggestions" on public.hof_suggestions for select to authenticated using(submitted_by=auth.uid() or public.is_admin());
create table if not exists public.hof_notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,title text not null,body text not null default '',kind text not null default 'info',is_read boolean not null default false,created_at timestamptz not null default now());
alter table public.hof_notifications enable row level security;
create policy "Users read own notifications" on public.hof_notifications for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy "Users update own notifications" on public.hof_notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create table if not exists public.hof_staff_activity(id bigint generated always as identity primary key,actor_id uuid references auth.users(id) on delete set null,action text not null,target_id uuid,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now());
alter table public.hof_staff_activity enable row level security;
create policy "Staff read activity log" on public.hof_staff_activity for select to authenticated using(public.is_admin() or public.is_staff() or public.is_cofounder());
grant select,insert on public.hof_suggestions to authenticated;
grant select on public.hof_notifications,public.hof_staff_activity to authenticated;
grant update(is_read) on public.hof_notifications to authenticated;
create or replace function public.hof_weekly_monthly_leaderboard(p_period text default 'week',p_limit integer default 50)
returns table(user_id uuid,display_name text,username text,city text,avatar_url text,votes bigint)
language plpgsql stable security definer set search_path=public,auth as $$
declare v_since timestamptz;
begin
 if p_period not in ('week','month') then raise exception 'Invalid period'; end if;
 v_since:=case when p_period='week' then date_trunc('week',now()) else date_trunc('month',now()) end;
 return query select p.id,p.display_name,p.username,p.city,p.avatar_url,count(v.id)::bigint from public.votes v join public.profiles p on p.id=v.target_profile where v.created_at>=v_since and v.vote_choice='known' and p.profile_complete=true and not exists(select 1 from public.user_bans b where b.user_id=p.id) group by p.id,p.display_name,p.username,p.city,p.avatar_url order by count(v.id) desc,p.display_name asc limit greatest(1,least(p_limit,100));
end $$;
revoke all on function public.hof_weekly_monthly_leaderboard(text,integer) from public,anon;
grant execute on function public.hof_weekly_monthly_leaderboard(text,integer) to authenticated;
create or replace function public.hof_submit_suggestion(p_display_name text,p_instagram_username text,p_city text,p_reason text default '')
returns uuid language plpgsql security definer set search_path=public,auth as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'Trebuie să fii conectat.'; end if;
 insert into hof_suggestions(submitted_by,display_name,instagram_username,city,reason) values(auth.uid(),left(trim(p_display_name),80),left(trim(p_instagram_username),30),left(trim(p_city),80),left(coalesce(p_reason,''),500)) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.hof_submit_suggestion(text,text,text,text) from public,anon;
grant execute on function public.hof_submit_suggestion(text,text,text,text) to authenticated;
create or replace function public.hof_mark_notification_read(p_id uuid) returns void language plpgsql security definer set search_path=public,auth as $$ begin update hof_notifications set is_read=true where id=p_id and user_id=auth.uid(); end $$;
revoke all on function public.hof_mark_notification_read(uuid) from public,anon;
grant execute on function public.hof_mark_notification_read(uuid) to authenticated;
create or replace function public.hof_admin_review_suggestion(p_id uuid,p_status text) returns void language plpgsql security definer set search_path=public,auth as $$
declare v_target uuid;
begin
 if not(public.is_admin() or public.is_cofounder()) then raise exception 'Not authorized'; end if;
 if p_status not in ('approved','rejected') then raise exception 'Invalid status'; end if;
 update hof_suggestions set status=p_status,reviewed_by=auth.uid(),reviewed_at=now() where id=p_id returning submitted_by into v_target;
 insert into hof_staff_activity(actor_id,action,target_id,details) values(auth.uid(),'suggestion_'||p_status,v_target,jsonb_build_object('suggestion_id',p_id));
 if v_target is not null then insert into hof_notifications(user_id,title,body,kind) values(v_target,'Propunere actualizată',case when p_status='approved' then 'Propunerea ta a fost aprobată.' else 'Propunerea ta nu a fost aprobată.' end,'suggestion'); end if;
end $$;
revoke all on function public.hof_admin_review_suggestion(uuid,text) from public,anon;
grant execute on function public.hof_admin_review_suggestion(uuid,text) to authenticated;
create or replace function public.hof_admin_log_activity(p_action text,p_target_id uuid,p_details jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path=public,auth as $$ begin if not(public.is_admin() or public.is_cofounder()) then raise exception 'Not authorized'; end if; insert into hof_staff_activity(actor_id,action,target_id,details) values(auth.uid(),left(p_action,80),p_target_id,coalesce(p_details,'{}'::jsonb)); end $$;
revoke all on function public.hof_admin_log_activity(text,uuid,jsonb) from public,anon;
grant execute on function public.hof_admin_log_activity(text,uuid,jsonb) to authenticated;
create or replace function public.hof_notify_vote_received() returns trigger language plpgsql security definer set search_path=public,auth as $$
begin
 if new.voter_id is not null and new.voter_id<>new.target_profile then insert into public.hof_notifications(user_id,title,body,kind) values(new.target_profile,'Ai primit un vot nou',case when new.vote_choice='known' then 'Cineva te-a votat ca persoană cunoscută.' else 'Cineva a participat la sondajul tău.' end,'vote'); end if;
 return new;
end $$;
drop trigger if exists hof_vote_notification on public.votes;
create trigger hof_vote_notification after insert on public.votes for each row execute function public.hof_notify_vote_received();
