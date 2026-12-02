begin;
alter table public.esc_contest_submissions add column if not exists publication_pair integer check(publication_pair between 1 and 9999);
create or replace function public.esc_contest_publish_pair(
 p_id uuid,p_ids uuid[],p_round integer,p_pair integer,p_mode text
) returns void
language plpgsql security definer set search_path=''
as $$
declare
 round_format text;
 match_left uuid;
 match_right uuid;
 selected_count integer;
 selected_author_count integer;
 selected_authors uuid[];
begin
 select c.round_format into round_format
 from public.esc_community_contests c
 where c.id=p_id and c.owner_id=auth.uid() and c.workflow_stage<>'completed'
 for update;
 if not found or p_round is null or p_pair is not null and p_pair not between 1 and 9999
   or p_mode not in ('anonymous','named') then
  raise exception 'publication unavailable';
 end if;
 if coalesce(cardinality(p_ids),0)<>2 then
  raise exception 'select exactly two works';
 end if;
 select count(*),count(distinct s.author_id),array_agg(s.author_id order by s.author_id)
 into selected_count,selected_author_count,selected_authors
 from public.esc_contest_submissions s
 where s.id=any(p_ids) and s.contest_id=p_id and s.round_no=p_round and s.publication_mode='private';
 if selected_count<>2 or selected_author_count<>2 then
  raise exception 'select two unpublished works from different participants in the chosen round';
 end if;
 if round_format='knockout' then
  if p_pair is null then raise exception 'a bracket match is required'; end if;
  select m.left_id,m.right_id into match_left,match_right
  from public.esc_knockout_matches m
  where m.contest_id=p_id and m.round_no=p_round and m.slot=p_pair
  for update;
  if not found or match_left is null or match_right is null then
   raise exception 'bracket match is not ready';
  end if;
  if not (match_left=any(selected_authors)) or not (match_right=any(selected_authors)) then
   raise exception 'selected works do not belong to this bracket match';
  end if;
 end if;
 if p_pair is not null and exists(
  select 1 from public.esc_contest_submissions s
  where s.contest_id=p_id and s.round_no=p_round and s.publication_mode<>'private'
   and s.publication_pair=p_pair and not (s.id=any(p_ids))
 ) then raise exception 'pair number already used'; end if;
 perform public.esc_contest_publish_works(p_id,p_ids,p_mode);
 update public.esc_contest_submissions set publication_pair=p_pair
 where contest_id=p_id and id=any(p_ids);
end
$$;
create or replace function public.esc_contest_public_pair_numbers(p_id uuid) returns table(submission_id uuid,pair_no integer) language sql stable security definer set search_path='' as $$ select s.id,s.publication_pair from public.esc_contest_submissions s where auth.uid() is not null and s.contest_id=p_id and s.publication_mode<>'private' $$;
revoke all on function public.esc_contest_public_pair_numbers(uuid) from public,anon;
grant execute on function public.esc_contest_public_pair_numbers(uuid) to authenticated;
revoke all on function public.esc_contest_publish_pair(uuid,uuid[],integer,integer,text) from public,anon;
grant execute on function public.esc_contest_publish_pair(uuid,uuid[],integer,integer,text) to authenticated;
create or replace function public.esc_contest_edit_publication(p_id uuid,p_anchor uuid,p_original uuid[],p_selected uuid[],p_mode text) returns void language plpgsql security definer set search_path='' as $$
declare grp uuid; newgrp uuid; roundno int; pairno int; actual uuid[]; original_ids uuid[]; chosen uuid[]; membership_changed boolean;
begin
 perform 1 from public.esc_community_contests c where c.id=p_id and c.owner_id=auth.uid() and c.workflow_stage<>'completed' for update;
 if not found or p_mode not in ('anonymous','named') then raise exception 'publication unavailable'; end if;
 select s.publication_group,s.round_no,s.publication_pair into grp,roundno,pairno from public.esc_contest_submissions s where s.id=p_anchor and s.contest_id=p_id and s.publication_mode<>'private';
 if not found then raise exception 'publication unavailable'; end if;
 select coalesce(array_agg(s.id order by s.id),'{}'::uuid[]) into actual from public.esc_contest_submissions s where s.contest_id=p_id and s.publication_mode<>'private' and ((grp is null and s.id=p_anchor) or (grp is not null and s.publication_group=grp));
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into original_ids from unnest(coalesce(p_original,'{}'::uuid[])) x;
 select coalesce(array_agg(x order by x),'{}'::uuid[]) into chosen from unnest(coalesce(p_selected,'{}'::uuid[])) x;
 if actual<>original_ids or cardinality(chosen)>100 or cardinality(chosen)<>(select count(distinct x) from unnest(chosen) x) then raise exception 'publication changed'; end if;
 if (select count(*) from public.esc_contest_submissions s where s.contest_id=p_id and s.id=any(chosen) and s.round_no=roundno and (s.id=any(actual) or s.publication_mode='private'))<>cardinality(chosen) then raise exception 'invalid selection'; end if;
 membership_changed:=actual<>chosen;
 if membership_changed and grp is not null and exists(select 1 from public.esc_contest_match_winners w join public.esc_contest_submissions prior on prior.id=w.submission_id join public.esc_contest_submissions later on later.contest_id=prior.contest_id and later.author_id=prior.author_id and later.round_no=prior.round_no+1 join public.esc_community_contests c on c.id=prior.contest_id where w.group_id=grp and c.round_format='knockout') then raise exception 'advanced round locked'; end if;
 if membership_changed and grp is not null then delete from public.esc_contest_match_winners where group_id=grp and contest_id=p_id; end if;
 update public.esc_contest_submissions set publication_mode='private',publication_group=null,publication_pair=null where id=any(actual) and contest_id=p_id;
 newgrp:=case when cardinality(chosen)>1 then coalesce(grp,gen_random_uuid()) else null end;
 update public.esc_contest_submissions set publication_mode=p_mode,publication_group=newgrp,publication_pair=pairno where id=any(chosen) and contest_id=p_id;
end$$;
commit;
