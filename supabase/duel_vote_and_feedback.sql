begin;
create or replace function public.esc_duel_vote(p_duel uuid,p_choice uuid) returns void language plpgsql security definer set search_path='' as $$
declare d public.esc_duels%rowtype;u uuid:=auth.uid();
begin
 select * into d from public.esc_duels where id=p_duel for update;
 if u is null or not found or d.status<>'active' or d.ends_at is null or d.ends_at<=now() or u in(d.challenger,d.opponent) then raise exception 'vote unavailable'; end if;
 if p_choice is null then
  delete from public.esc_duel_votes where duel_id=p_duel and voter=u;
 else
  if p_choice not in(d.challenger,d.opponent) or not exists(select 1 from public.esc_public_profiles where user_id=d.challenger and is_public) or not exists(select 1 from public.esc_public_profiles where user_id=d.opponent and is_public) or not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'vote unavailable'; end if;
  insert into public.esc_duel_votes(duel_id,voter,choice) values(p_duel,u,p_choice) on conflict(duel_id,voter) do update set choice=excluded.choice;
 end if;
end $$;
revoke all on function public.esc_duel_vote(uuid,uuid) from public,anon;
grant execute on function public.esc_duel_vote(uuid,uuid) to authenticated;
alter table public.esc_public_posts drop constraint if exists esc_public_posts_feedback_preference_check;
alter table public.esc_public_posts add constraint esc_public_posts_feedback_preference_check check(feedback_preference in ('none','critique','support','ideas','inspiration'));
create or replace function public.esc_post_edit(p_id uuid,p_body text,p_feedback text,p_type text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_body is null or char_length(p_body)>12000 or p_feedback not in ('none','critique','support','ideas','inspiration') or p_type not in ('poetry','prose','proposal','general','personal') then raise exception 'invalid post'; end if;
 update public.esc_public_posts set body=p_body,feedback_preference=p_feedback,post_type=p_type where id=p_id and user_id=auth.uid() and (length(trim(p_body))>0 or image is not null or attachment_path is not null);
 if not found then raise exception 'post unavailable'; end if;
end $$;
revoke all on function public.esc_post_edit(uuid,text,text,text) from public,anon;
grant execute on function public.esc_post_edit(uuid,text,text,text) to authenticated;
commit;
