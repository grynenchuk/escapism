begin;

create or replace function public.esc_contest_knockout_resolve_expired(p_id uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare m public.esc_knockout_matches%rowtype; g record; winner uuid; resolved integer:=0;
begin
 if auth.uid() is not null and not exists(select 1 from public.esc_community_contests c where c.id=p_id)
 then raise exception 'contest unavailable'; end if;
 for m in
  select km.* from public.esc_knockout_matches km join public.esc_community_contests c on c.id=km.contest_id
  where km.contest_id=p_id and km.winner_id is null and km.left_id is not null and km.right_id is not null and c.round_format='knockout'
  order by km.round_no,km.slot for update of km skip locked
 loop
  select s.publication_group,count(distinct s.id) work_count,
   count(distinct s.author_id) filter(where s.author_id=m.left_id) left_authors,
   count(distinct s.author_id) filter(where s.author_id=m.right_id) right_authors,
   count(distinct v.voter_id) filter(where s.author_id=m.left_id) left_votes,
   count(distinct v.voter_id) filter(where s.author_id=m.right_id) right_votes
  into g from public.esc_contest_submissions s
  left join public.esc_contest_duel_votes v on v.publication_group=s.publication_group and v.submission_id=s.id
  where s.contest_id=p_id and s.round_no=m.round_no and s.author_id in(m.left_id,m.right_id)
   and s.publication_group is not null and s.publication_pair is not null
  group by s.publication_group
  having count(distinct s.id)=2 and
   count(distinct s.author_id) filter(where s.author_id=m.left_id)=1 and
   count(distinct s.author_id) filter(where s.author_id=m.right_id)=1 and
   max(s.duel_published_at)<=now()-interval '24 hours'
  order by max(s.duel_published_at) desc limit 1;
  if not found or g.left_votes=g.right_votes then continue; end if;
  winner:=case when g.left_votes>g.right_votes then m.left_id else m.right_id end;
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
   update public.esc_knockout_matches set left_id=winner where contest_id=p_id and round_no=m.round_no+1 and slot=(m.slot+1)/2;
  else
   update public.esc_knockout_matches set right_id=winner where contest_id=p_id and round_no=m.round_no+1 and slot=m.slot/2;
  end if;
  resolved:=resolved+1;
 end loop;
 return resolved;
end $$;

revoke all on function public.esc_contest_knockout_resolve_expired(uuid) from public,anon;
grant execute on function public.esc_contest_knockout_resolve_expired(uuid) to authenticated;

commit;
