begin;

alter table public.esc_shared_chat
  add column if not exists edited_at timestamptz;

create or replace function public.esc_shared_chat_edit(p_id uuid, p_body text)
returns public.esc_shared_chat
language plpgsql
security definer
set search_path = ''
as $$
declare updated public.esc_shared_chat%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 1500 then
    raise exception 'message must contain 1 to 1500 characters';
  end if;
  update public.esc_shared_chat
  set body = btrim(p_body), edited_at = now()
  where id = p_id and author_id = auth.uid()
  returning * into updated;
  if not found then raise exception 'message unavailable'; end if;
  return updated;
end
$$;

create or replace function public.esc_shared_chat_delete(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare removed_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  delete from public.esc_shared_chat
  where id = p_id and author_id = auth.uid()
  returning id into removed_id;
  if not found then raise exception 'message unavailable'; end if;
  return true;
end
$$;

revoke all on function public.esc_shared_chat_edit(uuid,text), public.esc_shared_chat_delete(uuid) from public, anon;
grant execute on function public.esc_shared_chat_edit(uuid,text), public.esc_shared_chat_delete(uuid) to authenticated;

create or replace function public.esc_contest_public_works_v2(p_id uuid)
returns table(id uuid,title text,body text,author_id uuid,author_alias text,publication_group uuid,publication_mode text,place bigint,score numeric,round_no integer,topic_snapshot text,likes bigint,liked boolean,match_winner boolean)
language sql stable security definer set search_path = '' as $$
  select s.id,s.title,s.body,
    case when s.publication_mode='named' and p.is_public then s.author_id else null end,
    case when s.publication_mode='named' and p.is_public then p.alias else null end,
    s.publication_group,s.publication_mode,
    case when c.workflow_stage='completed' then r.place else null end,
    case when c.workflow_stage='completed' then r.score else null end,
    s.round_no,s.topic_snapshot,
    case when c.round_format='knockout' and s.publication_pair is not null and s.publication_group is not null
      then (select count(*) from public.esc_contest_duel_votes v where v.publication_group=s.publication_group and v.submission_id=s.id)
      else (select count(*) from public.esc_contest_work_likes l where l.submission_id=s.id) end,
    case when c.round_format='knockout' and s.publication_pair is not null and s.publication_group is not null
      then exists(select 1 from public.esc_contest_duel_votes v where v.publication_group=s.publication_group and v.submission_id=s.id and v.voter_id=auth.uid())
      else exists(select 1 from public.esc_contest_work_likes l where l.submission_id=s.id and l.user_id=auth.uid()) end,
    exists(select 1 from public.esc_contest_match_winners m where m.group_id=s.publication_group and m.submission_id=s.id)
  from public.esc_contest_submissions s
  join public.esc_community_contests c on c.id=s.contest_id
  join public.esc_public_profiles p on p.user_id=s.author_id
  left join public.esc_contest_results r on r.submission_id=s.id
  where auth.uid() is not null and s.contest_id=p_id and s.publication_mode<>'private'
  order by s.round_no,s.publication_group nulls last,s.updated_at
$$;

create or replace function public.esc_contest_knockout_resolve_expired(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.esc_knockout_matches%rowtype;
  g record;
  winner uuid;
  resolved integer := 0;
begin
  if auth.uid() is not null and not exists (
    select 1 from public.esc_community_contests c where c.id=p_id and
      (c.owner_id=auth.uid() or exists(select 1 from public.esc_contest_entries e where e.contest_id=c.id and e.user_id=auth.uid()))
  ) then raise exception 'contest access required'; end if;

  for m in
    select km.* from public.esc_knockout_matches km
    join public.esc_community_contests c on c.id=km.contest_id
    where km.contest_id=p_id and km.winner_id is null and km.left_id is not null and km.right_id is not null
      and c.round_format='knockout'
    order by km.round_no,km.slot
    for update of km skip locked
  loop
    select s.publication_group,
      count(distinct s.id) as work_count,
      count(distinct s.author_id) filter(where s.author_id=m.left_id) as left_authors,
      count(distinct s.author_id) filter(where s.author_id=m.right_id) as right_authors,
      count(distinct v.voter_id) filter(where s.author_id=m.left_id) as left_votes,
      count(distinct v.voter_id) filter(where s.author_id=m.right_id) as right_votes
    into g
    from public.esc_contest_submissions s
    left join public.esc_contest_duel_votes v on v.publication_group=s.publication_group and v.submission_id=s.id
    where s.contest_id=p_id and s.round_no=m.round_no
      and s.author_id in(m.left_id,m.right_id)
      and s.publication_group is not null and s.publication_pair is not null
    group by s.publication_group
    having count(distinct s.id)=2
      and count(distinct s.author_id) filter(where s.author_id=m.left_id)=1
      and count(distinct s.author_id) filter(where s.author_id=m.right_id)=1
      and max(s.duel_published_at)<=now()-interval '24 hours'
    order by max(s.duel_published_at) desc
    limit 1;

    if not found or g.left_votes=g.right_votes then continue; end if;
    winner := case when g.left_votes>g.right_votes then m.left_id else m.right_id end;
    update public.esc_knockout_matches set winner_id=winner
      where contest_id=p_id and round_no=m.round_no and slot=m.slot and winner_id is null;
    if not found then continue; end if;
    insert into public.esc_contest_match_winners(group_id,contest_id,submission_id)
    select g.publication_group,p_id,s.id from public.esc_contest_submissions s
    where s.publication_group=g.publication_group and s.author_id=winner
    on conflict(group_id) do update set contest_id=excluded.contest_id,submission_id=excluded.submission_id;
    if m.round_no=3 then
      update public.esc_community_contests set workflow_stage='completed',results_published_at=now()
      where id=p_id and not exists(select 1 from public.esc_spark_contest_funds f where f.contest_id=p_id);
    elsif m.slot%2=1 then
      update public.esc_knockout_matches set left_id=winner
      where contest_id=p_id and round_no=m.round_no+1 and slot=(m.slot+1)/2;
    else
      update public.esc_knockout_matches set right_id=winner
      where contest_id=p_id and round_no=m.round_no+1 and slot=m.slot/2;
    end if;
    resolved := resolved+1;
  end loop;
  return resolved;
end
$$;

revoke all on function public.esc_contest_knockout_resolve_expired(uuid) from public,anon;
grant execute on function public.esc_contest_knockout_resolve_expired(uuid) to authenticated;

-- Resolve already-finished, unambiguous pairs in the existing official contest.
select public.esc_contest_knockout_resolve_expired('9bb3654d-2ab3-407f-be67-40e8a87271b7'::uuid);

commit;
