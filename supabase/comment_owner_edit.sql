begin;
alter table public.esc_post_feedback add column if not exists deleted_at timestamptz;
grant update (body, deleted_at) on public.esc_post_feedback to authenticated;
drop policy if exists comment_owner_update on public.esc_post_feedback;
create policy comment_owner_update on public.esc_post_feedback
for update to authenticated
using (user_id = (select auth.uid()) and deleted_at is null)
with check (user_id = (select auth.uid()) and (deleted_at is null or body = 'Коментар видалено'));
alter table public.esc_feedback_replies add column if not exists deleted_at timestamptz;
grant update (body, deleted_at) on public.esc_feedback_replies to authenticated;
drop policy if exists comment_owner_update on public.esc_feedback_replies;
create policy comment_owner_update on public.esc_feedback_replies
for update to authenticated
using (user_id = (select auth.uid()) and deleted_at is null)
with check (user_id = (select auth.uid()) and (deleted_at is null or body = 'Коментар видалено'));
alter table public.esc_group_post_comments add column if not exists deleted_at timestamptz;
grant update (body, deleted_at) on public.esc_group_post_comments to authenticated;
drop policy if exists comment_owner_update on public.esc_group_post_comments;
create policy comment_owner_update on public.esc_group_post_comments
for update to authenticated
using (user_id = (select auth.uid()) and deleted_at is null)
with check (user_id = (select auth.uid()) and (deleted_at is null or body = 'Коментар видалено'));
alter table public.esc_forum_replies add column if not exists deleted_at timestamptz;
grant update (body, deleted_at) on public.esc_forum_replies to authenticated;
drop policy if exists comment_owner_update on public.esc_forum_replies;
create policy comment_owner_update on public.esc_forum_replies
for update to authenticated
using (author_id = (select auth.uid()) and deleted_at is null)
with check (author_id = (select auth.uid()) and (deleted_at is null or body = 'Коментар видалено'));
commit;
