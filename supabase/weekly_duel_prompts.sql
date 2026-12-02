-- Three weekly open poetry prompts. A second entry opens a 24-hour duel automatically.
begin;
create table if not exists public.esc_weekly_duel_prompts (
 id uuid primary key default gen_random_uuid(),
 week_start date not null,
 slot smallint not null check(slot between 1 and 3),
 title text not null check(char_length(trim(title)) between 3 and 160),
 description text not null default '',
 duel_id uuid references public.esc_duels(id) on delete set null,
 prize_paid_at timestamptz,
 created_at timestamptz not null default now(),
 unique(week_start,slot)
);
create table if not exists public.esc_weekly_duel_entries (
 prompt_id uuid not null references public.esc_weekly_duel_prompts(id) on delete cascade,
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 poem text not null check(char_length(trim(poem)) between 1 and 12000),
 created_at timestamptz not null default now(),
 primary key(prompt_id,user_id)
);
alter table public.esc_weekly_duel_prompts enable row level security;
alter table public.esc_weekly_duel_entries enable row level security;
revoke all on public.esc_weekly_duel_prompts,public.esc_weekly_duel_entries from public,anon,authenticated;

create or replace function public.esc_weekly_duel_prompts()
returns table(id uuid,week_start date,slot smallint,title text,description text,entry_count bigint,entry_users uuid[],entry_aliases text[],my_entry text,duel_id uuid,duel_status text,duel_ends_at timestamptz,challenger_votes bigint,opponent_votes bigint,prize_paid_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare wk date; n integer; base_slot integer; topics text[]:=array['Лист, якого не надіслали','Місто після дощу','Місце, куди повертаються','Розмова з майбутнім собою','Останній потяг','Дім у чужому сні','Річ, яку зберігають','Нічне світло у вікні','Голос рідної вулиці','Зустріч через роки','Тиша перед відповіддю','Карта невідомого міста']; descriptions text[]:=array['Напиши про слова, що залишилися між рядками.','Знайди голос міста у тиші після зливи.','Опиши місце, яке живе в пам’яті або уяві.','Уяви зустріч із собою через кілька років.','Що може статися в дорозі, коли всі поспішають?','Створи дім, якого немає на жодній мапі.','Розкажи історію предмета, який не хочеться відпускати.','Хто не спить за освітленим вікном?','Поверни читача до місця, що змінилося разом із тобою.','Що залишилося незмінним між двома зустрічами?','Знайди слова, які народжуються в паузі.','Проведи героя туди, де він ще ніколи не був.']; d public.esc_duels%rowtype; a bigint; b bigint;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 wk:=(pg_catalog.date_trunc('week',now() at time zone 'Europe/Kyiv'))::date;
 base_slot:=mod(((wk-date '2026-01-05')/7),array_length(topics,1))::integer;
 for n in 1..3 loop
  insert into public.esc_weekly_duel_prompts(week_start,slot,title,description) values(wk,n,topics[mod(base_slot+n-1,array_length(topics,1))+1],descriptions[mod(base_slot+n-1,array_length(descriptions,1))+1]) on conflict(week_start,slot) do nothing;
 end loop;
 for d in select q.* from public.esc_weekly_duel_prompts q where q.duel_id is not null and q.prize_paid_at is null for update loop
  if exists(select 1 from public.esc_duels x where x.id=d.duel_id and x.status='active' and x.ends_at<=now()) then
   select count(*) filter(where v.choice=x.challenger),count(*) filter(where v.choice=x.opponent) into a,b from public.esc_duels x left join public.esc_duel_votes v on v.duel_id=x.id where x.id=d.duel_id group by x.challenger,x.opponent;
   if a>b then perform public.esc_spark_change((select challenger from public.esc_duels where id=d.duel_id),200,'weekly_duel_prize',d.id);
   elsif b>a then perform public.esc_spark_change((select opponent from public.esc_duels where id=d.duel_id),200,'weekly_duel_prize',d.id); end if;
   update public.esc_weekly_duel_prompts set prize_paid_at=now() where id=d.id;
  elsif not exists(select 1 from public.esc_duels x where x.id=d.duel_id and x.status='active' and x.ends_at>now()) then
   update public.esc_weekly_duel_prompts set prize_paid_at=now() where id=d.id;
  end if;
 end loop;
 return query select q.id,q.week_start,q.slot,q.title,q.description,
  (select count(*) from public.esc_weekly_duel_entries e where e.prompt_id=q.id),
  coalesce((select array_agg(e.user_id order by e.created_at) from public.esc_weekly_duel_entries e join public.esc_public_profiles p on p.user_id=e.user_id where e.prompt_id=q.id and p.is_public),'{}'::uuid[]),
  coalesce((select array_agg(p.alias order by e.created_at) from public.esc_weekly_duel_entries e join public.esc_public_profiles p on p.user_id=e.user_id where e.prompt_id=q.id and p.is_public),'{}'::text[]),
  (select e.poem from public.esc_weekly_duel_entries e where e.prompt_id=q.id and e.user_id=auth.uid()),q.duel_id,d.status,d.ends_at,
  coalesce((select count(*) from public.esc_duel_votes v where v.duel_id=q.duel_id and v.choice=x.challenger),0),coalesce((select count(*) from public.esc_duel_votes v where v.duel_id=q.duel_id and v.choice=x.opponent),0),q.prize_paid_at
 from public.esc_weekly_duel_prompts q left join public.esc_duels d on d.id=q.duel_id left join public.esc_duels x on x.id=q.duel_id where q.week_start=wk order by q.slot;
end $$;

create or replace function public.esc_weekly_duel_join(p_prompt uuid,p_poem text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); q public.esc_weekly_duel_prompts%rowtype; first_entry public.esc_weekly_duel_entries%rowtype; duel uuid;
begin
 if u is null or p_prompt is null or char_length(trim(coalesce(p_poem,''))) not between 1 and 12000 then raise exception 'invalid entry'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_prompt::text,779105));
 select * into q from public.esc_weekly_duel_prompts where id=p_prompt for update;
 if not found or q.week_start<>(pg_catalog.date_trunc('week',now() at time zone 'Europe/Kyiv'))::date or q.duel_id is not null then raise exception 'entry closed'; end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'public profile required'; end if;
 select * into first_entry from public.esc_weekly_duel_entries where prompt_id=p_prompt order by created_at limit 1 for update;
 if first_entry.user_id=u then update public.esc_weekly_duel_entries set poem=trim(p_poem) where prompt_id=p_prompt and user_id=u;return jsonb_build_object('count',1,'duel_id',null); end if;
 if first_entry.user_id is null then insert into public.esc_weekly_duel_entries(prompt_id,user_id,poem) values(p_prompt,u,trim(p_poem));return jsonb_build_object('count',1,'duel_id',null); end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=first_entry.user_id and is_public) then raise exception 'first profile is private'; end if;
 insert into public.esc_weekly_duel_entries(prompt_id,user_id,poem) values(p_prompt,u,trim(p_poem));
 insert into public.esc_duels(challenger,opponent,topic,challenger_text,opponent_text,status,starts_at,ends_at)
 select first_entry.user_id,u,q.title,first_entry.poem,trim(p_poem),'active',now(),now()+interval '24 hours' returning id into duel;
 update public.esc_weekly_duel_prompts set duel_id=duel where id=p_prompt;
 return jsonb_build_object('count',2,'duel_id',duel);
end $$;
revoke all on function public.esc_weekly_duel_prompts(),public.esc_weekly_duel_join(uuid,text) from public,anon,authenticated;
grant execute on function public.esc_weekly_duel_prompts(),public.esc_weekly_duel_join(uuid,text) to authenticated;
commit;
