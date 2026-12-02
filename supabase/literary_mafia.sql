-- Secure room-based Literary Mafia. All room state changes go through authenticated RPCs.
begin;

create table if not exists public.esc_lit_mafia_rooms (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  moderator_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 100),
  scheduled_at timestamptz not null,
  max_players smallint not null default 10 check (max_players between 6 and 20),
  status text not null default 'scheduled' check (status in ('scheduled','playing','finished','cancelled')),
  phase text not null default 'lobby' check (phase in ('lobby','night','discussion','voting','finished')),
  round_no integer not null default 0 check (round_no>=0),
  phase_ends_at timestamptz,
  winner text check (winner is null or winner in ('authors','plagiarists')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists esc_lit_mafia_rooms_upcoming_idx on public.esc_lit_mafia_rooms(status,scheduled_at);

create table if not exists public.esc_lit_mafia_players (
  room_id uuid not null references public.esc_lit_mafia_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'interested' check (status in ('interested','playing','eliminated','left')),
  role text check (role is null or role in ('reader','plagiarist','chief','critic','proofreader','reviewer')),
  joined_at timestamptz not null default now(),
  primary key(room_id,user_id)
);
create index if not exists esc_lit_mafia_players_user_idx on public.esc_lit_mafia_players(user_id,room_id);

create table if not exists public.esc_lit_mafia_actions (
  room_id uuid not null references public.esc_lit_mafia_rooms(id) on delete cascade,
  round_no integer not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('attack','protect','investigate','block')),
  target_id uuid not null references auth.users(id) on delete cascade,
  result text,
  updated_at timestamptz not null default now(),
  primary key(room_id,round_no,actor_id)
);

create table if not exists public.esc_lit_mafia_votes (
  room_id uuid not null references public.esc_lit_mafia_rooms(id) on delete cascade,
  round_no integer not null,
  voter_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key(room_id,round_no,voter_id),
  check (voter_id<>target_id)
);

create table if not exists public.esc_lit_mafia_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.esc_lit_mafia_rooms(id) on delete cascade,
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check(char_length(trim(body)) between 1 and 600),
  created_at timestamptz not null default now()
);
create index if not exists esc_lit_mafia_messages_room_idx on public.esc_lit_mafia_messages(room_id,created_at desc);

alter table public.esc_lit_mafia_rooms enable row level security;
alter table public.esc_lit_mafia_players enable row level security;
alter table public.esc_lit_mafia_actions enable row level security;
alter table public.esc_lit_mafia_votes enable row level security;
alter table public.esc_lit_mafia_messages enable row level security;
revoke all on public.esc_lit_mafia_rooms,public.esc_lit_mafia_players,public.esc_lit_mafia_actions,public.esc_lit_mafia_votes,public.esc_lit_mafia_messages from public,anon,authenticated;
revoke all on sequence public.esc_lit_mafia_messages_id_seq from public,anon,authenticated;

create or replace function public.esc_lit_mafia_create(p_title text,p_scheduled_at timestamptz,p_max_players smallint default 10)
returns uuid language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); new_room uuid;
begin
 if u is null then raise exception 'sign in required'; end if;
 if p_title is null or char_length(trim(p_title)) not between 2 and 100 or p_scheduled_at is null or p_scheduled_at<now()+interval '10 minutes' or p_scheduled_at>now()+interval '30 days' or p_max_players not between 6 and 20 then raise exception 'invalid room settings'; end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'public profile required'; end if;
 insert into public.esc_lit_mafia_rooms(creator_id,moderator_id,title,scheduled_at,max_players) values(u,u,trim(p_title),p_scheduled_at,p_max_players) returning id into new_room;
 insert into public.esc_lit_mafia_players(room_id,user_id,status) values(new_room,u,'interested');
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(new_room,null,'Кімнату створено. Запрошуй гравців і повертайся до початку гри. Потрібно щонайменше 6 учасників.');
 return new_room;
end $$;

create or replace function public.esc_lit_mafia_list()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'sign in required'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.scheduled_at desc),'[]'::jsonb) into result from (
  select r.id,r.title,r.creator_id,coalesce(cp.alias,cp.name,'Автор') creator_alias,r.scheduled_at,r.max_players,r.status,r.phase,r.round_no,r.phase_ends_at,r.winner,r.created_at,
   (select count(*) from public.esc_lit_mafia_players p where p.room_id=r.id and p.status in ('interested','playing','eliminated'))::integer participant_count,
   (select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'alias',coalesce(pp.alias,pp.name,'Автор'),'status',p.status) order by p.joined_at),'[]'::jsonb) from public.esc_lit_mafia_players p join public.esc_public_profiles pp on pp.user_id=p.user_id and pp.is_public where p.room_id=r.id and p.status in ('interested','playing','eliminated')) players,
   exists(select 1 from public.esc_lit_mafia_players mine where mine.room_id=r.id and mine.user_id=u and mine.status in ('interested','playing','eliminated')) is_joined, (r.creator_id=u or r.moderator_id=u) is_moderator, r.creator_id=u is_creator
  from public.esc_lit_mafia_rooms r left join public.esc_public_profiles cp on cp.user_id=r.creator_id and cp.is_public
  where r.status in ('scheduled','playing') or (r.status in ('finished','cancelled') and (r.creator_id=u or exists(select 1 from public.esc_lit_mafia_players m where m.room_id=r.id and m.user_id=u) or r.created_at>now()-interval '7 days'))
  order by case when r.status in ('scheduled','playing') then 0 else 1 end,r.scheduled_at desc limit 100
 ) x;
 return result;
end $$;

create or replace function public.esc_lit_mafia_interest(p_room uuid,p_interested boolean)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; existing text; n integer;
begin
 if u is null then raise exception 'sign in required'; end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'public profile required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'scheduled' then raise exception 'room unavailable'; end if;
 select status into existing from public.esc_lit_mafia_players where room_id=p_room and user_id=u;
 if p_interested then
  if existing in ('interested','playing','eliminated') then return; end if;
  select count(*) into n from public.esc_lit_mafia_players where room_id=p_room and status in ('interested','playing','eliminated');
  if n>=r.max_players then raise exception 'room full'; end if;
  insert into public.esc_lit_mafia_players(room_id,user_id,status) values(p_room,u,'interested') on conflict(room_id,user_id) do update set status='interested',role=null,joined_at=now();
 else
  if u=r.creator_id then raise exception 'creator cannot leave'; end if;
  delete from public.esc_lit_mafia_players where room_id=p_room and user_id=u and status in ('interested','left');
 end if;
end $$;

create or replace function public.esc_lit_mafia_set_moderator(p_room uuid,p_user uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_user is null then raise exception 'sign in required'; end if;
 update public.esc_lit_mafia_rooms r set moderator_id=p_user,updated_at=now() where r.id=p_room and r.creator_id=u and r.status='scheduled' and exists(select 1 from public.esc_lit_mafia_players p where p.room_id=r.id and p.user_id=p_user and p.status='interested');
 if not found then raise exception 'moderator unavailable'; end if;
end $$;

create or replace function public.esc_lit_mafia_start(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; n integer; mafia_n integer; reviewer_n integer;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found then raise exception 'room unavailable'; end if;
 if r.status='playing' then return; end if;
 if r.status<>'scheduled' or (r.scheduled_at>now() and u not in (r.creator_id,r.moderator_id)) or u not in (r.creator_id,r.moderator_id) and not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=u and status='interested') then raise exception 'start not allowed'; end if;
 select count(*) into n from public.esc_lit_mafia_players where room_id=p_room and status='interested';
 if n<6 then raise exception 'need six players'; end if;
 if n>r.max_players then raise exception 'room full'; end if;
 mafia_n:=greatest(2,floor(n::numeric/3)::integer); reviewer_n:=case when n>=8 then 1 else 0 end;
 with ranked as (select user_id,row_number() over(order by random()) rn from public.esc_lit_mafia_players where room_id=p_room and status='interested')
 update public.esc_lit_mafia_players p set status='playing',role=case
  when x.rn=1 then 'chief'
  when x.rn<=mafia_n then 'plagiarist'
  when x.rn=mafia_n+1 then 'critic'
  when x.rn=mafia_n+2 then 'proofreader'
  when reviewer_n=1 and x.rn=mafia_n+3 then 'reviewer'
  else 'reader' end
 from ranked x where p.room_id=p_room and p.user_id=x.user_id;
 update public.esc_lit_mafia_rooms set status='playing',phase='night',round_no=1,phase_ends_at=now()+interval '90 seconds',updated_at=now() where id=p_room;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Гра почалася. Твою роль видно лише тобі в особистому блоці. Перша тиха редакційна зміна триватиме 90 секунд.');
end $$;

create or replace function public.esc_lit_mafia_action(p_room uuid,p_action text,p_target uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; my_role text; target_status text; allowed_action text;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'playing' or r.phase<>'night' or r.phase_ends_at<=now() then raise exception 'night phase closed'; end if;
 select role into my_role from public.esc_lit_mafia_players where room_id=p_room and user_id=u and status='playing';
 if my_role is null then raise exception 'not an active player'; end if;
 allowed_action:=case my_role when 'chief' then 'attack' when 'plagiarist' then 'attack' when 'proofreader' then 'protect' when 'critic' then 'investigate' when 'reviewer' then 'block' else null end;
 if p_action is distinct from allowed_action or p_target is null then raise exception 'action unavailable'; end if;
 select status into target_status from public.esc_lit_mafia_players where room_id=p_room and user_id=p_target;
 if target_status is distinct from 'playing' or (p_target=u and p_action<>'protect') or p_action='attack' and exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=p_target and role in ('chief','plagiarist')) then raise exception 'target unavailable'; end if;
 insert into public.esc_lit_mafia_actions(room_id,round_no,actor_id,action,target_id) values(p_room,r.round_no,u,p_action,p_target) on conflict(room_id,round_no,actor_id) do update set action=excluded.action,target_id=excluded.target_id,result=null,updated_at=now();
end $$;

create or replace function public.esc_lit_mafia_vote(p_room uuid,p_target uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; target_status text;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'playing' or r.phase<>'voting' or r.phase_ends_at<=now() then raise exception 'voting closed'; end if;
 if not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=u and status='playing') then raise exception 'not an active player'; end if;
 select status into target_status from public.esc_lit_mafia_players where room_id=p_room and user_id=p_target;
 if target_status is distinct from 'playing' or p_target=u then raise exception 'target unavailable'; end if;
 insert into public.esc_lit_mafia_votes(room_id,round_no,voter_id,target_id) values(p_room,r.round_no,u,p_target) on conflict(room_id,round_no,voter_id) do update set target_id=excluded.target_id,updated_at=now();
end $$;

create or replace function public.esc_lit_mafia_advance(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare r public.esc_lit_mafia_rooms%rowtype; attack_target uuid; protected_target uuid; blocked_target uuid; critic_target uuid; critic_id uuid; alive_mafia integer; alive_others integer; vote_target uuid; vote_top integer; vote_winners integer; win_side text;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room for update;
 if not found or r.status<>'playing' or r.phase_ends_at>now() then raise exception 'phase still running'; end if;
 if not exists(select 1 from public.esc_lit_mafia_players where room_id=p_room and user_id=auth.uid() and status in ('playing','eliminated')) then raise exception 'not in this game'; end if;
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
  if alive_mafia>=alive_others then
   update public.esc_lit_mafia_rooms set status='finished',phase='finished',phase_ends_at=null,winner='plagiarists',updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Плагіатори зрівнялися числом з авторами й захопили антологію. Гру завершено.');
  else
   update public.esc_lit_mafia_rooms set phase='discussion',phase_ends_at=now()+interval '2 minutes',updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Починається редколегія. Обговоріть підозри — у вас 2 хвилини.');
  end if;
 elsif r.phase='discussion' then
  update public.esc_lit_mafia_rooms set phase='voting',phase_ends_at=now()+interval '60 seconds',updated_at=now() where id=p_room;
  insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Відкрито голосування: обери одного учасника, якого варто виключити з антології. На голосування є 60 секунд.');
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
   update public.esc_lit_mafia_rooms set phase='night',round_no=round_no+1,phase_ends_at=now()+interval '90 seconds',updated_at=now() where id=p_room;
   insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Починається тиха редакційна зміна. Учасники з ролями отримали нову дію.');
  end if;
 else raise exception 'phase cannot advance';
 end if;
end $$;

create or replace function public.esc_lit_mafia_send_message(p_room uuid,p_body text)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; st text;
begin
 if u is null or p_body is null or char_length(trim(p_body)) not between 1 and 600 then raise exception 'invalid message'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room;
 if not found then raise exception 'room unavailable'; end if;
 select status into st from public.esc_lit_mafia_players where room_id=p_room and user_id=u;
 if st is null or st='left' or r.status='finished' or r.status='cancelled' or r.status='playing' and (st<>'playing' or r.phase not in ('discussion','voting')) then raise exception 'chat unavailable'; end if;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,u,trim(p_body));
end $$;

create or replace function public.esc_lit_mafia_cancel(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid();
begin
 update public.esc_lit_mafia_rooms set status='cancelled',phase='finished',updated_at=now() where id=p_room and status='scheduled' and u in (creator_id,moderator_id);
 if not found then raise exception 'room cannot be cancelled'; end if;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,null,'Організатор скасував цю зустріч.');
end $$;

create or replace function public.esc_lit_mafia_room(p_room uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare u uuid:=auth.uid(); r public.esc_lit_mafia_rooms%rowtype; me public.esc_lit_mafia_players%rowtype; result jsonb; allowed boolean;
begin
 if u is null then raise exception 'sign in required'; end if;
 select * into r from public.esc_lit_mafia_rooms where id=p_room;
 if not found then return null; end if;
 select * into me from public.esc_lit_mafia_players where room_id=p_room and user_id=u;
 allowed:=r.status in ('scheduled','cancelled') or me.user_id is not null;
 if not allowed then raise exception 'room private'; end if;
 select to_jsonb(r)||jsonb_build_object(
  'creator_alias',(select coalesce(p.alias,p.name,'Автор') from public.esc_public_profiles p where p.user_id=r.creator_id and p.is_public),
  'is_moderator',u in (r.creator_id,r.moderator_id),'is_creator',u=r.creator_id,
  'my_status',me.status,'my_role',case when r.status='playing' and me.status in ('playing','eliminated') then me.role else null end,
  'my_action',exists(select 1 from public.esc_lit_mafia_actions a where a.room_id=p_room and a.round_no=r.round_no and a.actor_id=u),
  'my_vote',exists(select 1 from public.esc_lit_mafia_votes v where v.room_id=p_room and v.round_no=r.round_no and v.voter_id=u),
  'my_result',(select a.result from public.esc_lit_mafia_actions a where a.room_id=p_room and a.round_no=r.round_no and a.actor_id=u and a.result is not null),
  'players',(select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'alias',coalesce(pr.alias,pr.name,'Автор'),'status',p.status) order by p.joined_at),'[]'::jsonb) from public.esc_lit_mafia_players p join public.esc_public_profiles pr on pr.user_id=p.user_id and pr.is_public where p.room_id=p_room and p.status in ('interested','playing','eliminated')),
  'messages',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'sender_id',m.sender_id,'sender_alias',case when m.sender_id is null then 'Літературна мафія' else coalesce(pr.alias,pr.name,'Автор') end,'body',m.body,'created_at',m.created_at) order by m.created_at),'[]'::jsonb) from (select * from public.esc_lit_mafia_messages where room_id=p_room order by created_at desc limit 100) m left join public.esc_public_profiles pr on pr.user_id=m.sender_id and pr.is_public)
 ) into result;
 return result;
end $$;

alter table public.esc_push_queue drop constraint if exists esc_push_queue_page_check;
alter table public.esc_push_queue add constraint esc_push_queue_page_check check(page in ('messages','friends','notifications','contests','home','mafia'));

-- The existing once-a-minute dispatcher creates reminders ten minutes before game time.
create or replace function public.esc_push_claim()
returns setof public.esc_push_queue language plpgsql security definer set search_path=''
as $$
begin
 insert into public.esc_push_queue(recipient,category,event_key,body,page)
 select p.user_id,'invitations','esc_lit_mafia_start:'||r.id::text||':'||p.user_id::text,left('Літературна мафія «'||r.title||'» почнеться за 10 хвилин.',160),'mafia'
 from public.esc_lit_mafia_rooms r join public.esc_lit_mafia_players p on p.room_id=r.id and p.status='interested'
 where r.status='scheduled' and r.scheduled_at<=now()+interval '10 minutes' and r.scheduled_at>now()+interval '8 minutes'
 on conflict(event_key) do nothing;
 update public.esc_push_queue q set delivered_at=now(),locked_until=null where q.delivered_at is null and q.category='messages' and q.event_key like 'esc_direct_messages:%' and exists(select 1 from public.esc_direct_messages m where q.event_key='esc_direct_messages:'||m.id::text and m.recipient=q.recipient and m.read_at is not null);
 update public.esc_push_queue q set delivered_at=now(),locked_until=null where q.delivered_at is null and q.category='friends' and q.event_key like 'esc_friendships:%:pending' and not exists(select 1 from public.esc_friendships f where q.event_key='esc_friendships:'||f.id::text||':pending' and f.addressee=q.recipient and f.status='pending');
 with candidates as (select q.id,row_number() over(partition by q.recipient,case when q.category='reactions' and q.event_key like 'esc_post_likes:%' then 'likes' when q.category='friends' and q.event_key like 'esc_friendships:%:pending' then 'friends-pending' when q.category='friends' and q.event_key like 'esc_friendships:%:accepted' then 'friends-accepted' else q.id::text end order by q.created_at desc,q.id desc) n from public.esc_push_queue q where q.delivered_at is null and q.attempts<8 and (q.locked_until is null or q.locked_until<now())) update public.esc_push_queue q set delivered_at=now(),locked_until=null from candidates c where q.id=c.id and c.n>1;
 update public.esc_push_queue q set body=case when q.category='reactions' then 'Твої дописи вподобали автори: '||(select count(distinct split_part(x.event_key,':',3)) from public.esc_push_queue x where x.recipient=q.recipient and x.event_key like 'esc_post_likes:%' and x.created_at>=now()-interval '24 hours')::text when q.event_key like '%:pending' then 'Нових запрошень у друзі: '||(select count(*) from public.esc_friendships f where f.addressee=q.recipient and f.status='pending')::text else 'Прийнятих запрошень у друзі за добу: '||(select count(distinct split_part(x.event_key,':',2)) from public.esc_push_queue x where x.recipient=q.recipient and x.event_key like 'esc_friendships:%:accepted' and x.created_at>=now()-interval '24 hours')::text end where q.delivered_at is null and (q.locked_until is null or q.locked_until<now()) and ((q.category='reactions' and q.event_key like 'esc_post_likes:%') or (q.category='friends' and q.event_key like 'esc_friendships:%'));
 return query update public.esc_push_queue q set locked_until=now()+interval '5 minutes',attempts=q.attempts+1 where q.id in (select x.id from public.esc_push_queue x where x.delivered_at is null and x.attempts<8 and (x.locked_until is null or x.locked_until<now()) order by x.created_at for update skip locked limit 30) returning q.*;
end $$;

revoke all on function public.esc_lit_mafia_create(text,timestamptz,smallint),public.esc_lit_mafia_list(),public.esc_lit_mafia_interest(uuid,boolean),public.esc_lit_mafia_set_moderator(uuid,uuid),public.esc_lit_mafia_start(uuid),public.esc_lit_mafia_action(uuid,text,uuid),public.esc_lit_mafia_vote(uuid,uuid),public.esc_lit_mafia_advance(uuid),public.esc_lit_mafia_send_message(uuid,text),public.esc_lit_mafia_cancel(uuid),public.esc_lit_mafia_room(uuid) from public,anon;
grant execute on function public.esc_lit_mafia_create(text,timestamptz,smallint),public.esc_lit_mafia_list(),public.esc_lit_mafia_interest(uuid,boolean),public.esc_lit_mafia_set_moderator(uuid,uuid),public.esc_lit_mafia_start(uuid),public.esc_lit_mafia_action(uuid,text,uuid),public.esc_lit_mafia_vote(uuid,uuid),public.esc_lit_mafia_advance(uuid),public.esc_lit_mafia_send_message(uuid,text),public.esc_lit_mafia_cancel(uuid),public.esc_lit_mafia_room(uuid) to authenticated;
revoke all on function public.esc_push_claim() from public,anon,authenticated;
grant execute on function public.esc_push_claim() to service_role;
commit;
