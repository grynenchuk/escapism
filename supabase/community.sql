-- Escapism community: separate public records; private author_state is unchanged.
begin;
create table public.esc_public_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 alias text not null check (char_length(alias) between 1 and 60),
 name text not null check (char_length(name) between 1 and 70),
 story text not null default '' check (char_length(story) <= 1000),
 direction text not null check (direction in ('poetry','prose','both')),
 social text not null default '' check (char_length(social) <= 500),
 photo text check (photo is null or (length(photo) <= 400000 and photo ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
 is_public boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.esc_public_posts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 body text not null default '' check (char_length(body) <= 12000),
 image text check (image is null or (length(image) <= 400000 and image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
 created_at timestamptz not null default now(),
 check (length(trim(body)) > 0 or image is not null)
);
alter table public.esc_public_profiles enable row level security;
alter table public.esc_public_posts enable row level security;
revoke all on public.esc_public_profiles, public.esc_public_posts from anon, authenticated;
grant select, insert, update, delete on public.esc_public_profiles to authenticated;
grant select, insert, delete on public.esc_public_posts to authenticated;
create policy esc_profiles_read on public.esc_public_profiles for select to authenticated using (is_public or user_id = (select auth.uid()));
create policy esc_profiles_insert on public.esc_public_profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy esc_profiles_update on public.esc_public_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy esc_profiles_delete on public.esc_public_profiles for delete to authenticated using (user_id = (select auth.uid()));
create policy esc_posts_read on public.esc_public_posts for select to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.esc_public_profiles p where p.user_id = esc_public_posts.user_id and p.is_public));
create policy esc_posts_insert on public.esc_public_posts for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.esc_public_profiles p where p.user_id = (select auth.uid()) and p.is_public));
create policy esc_posts_delete on public.esc_public_posts for delete to authenticated using (user_id = (select auth.uid()));
create index esc_public_posts_created_idx on public.esc_public_posts (created_at desc);
commit;
