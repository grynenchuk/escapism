-- Record events only; private delivery and per-device filtering are implemented separately.
begin;
create or replace function public.esc_push_capture() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient_id uuid; actor_id uuid; category_name text; message_body text; dest text; event_id text;
begin
 if tg_table_name='esc_direct_messages' then
  recipient_id:=new.recipient; actor_id:=new.sender; category_name:='messages'; select left(coalesce(nullif(trim(p.alias),''),'Автор'),50) into message_body from public.esc_public_profiles p where p.user_id=new.sender; message_body:=left(coalesce(message_body,'Автор')||': '||regexp_replace(regexp_replace(new.body,':esc_(0[1-9]|[12][0-9]|30):','☺','g'),'[[:space:]]+',' ','g'),160); dest:='messages'; event_id:=new.id::text;
 elsif tg_table_name='esc_friendships' then
  category_name:='friends'; dest:='friends'; event_id:=new.id::text||':'||new.status;
  if tg_op='INSERT' and new.status='pending' then recipient_id:=new.addressee;actor_id:=new.requester;message_body:='Нове запрошення в друзі.';
  elsif tg_op='UPDATE' and new.status='accepted' and old.status is distinct from new.status then recipient_id:=new.requester;actor_id:=new.addressee;message_body:='Твоє запрошення в друзі прийняли.'; else return new; end if;
 elsif tg_table_name='esc_post_likes' then
  select user_id into recipient_id from public.esc_public_posts where id=new.post_id;
  actor_id:=new.user_id; category_name:='reactions';message_body:='Твій допис вподобали.';dest:='notifications';event_id:=new.post_id::text||':'||new.user_id::text||':'||new.created_at::text;
 elsif tg_table_name='esc_post_feedback' then
  select user_id into recipient_id from public.esc_public_posts where id=new.post_id;
  actor_id:=new.user_id;category_name:='reactions';message_body:='До твого допису залишили коментар.';dest:='notifications';event_id:=new.id::text;
 elsif tg_table_name='esc_contest_entries' then
  select owner_id into recipient_id from public.esc_community_contests where id=new.contest_id;
  actor_id:=new.user_id;category_name:='contests';message_body:='Новий учасник долучився до твого конкурсу.';dest:='contests';event_id:=new.contest_id::text||':'||new.user_id::text||':'||new.created_at::text;
 elsif tg_table_name='esc_contest_judge_invites' then
  if new.status<>'pending' or (tg_op='UPDATE' and old.status='pending') then return new; end if;
  recipient_id:=new.invitee;select owner_id into actor_id from public.esc_community_contests where id=new.contest_id;
  category_name:='invitations';message_body:='Тебе запрошують бути суддею конкурсу.';dest:='notifications';event_id:=new.id::text||':'||new.created_at::text;
 elsif tg_table_name='esc_duels' then
  if new.status<>'pending' then return new; end if;
  recipient_id:=new.opponent;actor_id:=new.challenger;category_name:='invitations';message_body:='Тебе викликали на поетичну дуель.';dest:='notifications';event_id:=new.id::text;
 elsif tg_table_name='esc_lit_invitations' then
  if new.status<>'pending' or (tg_op='UPDATE' and old.status='pending') then return new; end if;
  recipient_id:=new.invitee;select owner_id into actor_id from public.esc_literary_communities where id=new.community_id;
  category_name:='invitations';message_body:='Тебе запрошують до літературної спільноти.';dest:='notifications';event_id:=new.id::text||':'||new.created_at::text;
 else return new; end if;
 if recipient_id is not null and recipient_id is distinct from actor_id and exists(select 1 from public.esc_push_devices d where d.user_id=recipient_id) then
  insert into public.esc_push_queue(recipient,category,event_key,body,page) values(recipient_id,category_name,tg_table_name||':'||event_id,message_body,dest) on conflict(event_key) do nothing;
 end if;
 return new;
exception when others then
 -- Social actions must still work if delivery is temporarily unavailable.
 raise warning 'Escapism push enqueue failed: %',SQLERRM; return new;
end $$;
revoke all on function public.esc_push_capture() from public,anon,authenticated;
create trigger esc_push_message after insert on public.esc_direct_messages for each row execute function public.esc_push_capture();
create trigger esc_push_friend after insert or update of status on public.esc_friendships for each row execute function public.esc_push_capture();
create trigger esc_push_like after insert on public.esc_post_likes for each row execute function public.esc_push_capture();
create trigger esc_push_feedback after insert on public.esc_post_feedback for each row execute function public.esc_push_capture();
create trigger esc_push_entry after insert on public.esc_contest_entries for each row execute function public.esc_push_capture();
create trigger esc_push_judge after insert or update of status on public.esc_contest_judge_invites for each row execute function public.esc_push_capture();
create trigger esc_push_invite after insert or update of status on public.esc_lit_invitations for each row execute function public.esc_push_capture();
commit;
