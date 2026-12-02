create table if not exists public.esc_literary_event_imports (
  id uuid primary key default gen_random_uuid(),
  source_url text not null,
  source_name text not null,
  source_event_key text not null,
  title text not null check (char_length(trim(title)) between 2 and 180),
  details text not null default '' check (char_length(details) <= 1200),
  city text not null default '',
  location text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz,
  event_url text not null,
  category text not null default 'literary' check (category in ('slam','literary','reading','workshop','meeting','other')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source_url, source_event_key),
  check (source_url ~ '^https://'),
  check (event_url ~ '^https://')
);

alter table public.esc_literary_event_imports enable row level security;
drop policy if exists literary_event_imports_public_read on public.esc_literary_event_imports;
create policy literary_event_imports_public_read on public.esc_literary_event_imports
  for select to anon, authenticated using (starts_at >= now() - interval '30 days');
revoke all on public.esc_literary_event_imports from public, anon, authenticated;
grant select on public.esc_literary_event_imports to anon, authenticated;
grant select, insert, update, delete on public.esc_literary_event_imports to service_role;

create table if not exists public.esc_literary_event_sync_guard (
  singleton boolean primary key default true check (singleton),
  secret_value text not null
);
alter table public.esc_literary_event_sync_guard enable row level security;
revoke all on public.esc_literary_event_sync_guard from public, anon, authenticated;
grant select on public.esc_literary_event_sync_guard to service_role;

create or replace function public.esc_literary_event_directory()
returns table (
  id uuid, title text, details text, location text, starts_at timestamptz,
  created_at timestamptz, city text, source_url text, source_name text,
  event_url text, category text
)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.title, e.details, e.location, e.starts_at, e.created_at,
    e.city, e.source_url, e.source_name, e.event_url, e.category
  from public.esc_literary_event_imports e
  where e.starts_at >= now() - interval '30 days'
  order by e.starts_at asc
  limit 500
$$;
revoke all on function public.esc_literary_event_directory() from public;
grant execute on function public.esc_literary_event_directory() to anon, authenticated;

do $$
declare
  generated_secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.esc_literary_event_sync_guard where singleton) then
    insert into public.esc_literary_event_sync_guard(singleton, secret_value)
    values (true, generated_secret);
    perform vault.create_secret(generated_secret, 'esc_literary_event_sync_secret', 'Daily literary event import authentication');
  end if;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'esc-literary-events-daily';
select cron.schedule(
  'esc-literary-events-daily',
  '20 6 * * *',
  $$select net.http_post(
      url := 'https://ylkwawistcdgfyqksvum.supabase.co/functions/v1/esc-literary-events-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-escapism-event-sync-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'esc_literary_event_sync_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )$$
);
