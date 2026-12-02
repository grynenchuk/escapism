-- Keep each published knockout pair aligned with its actual bracket match.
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
revoke all on function public.esc_contest_publish_pair(uuid,uuid[],integer,integer,text) from public,anon;
grant execute on function public.esc_contest_publish_pair(uuid,uuid[],integer,integer,text) to authenticated;
