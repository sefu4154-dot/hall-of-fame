alter table public.profiles add column if not exists is_verified boolean not null default false;

drop function if exists public.get_profile_controls(uuid[]);
create function public.get_profile_controls(p_user_ids uuid[])
returns table(id uuid,rank_override text,discover_hidden_until timestamptz,is_staff boolean,is_founder boolean,is_supporter boolean,is_cofounder boolean,is_banned boolean,is_verified boolean)
language sql stable security definer set search_path=''
as $$
 select p.id,p.rank_override::text,p.discover_hidden_until,
   exists(select 1 from public.admin_staff s where s.user_id=p.id),
   exists(select 1 from public.admin_owners o where o.user_id=p.id),
   exists(select 1 from public.supporters s where s.user_id=p.id),
   exists(select 1 from auth.users u where u.id=p.id and lower(u.email)=lower('jurchescudavid67@gmail.com')),
   exists(select 1 from public.user_bans b where b.user_id=p.id),
   p.is_verified
 from public.profiles p
 where p.id=any(coalesce(p_user_ids,array[]::uuid[]))
 and case when auth.uid() is null then p.profile_complete is true
 else p.profile_complete is true or public.is_admin() or public.is_staff() end;
$$;
grant execute on function public.get_profile_controls(uuid[]) to anon,authenticated;

create or replace function public.hof_founder_set_verified(p_user_id uuid,p_verified boolean)
returns void language plpgsql security definer set search_path=public,auth as $$
begin
 if auth.uid() is null or not exists(select 1 from public.admin_owners where user_id=auth.uid()) then
   raise exception 'Doar fondatorul poate verifica profiluri.';
 end if;
 update public.profiles set is_verified=coalesce(p_verified,false) where id=p_user_id and profile_complete=true;
 if not found then raise exception 'Profilul nu a fost găsit.'; end if;
 insert into public.hof_staff_activity(actor_id,action,target_id,details)
 values(auth.uid(),case when p_verified then 'profile_verified' else 'profile_verification_removed' end,p_user_id,jsonb_build_object('is_verified',p_verified));
end $$;
revoke all on function public.hof_founder_set_verified(uuid,boolean) from public,anon;
grant execute on function public.hof_founder_set_verified(uuid,boolean) to authenticated;
