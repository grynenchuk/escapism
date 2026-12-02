-- Let players leave a room safely and let its moderator start a clean rematch.
create or replace function public.esc_lit_mafia_leave(p_room uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare
 u uuid:=auth.uid();
 r public.esc_lit_mafia_rooms%rowtype;
 successor uuid;
 st text;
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
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
  values(p_room,null,'Учасник залишив кімнату.');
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
 reviewer_n:=case when n>=8 then 1 else 0 end;
 with ranked as (
  select user_id,row_number() over(order by random()) rn
  from public.esc_lit_mafia_players where room_id=p_room and status in ('playing','eliminated')
 )
 update public.esc_lit_mafia_players p set status='playing',role=case
  when x.rn=1 then 'chief'
  when x.rn<=mafia_n then 'plagiarist'
  when x.rn=mafia_n+1 then 'critic'
  when x.rn=mafia_n+2 then 'proofreader'
  when reviewer_n=1 and x.rn=mafia_n+3 then 'reviewer'
  else 'reader' end
 from ranked x where p.room_id=p_room and p.user_id=x.user_id;
 update public.esc_lit_mafia_rooms set status='playing',phase='night',round_no=1,
  phase_ends_at=now()+interval '90 seconds',winner=null,updated_at=now() where id=p_room;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body)
  values(p_room,null,'Почалася нова гра. Ролі роздано наново; попередні дії та голоси очищено.');
end $$;

revoke all on function public.esc_lit_mafia_leave(uuid),public.esc_lit_mafia_restart(uuid) from public,anon;
grant execute on function public.esc_lit_mafia_leave(uuid),public.esc_lit_mafia_restart(uuid) to authenticated;
