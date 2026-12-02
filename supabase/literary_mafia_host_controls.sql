-- Host controls: configurable phases/roles, automatic continuation, and start push.
alter table public.esc_lit_mafia_rooms
 add column if not exists night_seconds smallint not null default 90 check(night_seconds between 30 and 300),
 add column if not exists discussion_seconds smallint not null default 120 check(discussion_seconds between 30 and 600),
 add column if not exists voting_seconds smallint not null default 60 check(voting_seconds between 30 and 300),
 add column if not exists game_minutes smallint not null default 60 check(game_minutes between 15 and 180),
 add column if not exists game_ends_at timestamptz,
 add column if not exists rules text not null default '',
 add column if not exists role_names jsonb not null default '{"reader":"Читач","plagiarist":"Плагіатор","chief":"Головний плагіатор","critic":"Літературний критик","proofreader":"Коректор","reviewer":"Рецензент"}'::jsonb,
 add column if not exists enabled_roles jsonb not null default '{"critic":true,"proofreader":true,"reviewer":true}'::jsonb;

create or replace function public.esc_lit_mafia_set_settings(
 p_room uuid,p_night_seconds integer,p_discussion_seconds integer,p_voting_seconds integer,p_game_minutes integer,
 p_rules text,p_role_names jsonb,p_enabled_roles jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k text; v jsonb;
begin
 if u is null then raise exception 'sign in required'; end if;
 if p_night_seconds not between 30 and 300 or p_discussion_seconds not between 30 and 600 or p_voting_seconds not between 30 and 300 or p_game_minutes not between 15 and 180 then raise exception 'invalid timing'; end if;
 if p_rules is null or char_length(p_rules)>1200 then raise exception 'invalid rules'; end if;
 if jsonb_typeof(p_role_names)<>'object' or jsonb_typeof(p_enabled_roles)<>'object' then raise exception 'invalid roles'; end if;
 for k,v in select key,value from jsonb_each(p_role_names) loop
  if k not in ('reader','plagiarist','chief','critic','proofreader','reviewer') or jsonb_typeof(v)<>'string' or char_length(trim(v #>> '{}')) not between 2 and 40 then raise exception 'invalid role name'; end if;
 end loop;
 for k,v in select key,value from jsonb_each(p_enabled_roles) loop
  if k not in ('critic','proofreader','reviewer') or jsonb_typeof(v)<>'boolean' then raise exception 'invalid role selection'; end if;
 end loop;
 update public.esc_lit_mafia_rooms r set
  night_seconds=p_night_seconds,discussion_seconds=p_discussion_seconds,voting_seconds=p_voting_seconds,game_minutes=p_game_minutes,
  rules=trim(p_rules),role_names=r.role_names||p_role_names,enabled_roles=r.enabled_roles||p_enabled_roles,updated_at=now()
 where r.id=p_room and r.creator_id=u and r.status in ('scheduled','finished');
 if not found then raise exception 'settings unavailable'; end if;
end $$;

create or replace function public.esc_lit_mafia_finish(p_room uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'sign in required'; end if;
 update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner=null,updated_at=now()
 where id=p_room and creator_id=u and status='playing';
 if not found then raise exception 'finish not allowed'; end if;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Організатор завершив гру без визначення переможця.');
end $$;

create or replace function public.esc_lit_mafia_start(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; n integer; mafia_n integer; reviewer_n integer; critic_n integer; proofreader_n integer;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found then raise exception 'room unavailable'; end if;
 if r.status='playing' then return; end if;
 if r.status<>'scheduled' or (r.scheduled_at>now() and u not in (r.creator_id,r.moderator_id)) or u not in (r.creator_id,r.moderator_id) and not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=u and status='interested') then raise exception 'start not allowed'; end if;
 select count(*) into n from public.esc_lit_mafia_players where room_id=p_room and status='interested';
 if n<6 then raise exception 'need six players'; end if;
 if n>r.max_players then raise exception 'room full'; end if;
 mafia_n:=greatest(2,floor(n::numeric/3)::integer); critic_n:=case when coalesce((r.enabled_roles->>'critic')::boolean,true) then 1 else 0 end;
 proofreader_n:=case when coalesce((r.enabled_roles->>'proofreader')::boolean,true) then 1 else 0 end;
 reviewer_n:=case when n>=8 and coalesce((r.enabled_roles->>'reviewer')::boolean,true) then 1 else 0 end;
 with ranked as (select user_id,row_number() over(order by random()) rn from public.esc_lit_mafia_players where room_id=p_room and status='interested')
 update public.esc_lit_mafia_players p set status='playing',role=case
  when x.rn=1 then 'chief'
  when x.rn<=mafia_n then 'plagiarist'
  when critic_n=1 and x.rn=mafia_n+1 then 'critic'
  when proofreader_n=1 and x.rn=mafia_n+critic_n+1 then 'proofreader'
  when reviewer_n=1 and x.rn=mafia_n+critic_n+proofreader_n+1 then 'reviewer'
  else 'reader' end
 from ranked x where p.room_id=p_room and p.user_id=x.user_id;
 update public.esc_lit_mafia_rooms set status='playing',phase='night',round_no=1,phase_ends_at=now()+make_interval(secs=>r.night_seconds),game_ends_at=now()+make_interval(mins=>r.game_minutes),updated_at=now() where id=p_room;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Гра почалася. Твою роль видно лише тобі в особистому блоці.');
insert into public.esc_push_queue(recipient,category,event_key,body,page)
 select p.user_id,'invitations','esc_lit_mafia_begun:'||p_room::text||':'||txid_current()::text||':'||p.user_id::text,
 left('Літературна мафія «'||r.title||'» почалася. Відкрий кімнату та дізнайся свою роль.',160),'mafia'
 from public.esc_lit_mafia_players p where p.room_id=p_room and p.status='playing'
 on conflict(event_key) do nothing;
end $$;

create or replace function public.esc_lit_mafia_restart(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare
 u uuid:=auth.uid();
 r public.esc_lit_mafia_rooms%rowtype;
 n integer;
 mafia_n integer;
 reviewer_n integer;
 critic_n integer;
 proofreader_n integer;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'finished' or u not in (r.creator_id,r.moderator_id) then
  raise exception 'restart not allowed';
 end if;
 select count(*) into n from public.esc_lit_mafia_players where room_id=p_room and status in ('playing','eliminated');
 if n<6 then raise exception 'need six players'; end if;
 if n>r.max_players then raise exception 'room full'; end if;

 delete from public.esc_lit_mafia_actions where room_id=p_room;
 delete from public.esc_lit_mafia_votes where room_id=p_room;
 mafia_n:=greatest(2,floor(n::numeric/3)::integer);
 critic_n:=case when coalesce((r.enabled_roles->>'critic')::boolean,true) then 1 else 0 end;
 proofreader_n:=case when coalesce((r.enabled_roles->>'proofreader')::boolean,true) then 1 else 0 end;
 reviewer_n:=case when n>=8 and coalesce((r.enabled_roles->>'reviewer')::boolean,true) then 1 else 0 end;
 with ranked as (
  select user_id,row_number() over(order by random()) rn
  from public.esc_lit_mafia_players where room_id=p_room and status in ('playing','eliminated')
 )
 update public.esc_lit_mafia_players p set status='playing',role=case
  when x.rn=1 then 'chief'
  when x.rn<=mafia_n then 'plagiarist'
  when critic_n=1 and x.rn=mafia_n+1 then 'critic'
  when proofreader_n=1 and x.rn=mafia_n+critic_n+1 then 'proofreader'
  when reviewer_n=1 and x.rn=mafia_n+critic_n+proofreader_n+1 then 'reviewer'
  else 'reader' end
 from ranked x where p.room_id=p_room and p.user_id=x.user_id;
 update public.esc_lit_mafia_rooms set status='playing',phase='night',round_no=1,
  phase_ends_at=now()+make_interval(secs=>r.night_seconds),game_ends_at=now()+make_interval(mins=>r.game_minutes),winner=null,updated_at=now() where id=p_room;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
  values(p_room,null,'Почалася нова гра. Ролі роздано наново; попередні дії та голоси очищено.');
insert into public.esc_push_queue(recipient,category,event_key,body,page)
 select p.user_id,'invitations','esc_lit_mafia_begun:'||p_room::text||':'||txid_current()::text||':'||p.user_id::text,
 left('Нова гра «'||r.title||'» почалася. Тобі роздано нову роль.',160),'mafia'
 from public.esc_lit_mafia_players p where p.room_id=p_room and p.status='playing'
 on conflict(event_key) do nothing;
end $$;

create or replace function public.esc_lit_mafia_advance(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.esc_lit_mafia_rooms%rowtype; attack_target uuid; protected_target uuid; blocked_target uuid; critic_target uuid; critic_id uuid; alive_mafia integer; alive_others integer; vote_target uuid; vote_top integer; vote_winners integer; win_side text;
begin
 if auth.uid() is null and session_user<>'postgres' then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'playing' then raise exception 'game unavailable'; end if;
 if r.game_ends_at is not null and r.game_ends_at<=now() then
  update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner=null,updated_at=now() where id=p_room;
  insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Час гри вичерпано. Партію завершено без переможця.');
  return;
 end if;
 if r.phase_ends_at>now() then raise exception 'phase still running'; end if;
 if session_user<>'postgres' and not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=auth.uid() and status in ('playing','eliminated')) then raise exception 'not in this game'; end if;
 if r.phase='night' then
  select target_id into blocked_target from public.esc_lit_mafia_actions where room_id=p_room and round_no=r.round_no and action='block' limit 1;
  select target_id into protected_target from public.esc_lit_mafia_actions where room_id=p_room and round_no=r.round_no and action='protect' and actor_id is distinct from blocked_target limit 1;
  select target_id into critic_target from public.esc_lit_mafia_actions where room_id=p_room and round_no=r.round_no and action='investigate' and actor_id is distinct from blocked_target limit 1;
  select actor_id into critic_id from public.esc_lit_mafia_actions where room_id=p_room and round_no=r.round_no and action='investigate' and actor_id is distinct from blocked_target limit 1;
  if critic_id is not null then
   update public.esc_lit_mafia_actions set result=coalesce((select coalesce(nullif(p.alias,''),p.name,'Автор') from public.esc_public_profiles p where p.user_id=critic_target),'Автор')||case when exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=critic_target and role in ('chief','plagiarist')) then ' — належить до плагіаторів.' else ' — не належить до плагіаторів.' end where room_id=p_room and round_no=r.round_no and actor_id=critic_id;
  end if;
  select target_id into attack_target from (
   select a.target_id,count(*) n from public.esc_lit_mafia_actions a join public.esc_lit_mafia_players p on p.room_id=a.room_id and p.user_id=a.actor_id and p.status='playing' and p.role in ('chief','plagiarist')
   where a.room_id=p_room and a.round_no=r.round_no and a.action='attack' and a.actor_id is distinct from blocked_target group by a.target_id order by count(*) desc,a.target_id limit 1
  ) x;
  if attack_target is not null and attack_target is distinct from protected_target then
   update public.esc_lit_mafia_players set status='eliminated' where room_id=p_room and user_id=attack_target and status='playing';
   if found then insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Нічне викреслення: '||(select coalesce(nullif(p.alias,''),p.name,'Автор') from public.esc_public_profiles p where p.user_id=attack_target)||' вибуває з рукопису.'); end if;
  else
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Цієї ночі ніхто не вибув із рукопису.');
  end if;
  select count(*) filter(where role in ('chief','plagiarist')),count(*) filter(where role not in ('chief','plagiarist')) into alive_mafia,alive_others from public.esc_lit_mafia_players where room_id=p_room and status='playing';
  if alive_mafia=0 or alive_mafia>=alive_others then
   update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner=case when alive_mafia=0 then 'authors' else 'plagiarists' end,updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,case when alive_mafia=0 then 'Усі плагіатори вибули. Автори й читачі перемогли!' else 'Плагіатори зрівнялися числом з авторами й захопили антологію. Гру завершено.' end);
  else
   update public.esc_lit_mafia_rooms set phase='discussion',phase_ends_at=now()+make_interval(secs=>r.discussion_seconds),updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Починається редколегія. Час на обговорення: '||r.discussion_seconds::text||' секунд.');
  end if;
 elsif r.phase='discussion' then
  update public.esc_lit_mafia_rooms set phase='voting',phase_ends_at=now()+make_interval(secs=>r.voting_seconds),updated_at=now() where id=p_room;
  insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Відкрито голосування. Час віддати голос: '||r.voting_seconds::text||' секунд.');
 elsif r.phase='voting' then
  select max(n),count(*) filter(where n=(select max(n) from (select count(*) n from public.esc_lit_mafia_votes v join public.esc_lit_mafia_players p on p.room_id=v.room_id and p.user_id=v.voter_id and p.status='playing' where v.room_id=p_room and v.round_no=r.round_no group by v.target_id) z)) into vote_top,vote_winners from (select v.target_id,count(*) n from public.esc_lit_mafia_votes v join public.esc_lit_mafia_players p on p.room_id=v.room_id and p.user_id=v.voter_id and p.status='playing' where v.room_id=p_room and v.round_no=r.round_no group by v.target_id) scores;
  select target_id into vote_target from (select v.target_id,count(*) n from public.esc_lit_mafia_votes v join public.esc_lit_mafia_players p on p.room_id=v.room_id and p.user_id=v.voter_id and p.status='playing' where v.room_id=p_room and v.round_no=r.round_no group by v.target_id order by count(*) desc,v.target_id limit 1) x;
  if vote_target is not null and vote_winners=1 then
   update public.esc_lit_mafia_players set status='eliminated' where room_id=p_room and user_id=vote_target and status='playing';
   if found then insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Редколегія викреслила з антології: '||(select coalesce(nullif(p.alias,''),p.name,'Автор') from public.esc_public_profiles p where p.user_id=vote_target)||'.'); end if;
  else
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Голоси розділилися. Цього разу ніхто не вибуває.');
  end if;
  select count(*) filter(where role in ('chief','plagiarist')),count(*) filter(where role not in ('chief','plagiarist')) into alive_mafia,alive_others from public.esc_lit_mafia_players where room_id=p_room and status='playing';
  if alive_mafia=0 then win_side:='authors';elsif alive_mafia>=alive_others then win_side:='plagiarists';end if;
  if win_side is not null then
   update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner=win_side,updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,case when win_side='authors' then 'Плагіаторів викрито. Автори й читачі перемогли!' else 'Плагіатори захопили антологію. Гру завершено.' end);
  else
   update public.esc_lit_mafia_rooms set phase='night',round_no=round_no+1,phase_ends_at=now()+make_interval(secs=>r.night_seconds),updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Починається тиха редакційна зміна. Учасники з ролями отримали нову дію.');
  end if;
 else raise exception 'phase cannot advance';
 end if;
end $$;

create or replace function public.esc_lit_mafia_leave(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare
 u uuid:=auth.uid();
 r public.esc_lit_mafia_rooms%rowtype;
 successor uuid;
 st text;
 alive_mafia integer; alive_others integer; win_side text;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found then raise exception 'room unavailable'; end if;
 select status into st from public.esc_lit_mafia_players where room_id=p_room and user_id=u for update;
 if st is null or st='left' then raise exception 'not in this room'; end if;

 if r.status='scheduled' and r.creator_id=u then
  select user_id into successor from public.esc_lit_mafia_players
   where room_id=p_room and user_id<>u and status='interested' order by joined_at limit 1;
  if successor is null then
   update public.esc_lit_mafia_rooms set status='cancelled',phase='finished',updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
    values(p_room,null,'Організатор залишив кімнату. Зустріч скасовано.');
  else
   update public.esc_lit_mafia_rooms set creator_id=successor,moderator_id=successor,updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
    values(p_room,null,'Організатор залишив кімнату. Організацію передано наступному учаснику.');
  end if;
 elsif r.status='scheduled' and r.moderator_id=u then
  successor:=r.creator_id;
  if successor=u or not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=successor and status='interested') then
   select user_id into successor from public.esc_lit_mafia_players
    where room_id=p_room and user_id<>u and status='interested' order by joined_at limit 1;
  end if;
  if successor is not null then
   update public.esc_lit_mafia_rooms set moderator_id=successor,updated_at=now() where id=p_room;
  end if;
 elsif r.status='playing' and (r.creator_id=u or r.moderator_id=u) then
  select user_id into successor from public.esc_lit_mafia_players
   where room_id=p_room and user_id<>u and status in ('playing','eliminated') order by joined_at limit 1;
  if r.creator_id=u and successor is not null then
   update public.esc_lit_mafia_rooms set creator_id=successor,moderator_id=successor,updated_at=now() where id=p_room;
  elsif r.moderator_id=u and successor is not null then
   update public.esc_lit_mafia_rooms set moderator_id=successor,updated_at=now() where id=p_room;
  end if;
 end if;

 update public.esc_lit_mafia_players set status='left',role=null where room_id=p_room and user_id=u;
 if r.status='playing' then
  select count(*) filter(where role in ('chief','plagiarist')),count(*) filter(where role not in ('chief','plagiarist')) into alive_mafia,alive_others from public.esc_lit_mafia_players where room_id=p_room and status='playing';
  if alive_mafia=0 and alive_others=0 then win_side:=null;
  elsif alive_mafia=0 then win_side:='authors';
  elsif alive_mafia>=alive_others then win_side:='plagiarists';
  end if;
  if alive_mafia=0 or alive_mafia>=alive_others then
   update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner=win_side,updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Після виходу учасника гру завершено за правилами кількості гравців.');
  end if;
 end if;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
  values(p_room,null,'Учасник залишив кімнату.');
end $$;

create or replace function public.esc_lit_mafia_tick()
returns integer language plpgsql security definer set search_path='' as $$
declare rid uuid; n integer:=0;
begin
 if session_user<>'postgres' then raise exception 'server only'; end if;
 for rid in select id from public.esc_lit_mafia_rooms where status='playing' and (phase_ends_at<=now() or game_ends_at<=now()) order by coalesce(game_ends_at,phase_ends_at),id limit 100 loop
  begin
   perform public.esc_lit_mafia_advance(rid);
   n:=n+1;
  exception when others then
   raise warning 'Mafia tick failed for room %: %',rid,SQLERRM;
  end;
 end loop;
 return n;
end $$;

revoke all on function public.esc_lit_mafia_set_settings(uuid,integer,integer,integer,integer,text,jsonb,jsonb),public.esc_lit_mafia_finish(uuid),public.esc_lit_mafia_tick() from public,anon,authenticated;
grant execute on function public.esc_lit_mafia_set_settings(uuid,integer,integer,integer,integer,text,jsonb,jsonb),public.esc_lit_mafia_finish(uuid) to authenticated;
select cron.schedule('esc-mafia-tick','* * * * *','select public.esc_lit_mafia_tick()');
