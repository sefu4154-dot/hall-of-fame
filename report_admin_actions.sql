-- Allow the report panel's "resolved" action and permanent report deletion.
alter table public.reports
  drop constraint if exists reports_status_check;

alter table public.reports
  add constraint reports_status_check
  check (status in ('pending', 'reviewed', 'resolved', 'dismissed'));

create or replace function public.admin_delete_report(p_report_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.is_staff()) then
    raise exception 'Acces interzis.';
  end if;

  delete from public.reports where id = p_report_id;
  if not found then
    raise exception 'Raportul nu a fost găsit.';
  end if;
end;
$$;

revoke all on function public.admin_delete_report(uuid) from public, anon;
grant execute on function public.admin_delete_report(uuid) to authenticated;

notify pgrst, 'reload schema';
