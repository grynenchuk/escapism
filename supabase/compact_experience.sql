begin;
create or replace function public.esc_post_save_counts(p_ids uuid[]) returns table(post_id uuid,save_count bigint) language sql stable security definer set search_path='' as $$
 select p.id,(select count(*) from public.esc_post_saves s where s.post_id=p.id) from public.esc_public_posts p where auth.uid() is not null and p.id=any(coalesce(p_ids,'{}'::uuid[])) limit 100;
$$;
create or replace function public.esc_group_save_counts(p_ids uuid[]) returns table(post_id uuid,save_count bigint) language sql stable security definer set search_path='' as $$
 select p.id,(select count(*) from public.esc_group_post_saves s where s.post_id=p.id) from public.esc_lit_group_posts p where auth.uid() is not null and p.id=any(coalesce(p_ids,'{}'::uuid[])) limit 100;
$$;
create or replace function public.esc_managed_lit_groups() returns table(id uuid) language sql stable security definer set search_path='' as $$
 select g.id from public.esc_literary_communities g where g.owner_id=auth.uid() or exists(select 1 from public.esc_group_moderators m where m.community_id=g.id and m.user_id=auth.uid());
$$;
revoke all on function public.esc_post_save_counts(uuid[]),public.esc_group_save_counts(uuid[]),public.esc_managed_lit_groups() from public,anon;
grant execute on function public.esc_post_save_counts(uuid[]),public.esc_group_save_counts(uuid[]),public.esc_managed_lit_groups() to authenticated;
create or replace function public.esc_push_reply_capture() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient_id uuid; actor_name text;
begin
 select coalesce(parent.user_id,f.user_id) into recipient_id from public.esc_post_feedback f left join public.esc_feedback_replies parent on parent.id=new.reply_to_id and parent.feedback_id=f.id where f.id=new.feedback_id;
 if recipient_id is not null and recipient_id<>new.user_id and exists(select 1 from public.esc_push_devices d where d.user_id=recipient_id) then
  select left(coalesce(nullif(trim(alias),''),'Автор'),50) into actor_name from public.esc_public_profiles where user_id=new.user_id and is_public;
  insert into public.esc_push_queue(recipient,category,event_key,body,page) values(recipient_id,'reactions','esc_feedback_replies:'||new.id::text,coalesce(actor_name,'Автор')||' відповів на твій коментар.','notifications') on conflict(event_key) do nothing;
 end if;return new;
exception when others then raise warning 'Escapism reply push enqueue failed: %',SQLERRM;return new;
end $$;
drop trigger if exists esc_push_feedback_reply on public.esc_feedback_replies;
create trigger esc_push_feedback_reply after insert on public.esc_feedback_replies for each row execute function public.esc_push_reply_capture();
commit;
