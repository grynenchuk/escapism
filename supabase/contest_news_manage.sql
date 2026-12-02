begin;
create or replace function public.esc_contest_news_edit(p_news uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or char_length(trim(coalesce(p_body,''))) not between 1 and 4000 then raise exception 'invalid news'; end if;
 update public.esc_contest_news n set body=trim(p_body) where n.id=p_news and exists(select 1 from public.esc_community_contests c where c.id=n.contest_id and c.owner_id=auth.uid());
 if not found then raise exception 'news unavailable'; end if;
end$$;
create or replace function public.esc_contest_news_delete(p_news uuid) returns text language plpgsql security definer set search_path='' as $$
declare old_path text;
begin
 if auth.uid() is null then raise exception 'news unavailable'; end if;
 delete from public.esc_contest_news n where n.id=p_news and exists(select 1 from public.esc_community_contests c where c.id=n.contest_id and c.owner_id=auth.uid()) returning n.attachment_path into old_path;
 if not found then raise exception 'news unavailable'; end if;
 return old_path;
end$$;
revoke all on function public.esc_contest_news_edit(uuid,text),public.esc_contest_news_delete(uuid) from public,anon;
grant execute on function public.esc_contest_news_edit(uuid,text),public.esc_contest_news_delete(uuid) to authenticated;
commit;
