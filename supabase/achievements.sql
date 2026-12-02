-- Achievement rewards are calculated on the server and cannot be edited by clients.
begin;
create table if not exists public.esc_achievement_settings(id boolean primary key default true check(id),started_at timestamptz not null default now());
insert into public.esc_achievement_settings(id) values(true) on conflict(id) do nothing;
create table if not exists public.esc_achievement_defs(id text primary key,kind text not null check(kind in ('weekly','lifetime')),activity text not null,target integer not null check(target>0),reward integer not null check(reward>0),title text not null,description text not null,icon text not null,sort_order integer not null);
insert into public.esc_achievement_defs(id,kind,activity,target,reward,title,description,icon,sort_order) values
('w_post','weekly','post',1,8,'Перший рядок','Опублікуй допис на своїй сторінці або в спільноті.','✎',1),
('w_poetry','weekly','poem',2,18,'Два крила','Опублікуй два дописи з типом «Вірш».','❧',2),
('w_likes','weekly','like',5,8,'Теплі серця','Вподобай п’ять різних дописів інших авторів.','♡',3),
('w_reposts','weekly','repost',2,12,'Передай далі','Пошир два різні дописи інших авторів.','↗',4),
('w_comments','weekly','comment',3,12,'Діалог','Залиш три коментарі до різних дописів.','✉',5),
('w_vote','weekly','vote',3,15,'Голос читача','Проголосуй у трьох різних дуелях.','⚔',6),
('w_event','weekly','event',1,8,'Зустрінемось','Познач одну подію як цікаву.','◇',7),
('w_duel','weekly','duel',1,20,'Вийти на арену','Долучись до прийнятої дуелі.','⚔',8),
('w_contest','weekly','contest',1,12,'Сміливий крок','Долучись до конкурсу.','♜',9),
('w_community','weekly','community',1,10,'Своє коло','Долучись до спільноти.','✳',10),
('w_save','weekly','save',2,8,'До обраного','Збережи два різні дописи.','☆',11),
('w_message','weekly','message',1,8,'Напиши комусь','Надішли повідомлення людині або у груповий чат.','✉',12),
('l_poems5','lifetime','poems',5,45,'П’ять голосів','Опублікуй п’ять віршів.','❧',1),
('l_poems25','lifetime','poems',25,180,'Між рядками','Опублікуй двадцять п’ять віршів.','✎',2),
('l_duelwins5','lifetime','duel_wins',5,250,'Голос арени','Переможи у п’яти завершених дуелях.','⚔',3),
('l_duels10','lifetime','duels',10,140,'Не мовчи','Візьми участь у десяти прийнятих дуелях.','⚔',4),
('l_votes50','lifetime','votes',50,110,'Уважний читач','Проголосуй у п’ятдесяти дуелях.','◉',5),
('l_contestwin','lifetime','contest_wins',1,250,'Лаври автора','Переможи в завершеному конкурсі.','♜',6),
('l_contests5','lifetime','contests',5,110,'Майстер викликів','Долучись до п’яти конкурсів.','◇',7),
('l_communities10','lifetime','communities',10,160,'Мости','Долучись до десяти спільнот.','✳',8),
('l_events10','lifetime','events',10,90,'На зв’язку','Познач десять подій як цікаві.','◇',9),
('l_friends20','lifetime','friends',20,140,'Власне коло','Знайди двадцять друзів.','♧',10),
('l_likes100','lifetime','likes',100,110,'Підтримка має значення','Вподобай сто дописів інших авторів.','♡',11),
('l_reposts20','lifetime','reposts',20,120,'Голос спільноти','Пошир двадцять дописів інших авторів.','↗',12),
('l_authorweek','lifetime','author_week',1,200,'Автор тижня','Стань автором тижня в просторі.','✦',13),
('l_eventhost5','lifetime','hosted_events',5,150,'Точка зустрічі','Створи п’ять подій.','▣',14),
('l_comments20','lifetime','comments',20,110,'Відгук має значення','Залиш двадцять коментарів до дописів.','✉',15),
('l_judged5','lifetime','judged',5,180,'Уважний суддя','Оціни п’ять конкурсних творів як суддя.','⚖',16),
('l_dialogues10','lifetime','dialogues',10,100,'Першими словами','Напиши в десяти різних листуваннях.','✉',17)
on conflict(id) do nothing;
create table if not exists public.esc_achievement_events(user_id uuid not null references auth.users(id) on delete cascade,week_start date not null,activity text not null,target_id uuid not null,created_at timestamptz not null default now(),primary key(user_id,week_start,activity,target_id));
create table if not exists public.esc_achievement_awards(user_id uuid not null references auth.users(id) on delete cascade,achievement_id text not null references public.esc_achievement_defs(id),period date not null,reward integer not null check(reward>0),awarded_at timestamptz not null default now(),primary key(user_id,achievement_id,period));
alter table public.esc_achievement_settings enable row level security;alter table public.esc_achievement_defs enable row level security;alter table public.esc_achievement_events enable row level security;alter table public.esc_achievement_awards enable row level security;
revoke all on public.esc_achievement_settings,public.esc_achievement_defs,public.esc_achievement_events,public.esc_achievement_awards from public,anon,authenticated;
create or replace function public.esc_achievement_record(p_user uuid,p_activity text,p_target uuid) returns void language plpgsql security definer set search_path='' as $$
declare w date:=(date_trunc('week',now() at time zone 'Europe/Kyiv'))::date;
begin
 if p_user is null or p_target is null then return;end if;
 insert into public.esc_achievement_events(user_id,week_start,activity,target_id) values(p_user,w,p_activity,p_target) on conflict do nothing;
 insert into public.esc_achievement_awards(user_id,achievement_id,period,reward)
 select p_user,d.id,w,d.reward from public.esc_achievement_defs d where d.kind='weekly' and d.activity=p_activity and (select count(*) from public.esc_achievement_events e where e.user_id=p_user and e.week_start=w and e.activity=p_activity)>=d.target on conflict do nothing;
end $$;
create or replace function public.esc_achievement_capture() returns trigger language plpgsql security definer set search_path='' as $$
declare owner uuid; target uuid;
begin
 if tg_table_name='esc_public_posts' then perform public.esc_achievement_record(new.user_id,'post',new.id);if new.post_type='poetry' then perform public.esc_achievement_record(new.user_id,'poem',new.id);end if;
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
create or replace trigger esc_ach_post after insert on public.esc_public_posts for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_group_post after insert on public.esc_lit_group_posts for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_like after insert on public.esc_post_likes for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_group_like after insert on public.esc_group_post_likes for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_repost after insert on public.esc_reposts for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_save after insert on public.esc_post_saves for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_group_save after insert on public.esc_group_post_saves for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_message after insert on public.esc_direct_messages for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_group_message after insert on public.esc_group_chat_messages for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_comment after insert on public.esc_post_feedback for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_group_comment after insert on public.esc_group_post_comments for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_vote after insert on public.esc_duel_votes for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_event after insert on public.esc_event_interests for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_contest after insert on public.esc_contest_entries for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_community after insert on public.esc_community_members for each row execute function public.esc_achievement_capture();
create or replace trigger esc_ach_duel after update of status on public.esc_duels for each row execute function public.esc_achievement_capture();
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
 'dialogues',(select count(distinct recipient) from public.esc_direct_messages where sender=u)+(select count(distinct chat_id) from public.esc_group_chat_messages where sender=u)
 ) into metrics;
 insert into public.esc_achievement_awards(user_id,achievement_id,period,reward) select u,d.id,e.week_start,d.reward from public.esc_achievement_events e join public.esc_achievement_defs d on d.kind='weekly' and d.activity=e.activity where e.user_id=u group by d.id,d.reward,d.target,e.week_start having count(*)>=d.target on conflict do nothing;
 insert into public.esc_achievement_awards(user_id,achievement_id,period,reward) select u,d.id,'0001-01-01'::date,d.reward from public.esc_achievement_defs d where d.kind='lifetime' and coalesce((metrics->>d.activity)::integer,0)>=d.target on conflict do nothing;
 select coalesce(sum(reward),0) into balance from public.esc_achievement_awards where user_id=u;
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'description',d.description,'icon',d.icon,'target',d.target,'reward',d.reward,'progress',least(d.target,(select count(*) from public.esc_achievement_events e where e.user_id=u and e.week_start=w and e.activity=d.activity)),'earned',exists(select 1 from public.esc_achievement_awards a where a.user_id=u and a.achievement_id=d.id and a.period=w)) order by d.sort_order),'[]'::jsonb) into weekly from public.esc_achievement_defs d where d.kind='weekly';
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'description',d.description,'icon',d.icon,'target',d.target,'reward',d.reward,'progress',least(d.target,coalesce((metrics->>d.activity)::integer,0)),'earned',exists(select 1 from public.esc_achievement_awards a where a.user_id=u and a.achievement_id=d.id and a.period='0001-01-01'::date)) order by d.sort_order),'[]'::jsonb) into lifetime from public.esc_achievement_defs d where d.kind='lifetime';
 select coalesce(jsonb_agg(jsonb_build_object('week_start',x.period,'week_number',((x.period-first_week)/7)+1,'earned',x.earned,'sparks',x.sparks,'items',x.items) order by x.period desc),'[]'::jsonb) into history from (select a.period,count(*) earned,sum(a.reward) sparks,jsonb_agg(jsonb_build_object('title',d.title,'icon',d.icon,'reward',a.reward) order by d.sort_order) items from public.esc_achievement_awards a join public.esc_achievement_defs d on d.id=a.achievement_id and d.kind='weekly' where a.user_id=u and a.period<w group by a.period order by a.period desc)x;
 return jsonb_build_object('balance',balance,'weekly',weekly,'lifetime',lifetime,'history',history,'week_start',w,'week_number',greatest(1,((w-first_week)/7)+1),'started_at',(select started_at from public.esc_achievement_settings where id));
end $$;
revoke all on function public.esc_achievement_record(uuid,text,uuid),public.esc_achievement_capture(),public.esc_my_achievements() from public,anon,authenticated;
grant execute on function public.esc_my_achievements() to authenticated;
commit;
