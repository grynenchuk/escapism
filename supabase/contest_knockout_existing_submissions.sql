begin;
CREATE OR REPLACE FUNCTION public.esc_contest_knockout_start_reviewed(p_id uuid, p_players uuid[], p_topics text[], p_deadlines timestamp with time zone[], p_reviewed uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.esc_community_contests%rowtype; i integer; recipient_id uuid; opponent_id uuid; opponent_name text;
begin
 select * into c from public.esc_community_contests where id=p_id and owner_id=auth.uid() for update;
 if not found then raise exception 'not organizer'; end if;
 if exists(select 1 from public.esc_knockout_rounds where contest_id=p_id) then return; end if;
 if c.round_format<>'knockout' or c.capacity<>8 or c.rounds<>3 or c.workflow_stage<>'accepting'
    or exists(select 1 from public.esc_spark_contest_funds where contest_id=p_id and state<>'open') then raise exception 'contest unavailable'; end if;
 if cardinality(p_players) is distinct from 8 or (select count(distinct x) from unnest(p_players) x)<>8
    or (select count(*) from public.esc_contest_entries where contest_id=p_id)<>8
    or (select count(*) from public.esc_contest_entries e join public.esc_public_profiles p on p.user_id=e.user_id and p.is_public
        where e.contest_id=p_id and e.user_id=any(p_players)
        and not exists(select 1 from public.esc_contest_judges j where j.contest_id=p_id and j.judge_id=e.user_id))<>8
 then raise exception 'eight eligible paired participants required'; end if;
 if cardinality(p_topics) is distinct from 3 or cardinality(p_deadlines) is distinct from 3
   or exists(select 1 from unnest(p_topics) t where t is null or char_length(btrim(t)) not between 1 and 250)
   or exists(select 1 from unnest(p_deadlines) d where d is null or not isfinite(d))
   or not (now()<p_deadlines[1] and p_deadlines[1]<p_deadlines[2] and p_deadlines[2]<p_deadlines[3])
 then raise exception 'topics and increasing future deadlines required'; end if;

 -- Preserve every accepted submission; match it by its existing author ID.
 if exists(select 1 from public.esc_contest_submissions s where s.contest_id=p_id
   and (s.round_no is distinct from 1 or s.publication_group is not null or (s.author_id=any(p_players)) is distinct from true))
 then raise exception 'unmatched or already grouped submission'; end if;
 if (select coalesce(array_agg(id order by id),'{}'::uuid[]) from public.esc_contest_submissions where contest_id=p_id)
    is distinct from (select coalesce(array_agg(x order by x),'{}'::uuid[]) from unnest(p_reviewed) x)
 then raise exception 'submission review is stale'; end if;

 for i in 1..3 loop
  insert into public.esc_knockout_rounds values(p_id,i,btrim(p_topics[i]),p_deadlines[i]);
  insert into public.esc_knockout_matches(contest_id,round_no,slot)
  select p_id,i,s from generate_series(1,8/(2^i)::integer) s;
 end loop;
 update public.esc_knockout_matches
 set left_id=p_players[slot*2-1],right_id=p_players[slot*2]
 where contest_id=p_id and round_no=1;
 update public.esc_community_contests
 set explicit_knockout_start=true,round_topics=to_jsonb(p_topics),topic=btrim(p_topics[1]),submissions_close_at=p_deadlines[3]
 where id=p_id;

 for i in 1..8 loop
  recipient_id:=p_players[i];
  opponent_id:=p_players[case when i%2=0 then i-1 else i+1 end];
  select coalesce(nullif(alias,''),'Учасник') into opponent_name
  from public.esc_public_profiles where user_id=opponent_id;
  insert into public.esc_knockout_notices(contest_id,recipient,opponent,contest_title,topic,deadline)
  values(p_id,recipient_id,coalesce(opponent_name,'Учасник'),c.title,btrim(p_topics[1]),p_deadlines[1]);
  insert into public.esc_push_queue(recipient,category,event_key,body,page,contest_destination)
  select recipient_id,'contests','knockout-start:'||p_id||':'||recipient_id,
    left(c.title||' · '||coalesce(opponent_name,'Учасник')||' · '||btrim(p_topics[1]),160),'contests',
    jsonb_build_object('id',p_id,'round',1,'title',c.title,'opponent',opponent_name,'topic',btrim(p_topics[1]),
      'deadline',to_char(p_deadlines[1] at time zone 'Europe/Kyiv','DD.MM.YYYY HH24:MI')||' (Київ)')
  where coalesce((select contests from public.esc_push_preferences where user_id=recipient_id),true)
   and exists(select 1 from public.esc_push_devices where user_id=recipient_id)
  on conflict(event_key) do nothing;
 end loop;
end $function$;
CREATE OR REPLACE FUNCTION public.esc_contest_knockout_winner(p_id uuid, p_round integer, p_slot integer, p_winner uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.esc_knockout_matches%rowtype; due timestamptz;
begin
 perform 1 from public.esc_community_contests where id=p_id and owner_id=auth.uid() and workflow_stage='accepting' for update;
 if not found then raise exception 'not organizer or contest closed'; end if;
 select * into m from public.esc_knockout_matches where contest_id=p_id and round_no=p_round and slot=p_slot for update;
 if not found or m.winner_id is not null or m.left_id is null or m.right_id is null or p_winner is null or p_winner not in(m.left_id,m.right_id)
 then raise exception 'match unavailable'; end if;
 select deadline into due from public.esc_knockout_rounds where contest_id=p_id and round_no=p_round;
 if not exists(select 1 from public.esc_contest_submissions where contest_id=p_id and round_no=p_round and author_id=p_winner)
 or (due>now() and (select count(*) from public.esc_contest_submissions where contest_id=p_id and round_no=p_round and author_id in(m.left_id,m.right_id))<>2)
 then raise exception 'wait for both works or deadline'; end if;
 update public.esc_knockout_matches set winner_id=p_winner where contest_id=p_id and round_no=p_round and slot=p_slot;
 if p_round=3 then
  -- Existing escrow is settled only by the separate, explicit finish action.
  update public.esc_community_contests set workflow_stage='completed',results_published_at=now()
  where id=p_id and not exists(select 1 from public.esc_spark_contest_funds where contest_id=p_id);
 elsif p_slot%2=1 then
  update public.esc_knockout_matches set left_id=p_winner where contest_id=p_id and round_no=p_round+1 and slot=(p_slot+1)/2;
 else
  update public.esc_knockout_matches set right_id=p_winner where contest_id=p_id and round_no=p_round+1 and slot=p_slot/2;
 end if;
end $function$;
CREATE OR REPLACE FUNCTION public.esc_knockout_guard_contest()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from public.esc_knockout_rounds where contest_id=old.id) then
  if (new.capacity,new.rounds,new.round_format,new.explicit_knockout_start) is distinct from
     (old.capacity,old.rounds,old.round_format,true) then raise exception 'bracket structure locked'; end if;
  if new.workflow_stage is distinct from old.workflow_stage and
    (new.workflow_stage<>'completed' or not exists(select 1 from public.esc_knockout_matches where contest_id=old.id and round_no=3 and winner_id is not null))
  then raise exception 'finish the final first'; end if;
  if new.workflow_stage='completed' and old.workflow_stage<>'completed' and exists(
   select 1 from public.esc_spark_contest_funds f where f.contest_id=old.id
    and (f.state<>'paid' or f.winner is distinct from (select m.winner_id from public.esc_knockout_matches m where m.contest_id=old.id and m.round_no=3 and m.slot=1))
  ) then raise exception 'explicit prize settlement required'; end if;
 end if;
 return new;
end $function$;

create function public.esc_contest_knockout_has_fund(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.esc_spark_contest_funds where contest_id=p_id)
$$;

create function public.esc_contest_knockout_finish(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; f public.esc_spark_contest_funds%rowtype; finalist uuid;
begin
 select * into c from public.esc_community_contests where id=p_id and owner_id=auth.uid() for update;
 if not found then raise exception 'not organizer'; end if;
 select winner_id into finalist from public.esc_knockout_matches where contest_id=p_id and round_no=3 and slot=1;
 if finalist is null or not exists(select 1 from public.esc_contest_entries where contest_id=p_id and user_id=finalist) then
  raise exception 'final winner unavailable';
 end if;
 if c.workflow_stage='completed' then return; end if;
 if c.workflow_stage<>'accepting' then raise exception 'contest unavailable'; end if;
 select * into f from public.esc_spark_contest_funds where contest_id=p_id for update;
 if not found or f.state<>'open' then raise exception 'prize fund unavailable'; end if;
 perform public.esc_contest_spark_close(p_id,finalist);
 update public.esc_community_contests set workflow_stage='completed',results_published_at=now() where id=p_id;
end $$;

revoke all on function public.esc_contest_knockout_start_reviewed(uuid,uuid[],text[],timestamptz[],uuid[]),public.esc_contest_knockout_has_fund(uuid),public.esc_contest_knockout_finish(uuid) from public,anon,authenticated;
grant execute on function public.esc_contest_knockout_start_reviewed(uuid,uuid[],text[],timestamptz[],uuid[]),public.esc_contest_knockout_has_fund(uuid),public.esc_contest_knockout_finish(uuid) to authenticated;
commit;

