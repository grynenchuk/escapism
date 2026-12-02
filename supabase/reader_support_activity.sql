begin;

create or replace function public.esc_reader_of_week()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 with activity as (
  select l.user_id,1::integer as points,1::integer as likes,0::integer as comments,0::integer as replies,l.created_at
  from public.esc_post_likes l
  join public.esc_public_posts p on p.id=l.post_id and p.user_id<>l.user_id
  join public.esc_public_profiles author on author.user_id=p.user_id and author.is_public
  where l.created_at>=now()-interval '7 days'
  union all
  select f.user_id,2,0,1,0,f.created_at
  from public.esc_post_feedback f
  join public.esc_public_posts p on p.id=f.post_id and p.user_id<>f.user_id
  join public.esc_public_profiles author on author.user_id=p.user_id and author.is_public
  where f.created_at>=now()-interval '7 days'
  union all
  select r.author_id,2,0,0,1,r.created_at
  from public.esc_forum_replies r
  join public.esc_forum_topics t on t.id=r.topic_id
  left join public.esc_forum_replies parent_reply on parent_reply.id=r.parent_id
  where coalesce(parent_reply.author_id,t.author_id)<>r.author_id
   and r.created_at>=now()-interval '7 days'
 ), totals as (
  select user_id,sum(points)::integer as support_score,sum(likes)::integer as likes_given,
   sum(comments)::integer as comments_given,sum(replies)::integer as replies_given,
   max(created_at) as last_activity_at
  from activity group by user_id
 )
 select jsonb_build_object(
  'user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo,
  'support_score',totals.support_score,'likes_given',totals.likes_given,
  'comments_given',totals.comments_given,'replies_given',totals.replies_given,
  'last_activity_at',totals.last_activity_at
 ) into result
 from totals join public.esc_public_profiles p on p.user_id=totals.user_id and p.is_public
 where totals.support_score>0
  and p.user_id<>'5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid
 order by totals.support_score desc,(totals.comments_given+totals.replies_given) desc,
  totals.likes_given desc,totals.last_activity_at desc,p.user_id
 limit 1;
 return result;
end $$;

revoke all on function public.esc_reader_of_week() from public,anon,authenticated;
grant execute on function public.esc_reader_of_week() to authenticated;

commit;
