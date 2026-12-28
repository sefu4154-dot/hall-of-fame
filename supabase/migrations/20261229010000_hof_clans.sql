-- Clan system for HALL OF FAME (preview)
create table if not exists public.clan_creation_cooldowns(user_id uuid primary key references auth.users(id) on delete cascade,last_created_at timestamptz not null default now());
create table if not exists public.clans (
 id uuid primary key default gen_random_uuid(),
 name text not null,
 name_key text generated always as (lower(regexp_replace(trim(name),'\\s+',' ','g'))) stored,
 tag text not null unique check (tag ~ '^[A-Z0-9]{3}$'),
 description text not null default '',
 logo_url text,
 leader_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 name_changed_at timestamptz
);
create unique index if not exists clans_name_key_unique on public.clans(name_key);
create table if not exists public.clan_members (
 clan_id uuid not null references public.clans(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check (role in ('leader','member')),
 joined_at timestamptz not null default now(),
 primary key (clan_id,user_id),
 unique(user_id)
);
alter table public.clans enable row level security;
alter table public.clan_members enable row level security;
drop policy if exists "Clans are readable" on public.clans;
create policy "Clans are readable" on public.clans for select to anon,authenticated using (true);
drop policy if exists "Clan members are readable" on public.clan_members;
create policy "Clan members are readable" on public.clan_members for select to anon,authenticated using (true);
revoke insert,update,delete on public.clans from anon,authenticated;
revoke insert,update,delete on public.clan_members from anon,authenticated;

create or replace function public.hof_clan_create(p_name text,p_tag text,p_description text default '',p_logo_url text default null)
returns public.clans language plpgsql security definer set search_path=public,auth as $$
declare v_clan public.clans; v_last timestamptz;
begin
 if auth.uid() is null then raise exception 'Trebuie să fii conectat.'; end if;
 if length(trim(coalesce(p_name,''))) not between 3 and 24 then raise exception 'Numele clanului trebuie să aibă 3-24 caractere.'; end if;
 if upper(trim(coalesce(p_tag,''))) !~ '^[A-Z0-9]{3}$' then raise exception 'Tagul trebuie să aibă exact 3 litere sau cifre.'; end if;
 if exists(select 1 from public.clan_members where user_id=auth.uid()) then raise exception 'Ești deja într-un clan.'; end if;
 select last_created_at into v_last from public.clan_creation_cooldowns where user_id=auth.uid() for update;
 if v_last is not null and v_last > now()-interval '7 days' then raise exception 'Poți crea alt clan după 7 zile de la ultima creare.'; end if;
 insert into public.clans(name,tag,description,logo_url,leader_id) values(trim(p_name),upper(trim(p_tag)),left(trim(coalesce(p_description,'')),500),nullif(trim(coalesce(p_logo_url,'')),''),auth.uid()) returning * into v_clan;
 insert into public.clan_members(clan_id,user_id,role) values(v_clan.id,auth.uid(),'leader');
 insert into public.clan_creation_cooldowns(user_id,last_created_at) values(auth.uid(),now()) on conflict(user_id) do update set last_created_at=excluded.last_created_at;
 return v_clan;
end $$;

create or replace function public.hof_clan_join(p_clan_id uuid)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
 if auth.uid() is null then raise exception 'Trebuie să fii conectat.'; end if;
 if exists(select 1 from public.clan_members where user_id=auth.uid()) then raise exception 'Ești deja într-un clan.'; end if;
 insert into public.clan_members(clan_id,user_id) values(p_clan_id,auth.uid());
end $$;

create or replace function public.hof_clan_leave()
returns void language plpgsql security definer set search_path=public,auth as $$
declare v_id uuid; v_leader uuid;
begin
 select c.id,c.leader_id into v_id,v_leader from public.clan_members m join public.clans c on c.id=m.clan_id where m.user_id=auth.uid();
 if v_id is null then raise exception 'Nu ești într-un clan.'; end if;
 if v_leader=auth.uid() then raise exception 'Liderul trebuie să transfere conducerea sau să șteargă clanul.'; end if;
 delete from public.clan_members where clan_id=v_id and user_id=auth.uid();
end $$;

create or replace function public.hof_clan_rename(p_name text)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
 if auth.uid() is null then raise exception 'Trebuie să fii conectat.'; end if;
 if length(trim(coalesce(p_name,''))) not between 3 and 24 then raise exception 'Numele trebuie să aibă 3-24 caractere.'; end if;
 update public.clans set name=trim(p_name),name_changed_at=now()
 where leader_id=auth.uid() and (name_changed_at is null or name_changed_at <= now()-interval '3 days');
 if not found then
  if exists(select 1 from public.clans where leader_id=auth.uid()) then raise exception 'Poți schimba numele o dată la 3 zile.'; end if;
  raise exception 'Doar liderul clanului poate schimba numele.';
 end if;
end $$;

create or replace function public.hof_clan_admin_list()
returns table(id uuid,name text,tag text,description text,logo_url text,leader_id uuid,created_at timestamptz,member_count bigint)
language plpgsql security definer set search_path=public,auth as $$
begin
 if not (exists(select 1 from public.admin_owners where user_id=auth.uid()) or public.is_cofounder()) then raise exception 'Acces interzis.'; end if;
 return query select c.id,c.name,c.tag,c.description,c.logo_url,c.leader_id,c.created_at,count(m.user_id)
 from public.clans c left join public.clan_members m on m.clan_id=c.id group by c.id order by c.created_at desc;
end $$;

create or replace function public.hof_clan_admin_delete(p_clan_id uuid)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
 if not (exists(select 1 from public.admin_owners where user_id=auth.uid()) or public.is_cofounder()) then raise exception 'Acces interzis.'; end if;
 delete from public.clans where id=p_clan_id;
 if not found then raise exception 'Clanul nu a fost găsit.'; end if;
end $$;

create or replace function public.hof_clan_member_notice()
returns trigger language plpgsql security definer set search_path=public,auth as $
declare v_clan uuid; v_count integer; v_name text; v_title text; v_body text; v_user uuid;
begin
 v_clan:=coalesce(new.clan_id,old.clan_id);
 select c.name,count(m.user_id)::integer into v_name,v_count from public.clans c left join public.clan_members m on m.clan_id=c.id where c.id=v_clan group by c.name;
 if v_name is null then if tg_op='DELETE' then return old; else return new; end if; end if;
 if tg_op='INSERT' and v_count>=5 then
  v_title:='Panoul clanului a fost activat';
  v_body:='Clanul "'||v_name||'" a ajuns la minimum 5 membri. Panoul de administrare este acum activ.';
 elsif v_count<5 then
  v_title:='Clanul tău are nevoie de membri';
  v_body:='Clanul "'||v_name||'" mai are nevoie de '||(5-v_count)||' membri pentru activarea panoului de administrare.';
 else return coalesce(new,old);
 end if;
 for v_user in select user_id from public.clan_members where clan_id=v_clan loop
  insert into public.hof_notifications(user_id,title,body,kind) values(v_user,v_title,v_body,'clan');
 end loop;
 if tg_op='DELETE' then return old; else return new; end if;
end $;
drop trigger if exists hof_clan_member_notification on public.clan_members;
create trigger hof_clan_member_notification after insert or delete on public.clan_members for each row execute function public.hof_clan_member_notice();

revoke all on function public.hof_clan_create(text,text,text,text) from public,anon;
revoke all on function public.hof_clan_join(uuid) from public,anon;
revoke all on function public.hof_clan_leave() from public,anon;
revoke all on function public.hof_clan_rename(text) from public,anon;
revoke all on function public.hof_clan_admin_list() from public,anon;
revoke all on function public.hof_clan_admin_delete(uuid) from public,anon;

grant select on public.clans,public.clan_members to anon,authenticated;
grant execute on function public.hof_clan_create(text,text,text,text),public.hof_clan_join(uuid),public.hof_clan_leave(),public.hof_clan_rename(text),public.hof_clan_admin_list(),public.hof_clan_admin_delete(uuid) to authenticated;


-- Refresh PostgREST's function and table metadata after migration.
notify pgrst, 'reload schema';
