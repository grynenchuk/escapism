begin;
alter table public.esc_community_contests add column explicit_knockout_start boolean;
alter table public.esc_community_contests alter column explicit_knockout_start set default true;
alter table public.esc_push_queue add column contest_destination jsonb;

create table public.esc_knockout_rounds(
 contest_id uuid references public.esc_community_contests on delete cascade,
 round_no integer check(round_no between 1 and 3),
 topic text not null check(char_length(topic) between 1 and 250),
 deadline timestamptz not null,
 primary key(contest_id,round_no)
);
create table public.esc_knockout_matches(
 contest_id uuid,
 round_no integer,
 slot integer check(slot between 1 and 4),
 left_id uuid references auth.users on delete set null,
 right_id uuid references auth.users on delete set null,
 winner_id uuid references auth.users on delete set null,
 primary key(contest_id,round_no,slot),
 foreign key(contest_id,round_no) references public.esc_knockout_rounds on delete cascade
);
create table public.esc_knockout_notices(
 contest_id uuid references public.esc_community_contests on delete cascade,
 recipient uuid references auth.users on delete cascade,
 opponent text not null,
 contest_title text not null,
 topic text not null,
 deadline timestamptz not null,
 created_at timestamptz not null default now(),
 primary key(contest_id,recipient)
);
alter table public.esc_knockout_rounds enable row level security;
alter table public.esc_knockout_matches enable row level security;
alter table public.esc_knockout_notices enable row level security;
revoke all on public.esc_knockout_rounds,public.esc_knockout_matches,public.esc_knockout_notices from public,anon,authenticated;
grant select on public.esc_knockout_rounds,public.esc_knockout_matches,public.esc_knockout_notices to authenticated;
create policy knockout_rounds_read on public.esc_knockout_rounds for select to authenticated using (true);
create policy knockout_matches_read on public.esc_knockout_matches for select to authenticated using (true);
create policy knockout_notices_owner on public.esc_knockout_notices for select to authenticated using (recipient=(select auth.uid()));

create function public.esc_contest_knockout_start(p_id uuid,p_players uuid[],p_topics text[],p_deadlines timestamptz[])
returns void language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; i integer; recipient_id uuid; opponent_id uuid; opponent_name text;
begin
 select * into c from public.esc_community_contests where id=p_id and owner_id=auth.uid() for update;
 if not found then raise exception 'not organizer'; end if;
 if exists(select 1 from public.esc_knockout_rounds where contest_id=p_id) then return; end if;
 if c.round_format<>'knockout' or c.capacity<>8 or c.rounds<>3 or c.workflow_stage<>'accepting'
    or exists(select 1 from public.esc_contest_submissions where contest_id=p_id)
    or exists(select 1 from public.esc_spark_contest_funds where contest_id=p_id) then raise exception 'contest unavailable'; end if;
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
end $$;

create function public.esc_knockout_guard_entry()
returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid:=case when tg_op='DELETE' then old.contest_id else new.contest_id end;
begin
 perform 1 from public.esc_community_contests where id=cid for update;
 if auth.uid() is not null and exists(select 1 from public.esc_knockout_rounds where contest_id=cid)
 then raise exception 'bracket locked'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger esc_knockout_guard_entry before insert or delete on public.esc_contest_entries
for each row execute function public.esc_knockout_guard_entry();

create function public.esc_knockout_guard_submission()
returns trigger language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; due timestamptz;
begin
 if tg_op='UPDATE' then
  if (old.title,old.body,old.topic_snapshot) is not distinct from (new.title,new.body,new.topic_snapshot) then return new; end if;
 end if;
 select * into c from public.esc_community_contests where id=new.contest_id;
 if c.explicit_knockout_start is distinct from true or c.round_format<>'knockout' or c.capacity<>8 or c.rounds<>3 then return new; end if;
 select deadline into due from public.esc_knockout_rounds where contest_id=new.contest_id and round_no=new.round_no;
 if due is null or due<=now() or c.workflow_stage<>'accepting' or not exists(
  select 1 from public.esc_knockout_matches
   where contest_id=new.contest_id and round_no=new.round_no and winner_id is null and left_id is not null and right_id is not null
     and new.author_id in (left_id,right_id)
 ) then raise exception 'round unavailable'; end if;
 return new;
end $$;
create trigger esc_knockout_guard_submission before insert or update of title,body,topic_snapshot on public.esc_contest_submissions
for each row execute function public.esc_knockout_guard_submission();

create function public.esc_contest_knockout_submit(p_id uuid,p_round integer,p_title text,p_body text)
returns void language plpgsql security definer set search_path='' as $$
declare subject text;
begin
 if auth.uid() is null or p_title is null or p_body is null or char_length(btrim(p_title)) not between 1 and 200 or char_length(btrim(p_body)) not between 1 and 20000
 then raise exception 'invalid work'; end if;
 perform 1 from public.esc_community_contests where id=p_id for update;
 select topic into subject from public.esc_knockout_rounds where contest_id=p_id and round_no=p_round;
 if not found then raise exception 'round unavailable'; end if;
 insert into public.esc_contest_submissions(contest_id,author_id,title,body,round_no,topic_snapshot)
 values(p_id,auth.uid(),btrim(p_title),btrim(p_body),p_round,subject)
 on conflict(contest_id,author_id,round_no) do update
 set title=excluded.title,body=excluded.body,topic_snapshot=excluded.topic_snapshot,updated_at=now()
 where esc_contest_submissions.publication_mode='private';
 if not found then raise exception 'published work locked'; end if;
end $$;

create function public.esc_contest_knockout_winner(p_id uuid,p_round integer,p_slot integer,p_winner uuid)
returns void language plpgsql security definer set search_path='' as $$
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
  update public.esc_community_contests set workflow_stage='completed',results_published_at=now() where id=p_id;
 elsif p_slot%2=1 then
  update public.esc_knockout_matches set left_id=p_winner where contest_id=p_id and round_no=p_round+1 and slot=(p_slot+1)/2;
 else
  update public.esc_knockout_matches set right_id=p_winner where contest_id=p_id and round_no=p_round+1 and slot=p_slot/2;
 end if;
end $$;

create function public.esc_knockout_guard_contest()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.esc_knockout_rounds where contest_id=old.id) then
  if (new.capacity,new.rounds,new.round_format,new.explicit_knockout_start) is distinct from
     (old.capacity,old.rounds,old.round_format,true) then raise exception 'bracket structure locked'; end if;
  if new.workflow_stage is distinct from old.workflow_stage and
    (new.workflow_stage<>'completed' or not exists(select 1 from public.esc_knockout_matches where contest_id=old.id and round_no=3 and winner_id is not null))
  then raise exception 'finish the final first'; end if;
 end if;
 return new;
end $$;
revoke all on function public.esc_knockout_guard_contest() from public,anon,authenticated;
create trigger esc_knockout_guard_contest before update on public.esc_community_contests
for each row execute function public.esc_knockout_guard_contest();

revoke all on function public.esc_contest_knockout_start(uuid,uuid[],text[],timestamptz[]),public.esc_contest_knockout_submit(uuid,integer,text,text),public.esc_contest_knockout_winner(uuid,integer,integer,uuid),public.esc_knockout_guard_entry(),public.esc_knockout_guard_submission() from public,anon,authenticated;
grant execute on function public.esc_contest_knockout_start(uuid,uuid[],text[],timestamptz[]),public.esc_contest_knockout_submit(uuid,integer,text,text),public.esc_contest_knockout_winner(uuid,integer,integer,uuid) to authenticated;
commit;
