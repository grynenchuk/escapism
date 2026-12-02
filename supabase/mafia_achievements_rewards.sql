-- Adds 8 distinct weekly achievements and safe Literary Mafia victory rewards.
-- The 5-spark reward and achievement events are written only on a new finished-state transition.
begin;

insert into public.esc_achievement_defs(id,kind,activity,target,reward,title,description,icon,sort_order) values
('w_article','weekly','article',1,12,'Редакторська нотатка','Опублікуй одну літературну статтю.','article',13),
('w_manuscript','weekly','manuscript',1,12,'Перший рукопис','Створи рукопис у своїй творчості.','book',14),
('w_mafia_play','weekly','mafia_play',1,10,'Увійти до редакції','Зіграй одну завершену партію літературної мафії.','mafia',15),
('w_mafia_authors','weekly','mafia_authors_win',1,18,'Голос авторів','Переможи в мафії на боці авторів і читачів.','people',16),
('w_mafia_plagiarists','weekly','mafia_plagiarists_win',1,18,'Майстер інтриги','Переможи в мафії на боці плагіаторів.','mafia',17),
('w_chapter','weekly','chapter',1,10,'Нова глава','Додай главу до свого рукопису.','book',18),
('w_character','weekly','character',1,8,'Живий персонаж','Створи персонажа для рукопису.','people',19),
('l_mafia_wins100','lifetime','mafia_wins',100,500,'Хроніст редакції','Переможи у ста партіях літературної мафії.','trophy',18),
('l_manuscripts3','lifetime','manuscripts',3,120,'Три рукописи','Створи три рукописи у своїй творчості.','book',19),
('l_articles10','lifetime','articles',10,160,'Літературний голос','Опублікуй десять статей.','article',20)
on conflict(id) do update set title=excluded.title,description=excluded.description,icon=excluded.icon,sort_order=excluded.sort_order;

create or replace function public.esc_record_article_achievement()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.status='published' and (tg_op='INSERT' or old.status is distinct from 'published') then
  perform public.esc_achievement_record(new.author_id,'article',new.id);
 end if;
 return new;
end $$;
revoke all on function public.esc_record_article_achievement() from public,anon,authenticated;
drop trigger if exists esc_achievement_article_published on public.esc_literary_articles;
create trigger esc_achievement_article_published after insert or update of status on public.esc_literary_articles for each row execute function public.esc_record_article_achievement();

create or replace function public.esc_record_writing_achievement()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if tg_table_name='esc_author_books' then
  if new.publication_mode in ('online','both') and (tg_op='INSERT' or old.publication_mode is distinct from new.publication_mode) then
   perform public.esc_achievement_record(new.author_id,'manuscript',new.id);
  end if;
 elsif tg_table_name='esc_book_chapters' then
  perform public.esc_achievement_record(new.author_id,'chapter',new.id);
 elsif tg_table_name='esc_book_characters' then
  perform public.esc_achievement_record(new.author_id,'character',new.id);
 end if;
 return new;
end $$;
revoke all on function public.esc_record_writing_achievement() from public,anon,authenticated;
drop trigger if exists esc_achievement_manuscript_created on public.esc_author_books;
create trigger esc_achievement_manuscript_created after insert or update of publication_mode on public.esc_author_books for each row execute function public.esc_record_writing_achievement();
drop trigger if exists esc_achievement_chapter_created on public.esc_book_chapters;
create trigger esc_achievement_chapter_created after insert on public.esc_book_chapters for each row execute function public.esc_record_writing_achievement();
drop trigger if exists esc_achievement_character_created on public.esc_book_characters;
create trigger esc_achievement_character_created after insert on public.esc_book_characters for each row execute function public.esc_record_writing_achievement();

create or replace function public.esc_record_mafia_play()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.status='playing' and old.status is distinct from 'playing' then
  perform public.esc_achievement_record(new.user_id,'mafia_play',new.room_id);
 end if;
 return new;
end $$;
revoke all on function public.esc_record_mafia_play() from public,anon,authenticated;
drop trigger if exists esc_achievement_mafia_play on public.esc_lit_mafia_players;
create trigger esc_achievement_mafia_play after update of status on public.esc_lit_mafia_players for each row execute function public.esc_record_mafia_play();

create or replace function public.esc_reward_mafia_winners()
returns trigger language plpgsql security definer set search_path=''
as $$
declare p record; activity text;
begin
 if old.status is distinct from 'finished' and new.status='finished' and new.winner in ('authors','plagiarists') then
  for p in select user_id,role from public.esc_lit_mafia_players where room_id=new.id and status in ('playing','eliminated') loop
   if (new.winner='plagiarists' and p.role in ('chief','plagiarist')) or (new.winner='authors' and p.role not in ('chief','plagiarist')) then
    activity:=case when new.winner='authors' then 'mafia_authors_win' else 'mafia_plagiarists_win' end;
    perform public.esc_achievement_record(p.user_id,activity,new.id);
    perform public.esc_spark_change(p.user_id,5,'literary_mafia_victory',new.id);
   end if;
  end loop;
 end if;
 return new;
end $$;
revoke all on function public.esc_reward_mafia_winners() from public,anon,authenticated;
drop trigger if exists esc_literary_mafia_victory_reward on public.esc_lit_mafia_rooms;
create trigger esc_literary_mafia_victory_reward after update of status on public.esc_lit_mafia_rooms for each row execute function public.esc_reward_mafia_winners();

create or replace function public.esc_my_achievements() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();w date:=(date_trunc('week',now() at time zone 'Europe/Kyiv'))::date; first_week date; metrics jsonb; weekly jsonb; lifetime jsonb; history jsonb;balance bigint;
begin
 if u is null then raise exception 'sign in required';end if;
 select (date_trunc('week',started_at at time zone 'Europe/Kyiv'))::date into first_week from public.esc_achievement_settings where id;
 select jsonb_build_object(
 'poems',(select count(*) from public.esc_public_posts where user_id=u and post_type='poetry'),
 'duels',(select count(*) from public.esc_duels where status='active' and u in(challenger,opponent)),
 'duel_wins',(select count(*) from (select d.id from public.esc_duels d left join public.esc_duel_votes v on v.duel_id=d.id where d.status='active' and d.ends_at<=now() and u in(d.challenger,d.opponent) group by d.id,d.challenger,d.opponent having (d.challenger=u and count(*) filter(where v.choice=d.challenger)>count(*) filter(where v.choice=d.opponent)) or (d.opponent=u and count(*) filter(where v.choice=d.opponent)>count(*) filter(where v.choice=d.challenger))) wins),
 'votes',(select count(*) from public.esc_duel_votes where voter=u),
 'contest_wins',(select count(distinct s.contest_id) from public.esc_contest_results r join public.esc_contest_submissions s on s.id=r.submission_id join public.esc_community_contests c on c.id=s.contest_id where s.author_id=u and r.place=1 and c.workflow_stage='completed'),
 'contests',(select count(*) from public.esc_contest_entries where user_id=u),
 'communities',(select count(*) from public.esc_community_members where user_id=u),
 'events',(select count(*) from public.esc_event_interests where user_id=u),
 'friends',(select count(*) from public.esc_friendships where status='accepted' and u in(requester,addressee)),
 'likes',(select count(*) from public.esc_post_likes l join public.esc_public_posts p on p.id=l.post_id where l.user_id=u and p.user_id<>u)+(select count(*) from public.esc_group_post_likes l join public.esc_lit_group_posts p on p.id=l.post_id where l.user_id=u and p.author_id<>u),
 'reposts',(select count(*) from public.esc_reposts r left join public.esc_public_posts p on p.id=r.post_id left join public.esc_lit_group_posts gp on gp.id=r.group_post_id where r.user_id=u and coalesce(p.user_id,gp.author_id)<>u),
 'author_week',(select count(*) from public.esc_weekly_author_results where author_id=u),
 'hosted_events',(select count(*) from public.esc_public_events where creator_id=u)+(select count(*) from public.esc_lit_group_events where creator_id=u),
 'comments',(select count(*) from public.esc_post_feedback where user_id=u)+(select count(*) from public.esc_group_post_comments where user_id=u),
 'judged',(select count(*) from public.esc_contest_scorecards where judge_id=u),
 'dialogues',(select count(distinct recipient) from public.esc_direct_messages where sender=u)+(select count(distinct chat_id) from public.esc_group_chat_messages where sender=u),
 'mafia_wins',(select count(*) from public.esc_lit_mafia_rooms r join public.esc_lit_mafia_players p on p.room_id=r.id where r.status='finished' and ((r.winner='plagiarists' and p.role in ('chief','plagiarist')) or (r.winner='authors' and p.role not in ('chief','plagiarist'))) and p.user_id=u),
 'manuscripts',(select count(*) from public.esc_author_books where author_id=u and publication_mode in ('online','both')),
 'articles',(select count(*) from public.esc_literary_articles where author_id=u and status='published')
 ) into metrics;
 insert into public.esc_achievement_awards(user_id,achievement_id,period,reward) select u,d.id,e.week_start,d.reward from public.esc_achievement_events e join public.esc_achievement_defs d on d.kind='weekly' and d.activity=e.activity where e.user_id=u group by d.id,d.reward,d.target,e.week_start having count(*)>=d.target on conflict do nothing;
 insert into public.esc_achievement_awards(user_id,achievement_id,period,reward) select u,d.id,'0001-01-01'::date,d.reward from public.esc_achievement_defs d where d.kind='lifetime' and coalesce((metrics->>d.activity)::integer,0)>=d.target on conflict do nothing;
 select coalesce(sum(reward),0) into balance from public.esc_achievement_awards where user_id=u;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'description',d.description,'icon',d.icon,'target',d.target,'reward',d.reward,'progress',least(d.target,(select count(*) from public.esc_achievement_events e where e.user_id=u and e.week_start=w and e.activity=d.activity)),'earned',exists(select 1 from public.esc_achievement_awards a where a.user_id=u and a.achievement_id=d.id and a.period=w)) order by d.sort_order),'[]'::jsonb) into weekly from public.esc_achievement_defs d where d.kind='weekly';
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'description',d.description,'icon',d.icon,'target',d.target,'reward',d.reward,'progress',least(d.target,coalesce((metrics->>d.activity)::integer,0)),'earned',exists(select 1 from public.esc_achievement_awards a where a.user_id=u and a.achievement_id=d.id and a.period='0001-01-01'::date)) order by d.sort_order),'[]'::jsonb) into lifetime from public.esc_achievement_defs d where d.kind='lifetime';
 select coalesce(jsonb_agg(jsonb_build_object('week_start',x.period,'week_number',((x.period-first_week)/7)+1,'earned',x.earned,'sparks',x.sparks,'items',x.items) order by x.period desc),'[]'::jsonb) into history from (select a.period,count(*) earned,sum(a.reward) sparks,jsonb_agg(jsonb_build_object('title',d.title,'icon',d.icon,'reward',a.reward) order by d.sort_order) items from public.esc_achievement_awards a join public.esc_achievement_defs d on d.id=a.achievement_id and d.kind='weekly' where a.user_id=u and a.period<w group by a.period order by a.period desc)x;
 return jsonb_build_object('balance',balance,'weekly',weekly,'lifetime',lifetime,'history',history,'week_start',w,'week_number',greatest(1,((w-first_week)/7)+1),'started_at',(select started_at from public.esc_achievement_settings where id));
end $$;
revoke all on function public.esc_my_achievements() from public,anon;
grant execute on function public.esc_my_achievements() to authenticated;
commit;
