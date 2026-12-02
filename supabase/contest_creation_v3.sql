-- Конкурси v3: валюта, терміни, турнірний формат і безпечний облік іскор.
-- Додає поля до чинної моделі; конкурсні записи та роботи не видаляються.
begin;

alter table public.esc_community_contests
  add column if not exists currency text not null default 'uah',
  add column if not exists judge_deadline_at timestamptz;

alter table public.esc_community_contests drop constraint if exists esc_contests_currency_valid;
alter table public.esc_community_contests add constraint esc_contests_currency_valid
  check (currency in ('uah','sparks'));
alter table public.esc_community_contests drop constraint if exists esc_contests_spark_amounts_integer;
alter table public.esc_community_contests add constraint esc_contests_spark_amounts_integer
  check (currency <> 'sparks' or (fee = trunc(fee) and prize = trunc(prize)));

create table if not exists public.esc_spark_contest_funds(
  contest_id uuid primary key references public.esc_community_contests(id) on delete cascade,
  organizer uuid not null references auth.users(id),
  initial_prize bigint not null check(initial_prize>=0),
  entry_fee bigint not null check(entry_fee>=0),
  fund bigint not null check(fund>=0),
  state text not null default 'open' check(state in ('open','paid','cancelled')),
  winner uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.esc_spark_contest_payments(
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.esc_community_contests(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  amount bigint not null check(amount>=0),
  paid_at timestamptz not null default now(),
  refunded_at timestamptz
);
create unique index if not exists esc_spark_contest_one_active_payment
  on public.esc_spark_contest_payments(contest_id,user_id) where refunded_at is null;
create index if not exists esc_spark_contest_payments_contest_idx
  on public.esc_spark_contest_payments(contest_id,user_id);
alter table public.esc_spark_contest_funds enable row level security;
alter table public.esc_spark_contest_payments enable row level security;
revoke all on public.esc_spark_contest_funds,public.esc_spark_contest_payments from public,anon,authenticated;

create or replace function public.esc_contest_spark_close(p_contest uuid,p_winner uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare f public.esc_spark_contest_funds%rowtype; pay record;
begin
 select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
 if not found or f.state<>'open' then return; end if;
 if p_winner is not null and exists(select 1 from public.esc_contest_entries where contest_id=p_contest and user_id=p_winner) then
   if f.fund>0 then perform public.esc_spark_change(p_winner,f.fund,'contest_payout',p_contest); end if;
   update public.esc_spark_contest_funds set fund=0,state='paid',winner=p_winner where contest_id=p_contest;
 else
   for pay in select id,user_id,amount from public.esc_spark_contest_payments
      where contest_id=p_contest and refunded_at is null order by user_id,id for update loop
     if pay.amount>0 then perform public.esc_spark_change(pay.user_id,pay.amount,'contest_entry_refund',pay.id); end if;
     update public.esc_spark_contest_payments set refunded_at=now() where id=pay.id;
   end loop;
   if f.initial_prize>0 then perform public.esc_spark_change(f.organizer,f.initial_prize,'contest_prize_refund',p_contest); end if;
   update public.esc_spark_contest_funds set fund=0,state='cancelled',winner=null where contest_id=p_contest;
 end if;
end $$;
revoke all on function public.esc_contest_spark_close(uuid,uuid) from public,anon,authenticated;

create or replace function public.esc_contest_spark_settle_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
declare winners integer; winner_id uuid;
begin
 if NEW.currency<>'sparks' then return NEW; end if;
 if NEW.workflow_stage='completed' and OLD.workflow_stage<>'completed' then
   select count(*) into winners
     from public.esc_contest_results r join public.esc_contest_submissions s on s.id=r.submission_id
     join public.esc_contest_entries e on e.contest_id=s.contest_id and e.user_id=s.author_id
     where s.contest_id=NEW.id and r.place=1;
   if winners=1 then
     select s.author_id into winner_id from public.esc_contest_results r
       join public.esc_contest_submissions s on s.id=r.submission_id
       where s.contest_id=NEW.id and r.place=1 limit 1;
   end if;
   if winners=1 then perform public.esc_contest_spark_close(NEW.id,winner_id);
   else perform public.esc_contest_spark_close(NEW.id,null); end if;
 end if;
 return NEW;
end $$;
revoke all on function public.esc_contest_spark_settle_trigger() from public,anon,authenticated;
drop trigger if exists esc_contest_spark_settle on public.esc_community_contests;
create trigger esc_contest_spark_settle after update of workflow_stage on public.esc_community_contests
for each row execute function public.esc_contest_spark_settle_trigger();

create or replace function public.esc_contest_spark_delete_trigger()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if OLD.currency='sparks' then perform public.esc_contest_spark_close(OLD.id,null); end if;
 return OLD;
end $$;
revoke all on function public.esc_contest_spark_delete_trigger() from public,anon,authenticated;
drop trigger if exists esc_contest_spark_delete_refund on public.esc_community_contests;
create trigger esc_contest_spark_delete_refund before delete on public.esc_community_contests
for each row execute function public.esc_contest_spark_delete_trigger();

create or replace function public.esc_create_contest_v3(
 p_title text,p_conditions text,p_topic text,p_fee numeric,p_prize numeric,
 p_capacity integer,p_rounds integer,p_image text,p_join boolean,p_venue text,
 p_currency text,p_format text,p_topics jsonb,p_submission_deadline timestamptz,p_judge_deadline timestamptz
) returns uuid language plpgsql security definer set search_path='' as $$
declare new_id uuid; u uuid:=auth.uid(); t jsonb;
begin
 if u is null then raise exception 'authentication required'; end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'published profile required'; end if;
 if char_length(trim(coalesce(p_title,''))) not between 2 and 120 or char_length(trim(coalesce(p_conditions,''))) not between 1 and 6000
   or char_length(coalesce(p_topic,''))>250 or p_fee is null or p_prize is null or p_fee<0 or p_prize<0 or p_fee>100000000 or p_prize>100000000
   or p_capacity is null or p_capacity not between 2 and 10000 or p_rounds is null or p_rounds not between 1 and 100
   or p_venue is null or p_venue not in ('Escapism','Telegram','Instagram','Facebook','Інше')
   or p_currency is null or p_currency not in ('uah','sparks') or p_format is null or p_format not in ('open','knockout')
   or (p_currency='sparks' and (p_fee<>trunc(p_fee) or p_prize<>trunc(p_prize)))
   or (p_submission_deadline is not null and p_submission_deadline<=now())
   or (p_judge_deadline is not null and (p_submission_deadline is null or p_judge_deadline<=p_submission_deadline))
   or p_topics is null or jsonb_typeof(p_topics)<>'array' or jsonb_array_length(p_topics)>p_rounds then raise exception 'invalid contest settings'; end if;
 for t in select * from jsonb_array_elements(p_topics) loop
   if jsonb_typeof(t)<>'string' or char_length(t#>>'{}')>250 then raise exception 'invalid round topic'; end if;
 end loop;
 insert into public.esc_community_contests(owner_id,title,conditions,topic,fee,prize,capacity,rounds,image,venue,
   round_format,round_topics,submissions_close_at,judge_deadline_at,currency)
 values(u,trim(p_title),trim(p_conditions),trim(coalesce(p_topic,'')),p_fee,p_prize,p_capacity,p_rounds,p_image,p_venue,
   p_format,p_topics,p_submission_deadline,p_judge_deadline,p_currency) returning id into new_id;
 if p_currency='sparks' then
   perform public.esc_my_achievements();
   insert into public.esc_spark_contest_funds(contest_id,organizer,initial_prize,entry_fee,fund)
   values(new_id,u,p_prize::bigint,p_fee::bigint,p_prize::bigint);
   if p_prize>0 then perform public.esc_spark_change(u,-(p_prize::bigint),'contest_prize_reserve',new_id); end if;
 end if;
 if coalesce(p_join,false) then perform public.esc_contest_join(new_id,true); end if;
 return new_id;
end $$;
revoke all on function public.esc_create_contest_v3(text,text,text,numeric,numeric,integer,integer,text,boolean,text,text,text,jsonb,timestamptz,timestamptz) from public,anon;
grant execute on function public.esc_create_contest_v3(text,text,text,numeric,numeric,integer,integer,text,boolean,text,text,text,jsonb,timestamptz,timestamptz) to authenticated;

create or replace function public.esc_contest_join(p_contest uuid,p_join boolean)
returns void language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; u uuid:=auth.uid(); f public.esc_spark_contest_funds%rowtype; pay_id uuid;
begin
 if u is null or p_join is null then raise exception 'authentication required'; end if;
 select * into c from public.esc_community_contests where id=p_contest for update;
 if not found then raise exception 'contest not found'; end if;
 if p_join then
   if c.workflow_stage<>'accepting' or (c.submissions_close_at is not null and c.submissions_close_at<=now()) then raise exception 'registration closed'; end if;
   if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) or exists(select 1 from public.esc_contest_judges where contest_id=p_contest and judge_id=u) then raise exception 'profile unavailable or judge'; end if;
   if (select count(*) from public.esc_contest_entries where contest_id=p_contest)>=c.capacity and not exists(select 1 from public.esc_contest_entries where contest_id=p_contest and user_id=u) then raise exception 'contest full'; end if;
   if not exists(select 1 from public.esc_contest_entries where contest_id=p_contest and user_id=u) then
     if c.currency='sparks' then
       select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
       if not found or f.state<>'open' or f.entry_fee<>c.fee::bigint then raise exception 'contest spark fund unavailable'; end if;
       if f.entry_fee>0 then
         perform public.esc_my_achievements(); pay_id:=gen_random_uuid();
         perform public.esc_spark_change(u,-f.entry_fee,'contest_entry',pay_id);
         insert into public.esc_spark_contest_payments(id,contest_id,user_id,amount) values(pay_id,p_contest,u,f.entry_fee);
         update public.esc_spark_contest_funds set fund=fund+f.entry_fee where contest_id=p_contest;
       end if;
     end if;
     insert into public.esc_contest_entries(contest_id,user_id) values(p_contest,u);
   end if;
 else
   if exists(select 1 from public.esc_contest_submissions where contest_id=p_contest and author_id=u) then raise exception 'cannot withdraw after submission'; end if;
   if exists(select 1 from public.esc_contest_entries where contest_id=p_contest and user_id=u) and c.currency='sparks' then
     select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
     if f.state='open' then
       select id,amount into pay_id from public.esc_spark_contest_payments where contest_id=p_contest and user_id=u and refunded_at is null for update;
       if found then
         if pay_id is not null and (select amount from public.esc_spark_contest_payments where id=pay_id)>0 then
           perform public.esc_spark_change(u,(select amount from public.esc_spark_contest_payments where id=pay_id),'contest_entry_refund',pay_id);
         end if;
         update public.esc_spark_contest_payments set refunded_at=now() where id=pay_id;
         update public.esc_spark_contest_funds set fund=fund-(select amount from public.esc_spark_contest_payments where id=pay_id) where contest_id=p_contest;
       end if;
     end if;
   end if;
   delete from public.esc_contest_entries where contest_id=p_contest and user_id=u;
 end if;
end $$;
revoke all on function public.esc_contest_join(uuid,boolean) from public,anon;
grant execute on function public.esc_contest_join(uuid,boolean) to authenticated;

create or replace function public.esc_contest_search_v3(
 p_min_fee numeric default null,p_max_fee numeric default null,p_min_prize numeric default null,p_max_prize numeric default null,
 p_rounds integer default null,p_order text default 'newest',p_mine boolean default false,p_currency text default null
) returns table(id uuid,owner_id uuid,title text,conditions text,topic text,fee numeric,prize numeric,capacity integer,image text,
 created_at timestamptz,entry_count bigint,joined boolean,rounds integer,venue text,currency text,round_format text,
 round_topics jsonb,workflow_stage text,submissions_close_at timestamptz,judge_deadline_at timestamptz)
 language sql stable security definer set search_path='' as $$
 select c.id,c.owner_id,c.title,c.conditions,c.topic,c.fee,c.prize,c.capacity,c.image,c.created_at,
  (select count(*) from public.esc_contest_entries e where e.contest_id=c.id),
  exists(select 1 from public.esc_contest_entries e where e.contest_id=c.id and e.user_id=auth.uid()),
  c.rounds,c.venue,c.currency,c.round_format,c.round_topics,c.workflow_stage,c.submissions_close_at,c.judge_deadline_at
 from public.esc_community_contests c
 where auth.uid() is not null
  and (not p_mine or c.owner_id=auth.uid() or exists(select 1 from public.esc_contest_judges j where j.contest_id=c.id and j.judge_id=auth.uid()) or exists(select 1 from public.esc_contest_entries e where e.contest_id=c.id and e.user_id=auth.uid()))
  and (p_min_fee is null or c.fee>=p_min_fee) and (p_max_fee is null or c.fee<=p_max_fee)
  and (p_min_prize is null or c.prize>=p_min_prize) and (p_max_prize is null or c.prize<=p_max_prize)
  and (p_rounds is null or c.rounds=p_rounds) and (p_currency is null or c.currency=p_currency)
 order by case when p_order='oldest' then c.created_at end asc,case when p_order<>'oldest' then c.created_at end desc,c.id limit 200
$$;
revoke all on function public.esc_contest_search_v3(numeric,numeric,numeric,numeric,integer,text,boolean,text) from public,anon;
grant execute on function public.esc_contest_search_v3(numeric,numeric,numeric,numeric,integer,text,boolean,text) to authenticated;

-- Restrict financial edits after participation and adjust reserved sparks transactionally.
create or replace function public.esc_contest_edit_v3(
 p_id uuid,p_title text,p_conditions text,p_topic text,p_deadline timestamptz,p_fee numeric,p_prize numeric,p_capacity integer,
 p_rounds integer,p_venue text,p_image text,p_topics jsonb,p_format text,p_currency text,p_judge_deadline timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare c public.esc_community_contests%rowtype; f public.esc_spark_contest_funds%rowtype; delta bigint; has_entries boolean;
begin
 select * into c from public.esc_community_contests where id=p_id and owner_id=auth.uid() for update;
 if not found or c.workflow_stage='completed' then raise exception 'not organizer or completed'; end if;
 if p_currency is null or p_currency not in ('uah','sparks') or p_fee is null or p_prize is null or p_fee<0 or p_prize<0 or p_fee>100000000 or p_prize>100000000
  or (p_currency='sparks' and (p_fee<>trunc(p_fee) or p_prize<>trunc(p_prize)))
  or p_currency<>c.currency
  or (p_deadline is not null and p_deadline<=now())
  or (p_judge_deadline is not null and (p_deadline is null or p_judge_deadline<=p_deadline)) then raise exception 'invalid contest currency or deadline'; end if;
 select exists(select 1 from public.esc_contest_entries where contest_id=p_id) or exists(select 1 from public.esc_contest_submissions where contest_id=p_id) into has_entries;
 if has_entries and (p_currency<>c.currency or p_fee<>c.fee or p_prize<>c.prize) then raise exception 'currency and awards are locked after participation'; end if;
 if c.currency='sparks' then
   select * into f from public.esc_spark_contest_funds where contest_id=p_id for update;
   if not found or f.state<>'open' then raise exception 'spark fund is closed'; end if;
   if p_currency='sparks' then
     delta:=p_prize::bigint-f.initial_prize;
     if delta>0 then perform public.esc_my_achievements();perform public.esc_spark_change(c.owner_id,-delta,'contest_prize_adjustment',gen_random_uuid());
     elsif delta<0 then perform public.esc_spark_change(c.owner_id,-delta,'contest_prize_adjustment',gen_random_uuid()); end if;
     update public.esc_spark_contest_funds set initial_prize=p_prize::bigint,entry_fee=p_fee::bigint,fund=fund+delta where contest_id=p_id;
   end if;
 end if;
 perform public.esc_contest_edit_v2(p_id,p_title,p_conditions,p_topic,p_deadline,p_fee,p_prize,p_capacity,p_rounds,p_venue,p_image,p_topics,p_format);
 update public.esc_community_contests set currency=p_currency,judge_deadline_at=p_judge_deadline where id=p_id;
end $$;
revoke all on function public.esc_contest_edit_v3(uuid,text,text,text,timestamptz,numeric,numeric,integer,integer,text,text,jsonb,text,text,timestamptz) from public,anon;
grant execute on function public.esc_contest_edit_v3(uuid,text,text,text,timestamptz,numeric,numeric,integer,integer,text,text,jsonb,text,text,timestamptz) to authenticated;
-- Route client edits through the wrapper that also keeps spark reserves in sync.
revoke all on function public.esc_contest_edit_v2(uuid,text,text,text,timestamptz,numeric,numeric,integer,integer,text,text,jsonb,text) from public,anon,authenticated;

-- Judge deadline is enforced by Postgres, so late browser requests cannot save scores.
create or replace function public.esc_contest_save_scorecard(p_submission uuid,p_grades jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare config jsonb;i int;v text;
begin
 select c.score_config into config from public.esc_community_contests c join public.esc_contest_submissions s on s.contest_id=c.id
 where s.id=p_submission and (c.workflow_stage='judging' or (c.workflow_stage='accepting' and s.publication_mode<>'private'))
  and (c.judge_deadline_at is null or c.judge_deadline_at>now()) and s.author_id<>auth.uid()
  and exists(select 1 from public.esc_contest_judges j where j.contest_id=c.id and j.judge_id=auth.uid()) for update of c;
 if not found then raise exception 'not permitted or judging deadline passed'; end if;
 if jsonb_typeof(p_grades)<>'array' or jsonb_array_length(p_grades)<>jsonb_array_length(config) then raise exception 'invalid scorecard'; end if;
 for i in 0..jsonb_array_length(config)-1 loop v:=p_grades->>i;if v is null or v !~ '^[0-9]{1,3}$' or v::int<(config->i->>'min')::int or v::int>(config->i->>'max')::int then raise exception 'score outside range';end if;end loop;
 insert into public.esc_contest_scorecards(submission_id,judge_id,grades) values(p_submission,auth.uid(),p_grades)
 on conflict(submission_id,judge_id) do update set grades=excluded.grades,updated_at=now();
end $$;
revoke all on function public.esc_contest_save_scorecard(uuid,jsonb) from public,anon;
grant execute on function public.esc_contest_save_scorecard(uuid,jsonb) to authenticated;

create or replace function public.esc_contest_workflow_score(p_submission uuid,p_score smallint)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.esc_community_contests c join public.esc_contest_submissions s on s.contest_id=c.id where s.id=p_submission for update of c;
 if not exists(select 1 from public.esc_contest_submissions s join public.esc_community_contests c on c.id=s.contest_id join public.esc_contest_judges j on j.contest_id=c.id
   where s.id=p_submission and j.judge_id=auth.uid() and s.author_id<>auth.uid() and c.workflow_stage='judging'
   and (c.judge_deadline_at is null or c.judge_deadline_at>now())) then raise exception 'not permitted or judging deadline passed'; end if;
 insert into public.esc_contest_scores(submission_id,judge_id,score) values(p_submission,auth.uid(),p_score)
 on conflict(submission_id,judge_id) do update set score=excluded.score,updated_at=now();
end $$;
revoke all on function public.esc_contest_workflow_score(uuid,smallint) from public,anon;
grant execute on function public.esc_contest_workflow_score(uuid,smallint) to authenticated;

commit;
