begin;
alter table public.esc_public_posts drop constraint if exists esc_public_posts_feedback_preference_check;
alter table public.esc_public_posts add constraint esc_public_posts_feedback_preference_check check(feedback_preference in ('none','critique','support','ideas'));
alter table public.esc_public_posts add column if not exists post_type text not null default 'general' check(post_type in ('poetry','prose','proposal','general','personal'));
create or replace function public.esc_post_edit(p_id uuid,p_body text,p_feedback text,p_type text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_body is null or char_length(p_body)>12000 or p_feedback not in ('none','critique','support','ideas') or p_type not in ('poetry','prose','proposal','general','personal') then raise exception 'invalid post'; end if;
 update public.esc_public_posts set body=p_body,feedback_preference=p_feedback,post_type=p_type where id=p_id and user_id=auth.uid() and (length(trim(p_body))>0 or image is not null or attachment_path is not null);
 if not found then raise exception 'post unavailable'; end if;
end$$;
create or replace function public.esc_contest_delete(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'not authenticated'; end if;
 delete from public.esc_community_contests where id=p_id and owner_id=auth.uid();
 if not found then raise exception 'contest unavailable'; end if;
end$$;
create or replace function public.esc_contest_unpublish_group(p_id uuid,p_group uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.esc_community_contests where id=p_id and owner_id=auth.uid() for update;
 if not found or p_group is null or not exists(select 1 from public.esc_contest_submissions where contest_id=p_id and publication_group=p_group and publication_mode<>'private') then raise exception 'group unavailable'; end if;
 if exists(select 1 from public.esc_community_contests c join public.esc_contest_match_winners w on w.contest_id=c.id join public.esc_contest_submissions prior on prior.id=w.submission_id join public.esc_contest_submissions later on later.contest_id=prior.contest_id and later.author_id=prior.author_id and later.round_no=prior.round_no+1 where c.id=p_id and c.round_format='knockout' and w.group_id=p_group) then raise exception 'advanced round locked'; end if;
 delete from public.esc_contest_match_winners where contest_id=p_id and group_id=p_group;
 update public.esc_contest_submissions set publication_mode='private',publication_group=null where contest_id=p_id and publication_group=p_group;
end$$;
revoke all on function public.esc_post_edit(uuid,text,text,text),public.esc_contest_delete(uuid),public.esc_contest_unpublish_group(uuid,uuid) from public,anon;
grant execute on function public.esc_post_edit(uuid,text,text,text),public.esc_contest_delete(uuid),public.esc_contest_unpublish_group(uuid,uuid) to authenticated;
commit;
