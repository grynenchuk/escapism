-- Resolve the parity victory immediately after the night phase.
begin;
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
revoke all on function public.esc_lit_mafia_advance(uuid) from public,anon;
grant execute on function public.esc_lit_mafia_advance(uuid) to authenticated;
commit;
