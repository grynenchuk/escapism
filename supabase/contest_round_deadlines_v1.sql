begin;

alter table public.esc_community_contests
  add column if not exists judge_deadlines_at jsonb not null default '[]'::jsonb;

-- Existing contests keep their former single deadline for every round.
update public.esc_community_contests
set judge_deadlines_at = (
  select jsonb_agg(to_jsonb(judge_deadline_at) order by n)
  from generate_series(1, greatest(1, rounds)) n
)
where judge_deadlines_at = '[]'::jsonb;

create or replace function public.esc_contest_round_judge_deadline(p_contest uuid,p_round integer)
returns timestamptz language sql stable security invoker set search_path='' as $$
  select case
    when p_round < 1 then null
    when jsonb_typeof(c.judge_deadlines_at)='array'
      and jsonb_array_length(c.judge_deadlines_at)>=p_round
      then nullif(c.judge_deadlines_at->>(p_round-1),'')::timestamptz
    else c.judge_deadline_at
  end
  from public.esc_community_contests c where c.id=p_contest
$$;
revoke all on function public.esc_contest_round_judge_deadline(uuid,integer) from public,anon;
grant execute on function public.esc_contest_round_judge_deadline(uuid,integer) to authenticated;

create or replace function public.esc_create_contest_v4(
 p_title text,p_conditions text,p_topic text,p_fee numeric,p_prize numeric,
 p_capacity integer,p_rounds integer,p_image text,p_join boolean,p_venue text,
 p_currency text,p_format text,p_topics jsonb,p_submission_deadline timestamptz,p_judge_deadlines jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare new_id uuid; legacy_deadline timestamptz; item jsonb; deadline timestamptz;
begin
 if jsonb_typeof(p_judge_deadlines)<>'array' or jsonb_array_length(p_judge_deadlines)<>p_rounds then
   raise exception 'one judging deadline is required for each round';
 end if;
 for item in select value from jsonb_array_elements(p_judge_deadlines) loop
   if item<>'null'::jsonb then
     if jsonb_typeof(item)<>'string' then raise exception 'invalid judging deadline'; end if;
     deadline:=(item#>>'{}')::timestamptz;
     if deadline<=now() or p_submission_deadline is null or deadline<=p_submission_deadline then
       raise exception 'judging deadline must follow submission deadline';
     end if;
   end if;
 end loop;
 select max((value#>>'{}')::timestamptz) into legacy_deadline
 from jsonb_array_elements(p_judge_deadlines) where value<>'null'::jsonb;
 new_id:=public.esc_create_contest_v3(p_title,p_conditions,p_topic,p_fee,p_prize,p_capacity,p_rounds,p_image,p_join,p_venue,p_currency,p_format,p_topics,p_submission_deadline,legacy_deadline);
 update public.esc_community_contests set judge_deadlines_at=p_judge_deadlines where id=new_id and owner_id=auth.uid();
 if not found then raise exception 'contest unavailable'; end if;
 return new_id;
end $$;
revoke all on function public.esc_create_contest_v4(text,text,text,numeric,numeric,integer,integer,text,boolean,text,text,text,jsonb,timestamptz,jsonb) from public,anon;
grant execute on function public.esc_create_contest_v4(text,text,text,numeric,numeric,integer,integer,text,boolean,text,text,text,jsonb,timestamptz,jsonb) to authenticated;

create or replace function public.esc_contest_edit_v4(
 p_id uuid,p_title text,p_conditions text,p_topic text,p_deadline timestamptz,p_fee numeric,p_prize numeric,
 p_capacity integer,p_rounds integer,p_venue text,p_image text,p_topics jsonb,p_format text,p_currency text,p_judge_deadlines jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare legacy_deadline timestamptz; item jsonb; deadline timestamptz;
begin
 if jsonb_typeof(p_judge_deadlines)<>'array' or jsonb_array_length(p_judge_deadlines)<>p_rounds then
   raise exception 'one judging deadline is required for each round';
 end if;
 for item in select value from jsonb_array_elements(p_judge_deadlines) loop
   if item<>'null'::jsonb then
     if jsonb_typeof(item)<>'string' then raise exception 'invalid judging deadline'; end if;
     deadline:=(item#>>'{}')::timestamptz;
     if deadline<=now() or p_deadline is null or deadline<=p_deadline then
       raise exception 'judging deadline must follow submission deadline';
     end if;
   end if;
 end loop;
 select max((value#>>'{}')::timestamptz) into legacy_deadline
 from jsonb_array_elements(p_judge_deadlines) where value<>'null'::jsonb;
 perform public.esc_contest_edit_v3(p_id,p_title,p_conditions,p_topic,p_deadline,p_fee,p_prize,p_capacity,p_rounds,p_venue,p_image,p_topics,p_format,p_currency,legacy_deadline);
 update public.esc_community_contests set judge_deadlines_at=p_judge_deadlines where id=p_id and owner_id=auth.uid();
 if not found then raise exception 'contest unavailable'; end if;
end $$;
revoke all on function public.esc_contest_edit_v4(uuid,text,text,text,timestamptz,numeric,numeric,integer,integer,text,text,jsonb,text,text,jsonb) from public,anon;
grant execute on function public.esc_contest_edit_v4(uuid,text,text,text,timestamptz,numeric,numeric,integer,integer,text,text,jsonb,text,text,jsonb) to authenticated;

-- Keep both judge scoring endpoints protected by the deadline for the submission's round.
create or replace function public.esc_contest_save_scorecard_v2(p_submission uuid,p_grades jsonb,p_comment text)
returns void language plpgsql security definer set search_path='' as $$
declare config jsonb;i int;v text;contest_id uuid;round_no int;
begin
 select c.score_config,c.id,s.round_no into config,contest_id,round_no
 from public.esc_community_contests c join public.esc_contest_submissions s on s.contest_id=c.id
 where s.id=p_submission and (c.workflow_stage='judging' or (c.workflow_stage='accepting' and s.publication_mode<>'private'))
  and (public.esc_contest_round_judge_deadline(c.id,s.round_no) is null or public.esc_contest_round_judge_deadline(c.id,s.round_no)>now())
  and s.author_id<>auth.uid() and exists(select 1 from public.esc_contest_judges j where j.contest_id=c.id and j.judge_id=auth.uid())
 for update of c;
 if not found then raise exception 'not permitted or judging deadline passed'; end if;
 if length(coalesce(p_comment,''))>2000 then raise exception 'comment too long'; end if;
 if jsonb_typeof(p_grades)<>'array' or jsonb_array_length(p_grades)<>jsonb_array_length(config) then raise exception 'invalid scorecard'; end if;
 for i in 0..jsonb_array_length(config)-1 loop
   v:=p_grades->>i;
   if v is null or v !~ '^[0-9]{1,3}$' or v::int<(config->i->>'min')::int or v::int>(config->i->>'max')::int then raise exception 'score outside range'; end if;
 end loop;
 insert into public.esc_contest_scorecards(submission_id,judge_id,grades,comment)
 values(p_submission,auth.uid(),p_grades,trim(coalesce(p_comment,'')))
 on conflict(submission_id,judge_id) do update set grades=excluded.grades,comment=excluded.comment,updated_at=now();
end $$;
revoke all on function public.esc_contest_save_scorecard_v2(uuid,jsonb,text) from public,anon;
grant execute on function public.esc_contest_save_scorecard_v2(uuid,jsonb,text) to authenticated;

create or replace function public.esc_contest_save_scorecard(p_submission uuid,p_grades jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.esc_contest_save_scorecard_v2(p_submission,p_grades,'');
end $$;
revoke all on function public.esc_contest_save_scorecard(uuid,jsonb) from public,anon;
grant execute on function public.esc_contest_save_scorecard(uuid,jsonb) to authenticated;

create or replace function public.esc_contest_workflow_score(p_submission uuid,p_score smallint)
returns void language plpgsql security definer set search_path='' as $$
declare contest_id uuid;round_no int;
begin
 select c.id,s.round_no into contest_id,round_no from public.esc_community_contests c
 join public.esc_contest_submissions s on s.contest_id=c.id where s.id=p_submission for update of c;
 if not found or not exists(
   select 1 from public.esc_contest_submissions s join public.esc_community_contests c on c.id=s.contest_id
   join public.esc_contest_judges j on j.contest_id=c.id where s.id=p_submission and j.judge_id=auth.uid()
    and s.author_id<>auth.uid() and c.workflow_stage='judging'
    and (public.esc_contest_round_judge_deadline(c.id,s.round_no) is null or public.esc_contest_round_judge_deadline(c.id,s.round_no)>now())
 ) then raise exception 'not permitted or judging deadline passed'; end if;
 insert into public.esc_contest_scores(submission_id,judge_id,score) values(p_submission,auth.uid(),p_score)
 on conflict(submission_id,judge_id) do update set score=excluded.score,updated_at=now();
end $$;
revoke all on function public.esc_contest_workflow_score(uuid,smallint) from public,anon;
grant execute on function public.esc_contest_workflow_score(uuid,smallint) to authenticated;

commit;
