-- Add a room-level switch for chat during active game phases.
alter table public.esc_lit_mafia_rooms add column if not exists chat_all_phases boolean not null default true;
drop function if exists public.esc_lit_mafia_set_settings(uuid,integer,integer,integer,integer,text,jsonb,jsonb);
create function public.esc_lit_mafia_set_settings(
 p_room uuid,p_night_seconds integer,p_discussion_seconds integer,p_voting_seconds integer,p_game_minutes integer,
 p_rules text,p_role_names jsonb,p_enabled_roles jsonb,p_chat_all_phases boolean)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k text; v jsonb;
begin
 if u is null then raise exception 'sign in required'; end if;
 if p_night_seconds not between 30 and 300 or p_discussion_seconds not between 30 and 600 or p_voting_seconds not between 30 and 300 or p_game_minutes not between 15 and 180 then raise exception 'invalid timing'; end if;
 if p_chat_all_phases is null then raise exception 'invalid chat setting'; end if;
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
  rules=trim(p_rules),chat_all_phases=p_chat_all_phases,role_names=r.role_names||p_role_names,enabled_roles=r.enabled_roles||p_enabled_roles,updated_at=now()
 where r.id=p_room and r.creator_id=u and r.status in ('scheduled','finished');
 if not found then raise exception 'settings unavailable'; end if;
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
 if st is null or st='left' or r.status='finished' or r.status='cancelled' or r.status='playing' and (st<>'playing' or not r.chat_all_phases and r.phase not in ('discussion','voting')) then raise exception 'chat unavailable'; end if;
 insert into public.esc_lit_mafia_messages(room_id,sender_id,body) values(p_room,u,trim(p_body));
end $$;

revoke all on function public.esc_lit_mafia_set_settings(uuid,integer,integer,integer,integer,text,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.esc_lit_mafia_set_settings(uuid,integer,integer,integer,integer,text,jsonb,jsonb,boolean) to authenticated;
revoke all on function public.esc_lit_mafia_send_message(uuid,text) from public,anon;
grant execute on function public.esc_lit_mafia_send_message(uuid,text) to authenticated;
