create or replace function public.esc_literary_event_directory()
returns table (
  id uuid, title text, details text, location text, starts_at timestamptz,
  created_at timestamptz, city text, source_url text, source_name text,
  event_url text, category text, image_url text
)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.title, e.details, e.location, e.starts_at, e.created_at,
    e.city, e.source_url, e.source_name, e.event_url, e.category, e.image_url
  from public.esc_literary_event_imports e
  where e.starts_at >= now() and e.starts_at < now() + interval '30 days'
  order by e.starts_at asc
  limit 500
$$;
