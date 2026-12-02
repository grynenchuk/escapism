begin;
create or replace function public.esc_post_comment_counts(p_ids uuid[])
returns table(post_id uuid,comment_count bigint)
language sql stable security invoker set search_path='' as $$
 select p.id,
        (select count(*) from public.esc_post_feedback f where f.post_id=p.id)
        + (select count(*) from public.esc_feedback_replies r join public.esc_post_feedback f on f.id=r.feedback_id where f.post_id=p.id)
 from public.esc_public_posts p
 where auth.uid() is not null and cardinality(p_ids) between 1 and 200 and p.id=any(p_ids)
$$;
revoke all on function public.esc_post_comment_counts(uuid[]) from public,anon;
grant execute on function public.esc_post_comment_counts(uuid[]) to authenticated;
commit;
