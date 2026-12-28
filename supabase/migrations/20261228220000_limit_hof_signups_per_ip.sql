-- Limit new Hall Of Fame accounts to 2 per IP in a rolling 24-hour window.
-- IPs are HMACed with a server-only random secret; raw addresses are never stored.
create schema if not exists private;

create table if not exists private.hof_signup_ip_guard_secret (
  id boolean primary key default true check (id),
  secret bytea not null
);

insert into private.hof_signup_ip_guard_secret (id, secret)
values (true, extensions.gen_random_bytes(32))
on conflict (id) do nothing;

create table if not exists private.hof_signup_ip_attempts (
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists hof_signup_ip_attempts_hash_time_idx
  on private.hof_signup_ip_attempts (ip_hash, attempted_at desc);

revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
grant usage on schema private to supabase_auth_admin;

create or replace function public.hook_limit_hof_signup_per_ip(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_ip inet;
  v_ip_hash text;
  secret_value bytea;
  recent_count integer;
begin
  request_ip := nullif(event->'metadata'->>'ip_address', '')::inet;

  -- Supabase supplies the source IP in trusted hook metadata.
  if request_ip is null then
    return '{}'::jsonb;
  end if;

  select secret into secret_value
  from private.hof_signup_ip_guard_secret
  where id = true;

  if secret_value is null then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'message', 'Înregistrarea este temporar indisponibilă. Încearcă mai târziu.',
        'http_code', 503
      )
    );
  end if;

  v_ip_hash := encode(
    extensions.hmac(convert_to(host(request_ip), 'UTF8'), secret_value, 'sha256'),
    'hex'
  );

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_ip_hash, 0));

  delete from private.hof_signup_ip_attempts
  where attempted_at < now() - interval '7 days';

  select count(*) into recent_count
  from private.hof_signup_ip_attempts
  where ip_hash = v_ip_hash
    and attempted_at >= now() - interval '24 hours';

  if recent_count >= 2 then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'message', 'De pe această rețea au fost create deja 2 conturi în ultimele 24 de ore. Încearcă din nou mai târziu.',
        'http_code', 429
      )
    );
  end if;

  insert into private.hof_signup_ip_attempts (ip_hash) values (v_ip_hash);

  return '{}'::jsonb;
end;
$$;

revoke all on function public.hook_limit_hof_signup_per_ip(jsonb) from public, anon, authenticated;
grant execute on function public.hook_limit_hof_signup_per_ip(jsonb) to supabase_auth_admin;
