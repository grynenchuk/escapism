begin;
create table if not exists public.esc_feedback_replies (
 id uuid primary key default gen_random_uuid(),
 feedback_id uuid not null references public.esc_post_feedback(id) on delete cascade,
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 body text not null check (char_length(trim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create table if not exists public.esc_feedback_likes (
 feedback_id uuid not null references public.esc_post_feedback(id) on delete cascade,
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key (feedback_id,user_id)
);
alter table public.esc_feedback_replies enable row level security;
alter table public.esc_feedback_likes enable row level security;
revoke all on public.esc_feedback_replies,public.esc_feedback_likes from anon,authenticated;
grant select,insert,delete on public.esc_feedback_replies,public.esc_feedback_likes to authenticated;
create policy feedback_replies_read on public.esc_feedback_replies for select to authenticated using (exists(select 1 from public.esc_post_feedback f where f.id=feedback_id));
create policy feedback_replies_insert on public.esc_feedback_replies for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.esc_post_feedback f where f.id=feedback_id) and exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public));
create policy feedback_replies_delete on public.esc_feedback_replies for delete to authenticated using (user_id=(select auth.uid()));
create policy feedback_likes_read on public.esc_feedback_likes for select to authenticated using (exists(select 1 from public.esc_post_feedback f where f.id=feedback_id));
create policy feedback_likes_insert on public.esc_feedback_likes for insert to authenticated with check (user_id=(select auth.uid()) and exists(select 1 from public.esc_post_feedback f where f.id=feedback_id) and exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public));
create policy feedback_likes_delete on public.esc_feedback_likes for delete to authenticated using (user_id=(select auth.uid()));
create index if not exists esc_feedback_replies_parent_idx on public.esc_feedback_replies(feedback_id,created_at);
commit;
