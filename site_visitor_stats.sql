-- Count unique browsers without storing email addresses or IP addresses.
create table if not exists public.site_visitors (
  visitor_id uuid primary key,
  first_seen_at timestamptz not null default now()
);

alter table public.site_visitors enable row level security;
revoke all on public.site_visitors from public, anon, authenticated;

create or replace function public.track_site_visitor(p_visitor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor_id is null then
    raise exception 'Visitor id is required.';
  end if;

  insert into public.site_visitors(visitor_id)
  values (p_visitor_id)
  on conflict (visitor_id) do nothing;
end;
$$;

revoke all on function public.track_site_visitor(uuid) from public;
grant execute on function public.track_site_visitor(uuid) to anon, authenticated;

create or replace function public.admin_get_unique_visitor_count()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  total bigint;
begin
  if auth.uid() is null or not (public.is_admin() or public.is_staff()) then
    raise exception 'Acces interzis.';
  end if;

  select count(*) into total from public.site_visitors;
  return total;
end;
$$;

revoke all on function public.admin_get_unique_visitor_count() from public, anon;
grant execute on function public.admin_get_unique_visitor_count() to authenticated;

notify pgrst, 'reload schema';
