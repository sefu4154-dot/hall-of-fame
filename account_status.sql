-- Let a signed-in user check whether an administrator has suspended the account.
create or replace function public.get_my_ban_status()
returns table(reason text, banned_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.reason, b.banned_at
  from public.user_bans as b
  where auth.uid() is not null
    and b.user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.get_my_ban_status() from public, anon;
grant execute on function public.get_my_ban_status() to authenticated;

notify pgrst, 'reload schema';
