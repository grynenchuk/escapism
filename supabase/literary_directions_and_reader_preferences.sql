alter table public.esc_public_profiles
  add column if not exists literary_directions jsonb not null default '[]'::jsonb,
  add column if not exists literary_genres jsonb not null default '[]'::jsonb;

alter table public.esc_public_posts
  add column if not exists literary_direction text,
  add column if not exists literary_genre text;

update public.esc_public_profiles
set literary_directions = case direction
  when 'both' then '["poetry","prose"]'::jsonb
  else jsonb_build_array(direction)
end
where literary_directions = '[]'::jsonb;

update public.esc_public_posts
set literary_direction = case post_type
  when 'poetry' then 'poetry'
  when 'prose' then 'prose'
  else 'general'
end,
literary_genre = 'other'
where literary_direction is null or literary_genre is null;

alter table public.esc_public_profiles
  drop constraint if exists esc_public_profiles_literary_directions_check,
  add constraint esc_public_profiles_literary_directions_check
    check (jsonb_typeof(literary_directions) = 'array' and jsonb_array_length(literary_directions) <= 12),
  drop constraint if exists esc_public_profiles_literary_genres_check,
  add constraint esc_public_profiles_literary_genres_check
    check (jsonb_typeof(literary_genres) = 'array' and jsonb_array_length(literary_genres) <= 40);

alter table public.esc_public_posts
  drop constraint if exists esc_public_posts_literary_direction_check,
  add constraint esc_public_posts_literary_direction_check
    check (literary_direction is null or literary_direction = any(array['poetry','prose','essay','criticism','fanfiction','literary_blog','drama','translation','general']::text[])),
  drop constraint if exists esc_public_posts_literary_genre_check,
  add constraint esc_public_posts_literary_genre_check
    check (literary_genre is null or char_length(literary_genre) between 1 and 40);

create table if not exists public.esc_reading_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  interests jsonb not null default '{"directions":[],"genres":[]}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint esc_reading_preferences_interests_check
    check (jsonb_typeof(interests) = 'object' and pg_column_size(interests) <= 4096)
);

alter table public.esc_reading_preferences enable row level security;
revoke all on public.esc_reading_preferences from anon;
grant select, insert, update on public.esc_reading_preferences to authenticated;
drop policy if exists esc_reading_preferences_select_own on public.esc_reading_preferences;
create policy esc_reading_preferences_select_own on public.esc_reading_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists esc_reading_preferences_insert_own on public.esc_reading_preferences;
create policy esc_reading_preferences_insert_own on public.esc_reading_preferences
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists esc_reading_preferences_update_own on public.esc_reading_preferences;
create policy esc_reading_preferences_update_own on public.esc_reading_preferences
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
