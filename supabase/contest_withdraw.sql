begin;
create or replace function public.esc_contest_join(p_contest uuid,p_join boolean) returns void language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; u uuid:=auth.uid();
begin
 if u is null or p_join is null then raise exception 'authentication required'; end if;
 select * into c from public.esc_community_contests where id=p_contest for update;
 if not found then raise exception 'contest not found'; end if;
 if p_join then
  if c.workflow_stage<>'accepting' or (c.submissions_close_at is not null and c.submissions_close_at<=now()) then raise exception 'registration closed'; end if;
  if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) or exists(select 1 from public.esc_contest_judges where contest_id=p_contest and judge_id=u) then raise exception 'profile unavailable or judge'; end if;
  if (select count(*) from public.esc_contest_entries where contest_id=p_contest)>=c.capacity and not exists(select 1 from public.esc_contest_entries where contest_id=p_contest and user_id=u) then raise exception 'contest full'; end if;
  insert into public.esc_contest_entries(contest_id,user_id) values(p_contest,u) on conflict do nothing;
 else
  delete from public.esc_contest_entries where contest_id=p_contest and user_id=u;
 end if;
end$$;
revoke all on function public.esc_contest_join(uuid,boolean) from public,anon;
grant execute on function public.esc_contest_join(uuid,boolean) to authenticated;
commit;
