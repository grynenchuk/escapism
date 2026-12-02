-- Keep the ten-minute reminder reliable with a two-minute pickup window for the once-a-minute dispatcher.
begin;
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
revoke all on function public.esc_push_claim() from public,anon,authenticated;
grant execute on function public.esc_push_claim() to service_role;
commit;
