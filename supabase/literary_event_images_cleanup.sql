begin;

alter table public.esc_literary_event_imports
  add column if not exists image_url text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.esc_literary_event_imports'::regclass
      and conname = 'esc_literary_event_imports_image_url_https'
  ) then
    alter table public.esc_literary_event_imports
      add constraint esc_literary_event_imports_image_url_https
      check (image_url = '' or image_url ~ '^https://');
  end if;
end $$;

drop function if exists public.esc_literary_event_directory();
create function public.esc_literary_event_directory()
returns table (
  id uuid, title text, details text, location text, starts_at timestamptz,
  created_at timestamptz, city text, source_url text, source_name text,
  event_url text, category text, image_url text
)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.title, e.details, e.location, e.starts_at, e.created_at,
    e.city, e.source_url, e.source_name, e.event_url, e.category, e.image_url
  from public.esc_literary_event_imports e
  where e.starts_at >= now() - interval '30 days'
  order by e.starts_at asc
  limit 500
$$;
revoke all on function public.esc_literary_event_directory() from public;
grant execute on function public.esc_literary_event_directory() to anon, authenticated;

commit;
