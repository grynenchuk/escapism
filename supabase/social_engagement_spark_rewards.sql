begin;

create or replace function public.esc_reward_post_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient_id uuid;
  actor_id uuid := new.user_id;
  target_id uuid := new.post_id;
begin
  if tg_table_name = 'esc_post_likes' then
    select p.user_id into recipient_id from public.esc_public_posts p where p.id=target_id;
  elsif tg_table_name = 'esc_group_post_likes' then
    select p.author_id into recipient_id from public.esc_lit_group_posts p where p.id=target_id;
  else
    return new;
  end if;

  if recipient_id is not null and recipient_id<>actor_id then
    perform public.esc_spark_change(
      recipient_id,1,'engagement_like',
      pg_catalog.md5(tg_table_name||':'||target_id::text||':'||actor_id::text)::uuid
    );
  end if;
  return new;
exception when others then
  raise warning 'Escapism like spark reward failed: %',sqlerrm;
  return new;
end
$$;

create or replace function public.esc_reward_post_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  recipient_id uuid;
  actor_id uuid := new.user_id;
  target_id uuid;
begin
  if tg_table_name = 'esc_post_feedback' then
    target_id := new.post_id;
    select p.user_id into recipient_id from public.esc_public_posts p where p.id=target_id;
  elsif tg_table_name = 'esc_feedback_replies' then
    select f.post_id,p.user_id into target_id,recipient_id
    from public.esc_post_feedback f
    join public.esc_public_posts p on p.id=f.post_id
    where f.id=new.feedback_id;
  elsif tg_table_name = 'esc_group_post_comments' then
    target_id := new.post_id;
    select p.author_id into recipient_id from public.esc_lit_group_posts p where p.id=target_id;
  else
    return new;
  end if;

  if recipient_id is not null and recipient_id<>actor_id then
    perform public.esc_spark_change(recipient_id,3,'engagement_comment',new.id);
  end if;
  return new;
exception when others then
  raise warning 'Escapism comment spark reward failed: %',sqlerrm;
  return new;
end
$$;

revoke all on function public.esc_reward_post_like(),public.esc_reward_post_comment() from public,anon,authenticated;

drop trigger if exists esc_spark_reward_post_like on public.esc_post_likes;
create trigger esc_spark_reward_post_like after insert on public.esc_post_likes
for each row execute function public.esc_reward_post_like();

drop trigger if exists esc_spark_reward_group_post_like on public.esc_group_post_likes;
create trigger esc_spark_reward_group_post_like after insert on public.esc_group_post_likes
for each row execute function public.esc_reward_post_like();

drop trigger if exists esc_spark_reward_post_feedback on public.esc_post_feedback;
create trigger esc_spark_reward_post_feedback after insert on public.esc_post_feedback
for each row execute function public.esc_reward_post_comment();

drop trigger if exists esc_spark_reward_feedback_reply on public.esc_feedback_replies;
create trigger esc_spark_reward_feedback_reply after insert on public.esc_feedback_replies
for each row execute function public.esc_reward_post_comment();

drop trigger if exists esc_spark_reward_group_post_comment on public.esc_group_post_comments;
create trigger esc_spark_reward_group_post_comment after insert on public.esc_group_post_comments
for each row execute function public.esc_reward_post_comment();

commit;
