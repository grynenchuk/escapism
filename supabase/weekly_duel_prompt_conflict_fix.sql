-- PL/pgSQL exposes OUT-column names as variables. Use the table's named
-- unique constraint so the weekly slot upsert is unambiguous.
create or replace function public.esc_weekly_duel_prompts()
returns table(
 id uuid,week_start date,slot smallint,title text,description text,
 entry_count bigint,entry_users uuid[],entry_aliases text[],my_entry text,
 duel_id uuid,duel_status text,duel_ends_at timestamptz,
 challenger_votes bigint,opponent_votes bigint,prize_paid_at timestamptz
)
language plpgsql security definer set search_path='' as $$
declare
 wk date;
 n integer;
 base_slot integer;
 topics text[]:=array[
  'Лист, якого не надіслали','Місто після дощу','Місце, куди повертаються',
  'Розмова з майбутнім собою','Останній потяг','Дім у чужому сні',
  'Річ, яку зберігають','Нічне світло у вікні','Голос рідної вулиці',
  'Зустріч через роки','Тиша перед відповіддю','Карта невідомого міста'
 ];
 descriptions text[]:=array[
  'Напиши про слова, що залишилися між рядками.',
  'Знайди голос міста у тиші після зливи.',
  'Опиши місце, яке живе в пам’яті або уяві.',
  'Уяви зустріч із собою через кілька років.',
  'Що може статися в дорозі, коли всі поспішають?',
  'Створи дім, якого немає на жодній мапі.',
  'Розкажи історію предмета, який не хочеться відпускати.',
  'Хто не спить за освітленим вікном?',
  'Поверни читача до місця, що змінилося разом із тобою.',
  'Що залишилося незмінним між двома зустрічами?',
  'Знайди слова, які народжуються в паузі.',
  'Проведи героя туди, де він ще ніколи не був.'
 ];
 pending_prompt public.esc_weekly_duel_prompts%rowtype;
 a bigint;
 b bigint;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 wk:=(pg_catalog.date_trunc('week',now() at time zone 'Europe/Kyiv'))::date;
 base_slot:=mod(((wk-date '2026-01-05')/7),array_length(topics,1))::integer;
 for n in 1..3 loop
  insert into public.esc_weekly_duel_prompts(week_start,slot,title,description)
  values(wk,n,topics[mod(base_slot+n-1,array_length(topics,1))+1],descriptions[mod(base_slot+n-1,array_length(descriptions,1))+1])
  on conflict on constraint esc_weekly_duel_prompts_week_start_slot_key do nothing;
 end loop;
 for pending_prompt in
  select q.* from public.esc_weekly_duel_prompts q
  where q.duel_id is not null and q.prize_paid_at is null for update
 loop
  if exists(select 1 from public.esc_duels x where x.id=pending_prompt.duel_id and x.status='active' and x.ends_at<=now()) then
   select count(*) filter(where v.choice=x.challenger),count(*) filter(where v.choice=x.opponent)
   into a,b from public.esc_duels x left join public.esc_duel_votes v on v.duel_id=x.id
   where x.id=pending_prompt.duel_id group by x.challenger,x.opponent;
   if a>b then
    perform public.esc_spark_change((select d.challenger from public.esc_duels d where d.id=pending_prompt.duel_id),200,'weekly_duel_prize',pending_prompt.id);
   elsif b>a then
    perform public.esc_spark_change((select d.opponent from public.esc_duels d where d.id=pending_prompt.duel_id),200,'weekly_duel_prize',pending_prompt.id);
   end if;
   update public.esc_weekly_duel_prompts as prompt set prize_paid_at=now() where prompt.id=pending_prompt.id;
  elsif not exists(select 1 from public.esc_duels x where x.id=pending_prompt.duel_id and x.status='active' and x.ends_at>now()) then
   update public.esc_weekly_duel_prompts as prompt set prize_paid_at=now() where prompt.id=pending_prompt.id;
  end if;
 end loop;
 return query
 select q.id,q.week_start,q.slot,q.title,q.description,
  (select count(*) from public.esc_weekly_duel_entries e where e.prompt_id=q.id),
  coalesce((select array_agg(e.user_id order by e.created_at)
    from public.esc_weekly_duel_entries e join public.esc_public_profiles p on p.user_id=e.user_id
    where e.prompt_id=q.id and p.is_public),'{}'::uuid[]),
  coalesce((select array_agg(p.alias order by e.created_at)
    from public.esc_weekly_duel_entries e join public.esc_public_profiles p on p.user_id=e.user_id
    where e.prompt_id=q.id and p.is_public),'{}'::text[]),
  (select e.poem from public.esc_weekly_duel_entries e where e.prompt_id=q.id and e.user_id=auth.uid()),
  q.duel_id,duel_info.status,duel_info.ends_at,
  coalesce((select count(*) from public.esc_duel_votes v where v.duel_id=q.duel_id and v.choice=x.challenger),0),
  coalesce((select count(*) from public.esc_duel_votes v where v.duel_id=q.duel_id and v.choice=x.opponent),0),
  q.prize_paid_at
 from public.esc_weekly_duel_prompts q
 left join public.esc_duels duel_info on duel_info.id=q.duel_id
 left join public.esc_duels x on x.id=q.duel_id
 where q.week_start=wk order by q.slot;
end;
$$;
