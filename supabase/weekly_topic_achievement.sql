-- A published poem can explicitly be marked as written for the current weekly topic.
begin;
alter table public.esc_public_posts add column if not exists weekly_topic boolean not null default false;
insert into public.esc_achievement_defs(id,kind,activity,target,reward,title,description,icon,sort_order) values('w_weektopic','weekly','week_topic',1,20,'У ритмі тижня','Опублікуй вірш із позначкою «Тема тижня».','❧',13) on conflict(id) do nothing;
create or replace function public.esc_achievement_capture() returns trigger language plpgsql security definer set search_path='' as $$
declare owner uuid; target uuid;
begin
 if tg_table_name='esc_public_posts' then perform public.esc_achievement_record(new.user_id,'post',new.id);if new.post_type='poetry' then perform public.esc_achievement_record(new.user_id,'poem',new.id);if new.weekly_topic and length(trim(new.body))>0 then perform public.esc_achievement_record(new.user_id,'week_topic',new.id);end if;end if;
 elsif tg_table_name='esc_lit_group_posts' then perform public.esc_achievement_record(new.author_id,'post',new.id);
 elsif tg_table_name='esc_post_likes' then select user_id into owner from public.esc_public_posts where id=new.post_id;if owner is distinct from new.user_id then perform public.esc_achievement_record(new.user_id,'like',new.post_id);end if;
 elsif tg_table_name='esc_group_post_likes' then select author_id into owner from public.esc_lit_group_posts where id=new.post_id;if owner is distinct from new.user_id then perform public.esc_achievement_record(new.user_id,'like',new.post_id);end if;
 elsif tg_table_name='esc_reposts' then target:=coalesce(new.post_id,new.group_post_id);if new.post_id is not null then select user_id into owner from public.esc_public_posts where id=new.post_id;else select author_id into owner from public.esc_lit_group_posts where id=new.group_post_id;end if;if owner is distinct from new.user_id then perform public.esc_achievement_record(new.user_id,'repost',target);end if;
 elsif tg_table_name='esc_post_saves' or tg_table_name='esc_group_post_saves' then perform public.esc_achievement_record(new.user_id,'save',new.post_id);
 elsif tg_table_name='esc_direct_messages' then perform public.esc_achievement_record(new.sender,'message',new.recipient);
 elsif tg_table_name='esc_group_chat_messages' then perform public.esc_achievement_record(new.sender,'message',new.chat_id);
 elsif tg_table_name='esc_post_feedback' then perform public.esc_achievement_record(new.user_id,'comment',new.post_id);
 elsif tg_table_name='esc_group_post_comments' then perform public.esc_achievement_record(new.user_id,'comment',new.post_id);
 elsif tg_table_name='esc_duel_votes' then perform public.esc_achievement_record(new.voter,'vote',new.duel_id);
 elsif tg_table_name='esc_event_interests' then perform public.esc_achievement_record(new.user_id,'event',coalesce(new.public_event_id,new.group_event_id));
 elsif tg_table_name='esc_contest_entries' then perform public.esc_achievement_record(new.user_id,'contest',new.contest_id);
 elsif tg_table_name='esc_community_members' then perform public.esc_achievement_record(new.user_id,'community',new.community_id);
 elsif tg_table_name='esc_duels' and tg_op='UPDATE' and old.status is distinct from 'active' and new.status='active' then perform public.esc_achievement_record(new.challenger,'duel',new.id);perform public.esc_achievement_record(new.opponent,'duel',new.id);
 end if;return new;
exception when others then raise warning 'achievement capture failed: %',sqlerrm;return new;
end $$;
commit;
