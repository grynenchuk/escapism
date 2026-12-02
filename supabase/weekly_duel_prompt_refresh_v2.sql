-- Expand weekly duel submissions while preserving all existing entries and active duels.
-- Existing slots 1-3 remain untouched; three new prompts are added to this week.

begin;

alter table public.esc_weekly_duel_prompts
  drop constraint if exists esc_weekly_duel_prompts_slot_check;
alter table public.esc_weekly_duel_prompts
  add constraint esc_weekly_duel_prompts_slot_check check (slot between 1 and 6);

do $migration$
declare
  definition text;
  week_marker text := 'wk:=(pg_catalog.date_trunc(''week'',now() at time zone ''Europe/Kyiv''))::date;';
  old_base text := 'base_slot:=mod(((wk-date ''2026-01-05'')/7),array_length(topics,1))::integer;';
begin
  definition := pg_catalog.pg_get_functiondef('public.esc_weekly_duel_prompts()'::regprocedure);
  if pg_catalog.strpos(definition, 'for n in 1..3 loop') = 0
     or pg_catalog.strpos(definition, old_base) = 0
     or pg_catalog.strpos(definition, week_marker) = 0 then
    raise exception 'Weekly duel prompt function does not match the expected version; no change applied';
  end if;

  definition := pg_catalog.replace(definition, week_marker,
    'topics:=topics||array[' ||
      quote_literal('Вокзал без розкладу') || ',' ||
      quote_literal('Голос з вимкненого телефону') || ',' ||
      quote_literal('Зустріч на останній сторінці') || ',' ||
      quote_literal('Місто, яке сниться всім по-різному') || ',' ||
      quote_literal('Лист від людини, якою ти став') || ',' ||
      quote_literal('Загублений ключ від учора') || ',' ||
      quote_literal('Після першого снігу') || ',' ||
      quote_literal('Повернення до незнайомого дому') || ',' ||
      quote_literal('Секрет між двома вікнами') || ',' ||
      quote_literal('Одна ніч без імен') || ',' ||
      quote_literal('Пам’ять, що живе в речах') || ',' ||
      quote_literal('Розмова зі світлом у коридорі') || ',' ||
      quote_literal('Місто, яке прокидається лише вночі') || ',' ||
      quote_literal('Квиток до розмови, що не відбулася') || ',' ||
      quote_literal('Кімната, де зберігають чужі рішення') || ',' ||
      quote_literal('Останній лист у старій книзі') || ',' ||
      quote_literal('Світло у вікні навпроти') || ',' ||
      quote_literal('День, коли ніхто не впізнав місто') || ',' ||
      quote_literal('Повернення голосу, який давно мовчав') || ',' ||
      quote_literal('Людина, що пам’ятає майбутнє') || ',' ||
      quote_literal('Коротка зустріч у довгій зимі') || ',' ||
      quote_literal('Дорога, що зникає після кроків') || ',' ||
      quote_literal('Сад посеред бетонного двору') || ',' ||
      quote_literal('Що залишиться після останнього слова') ||
    '];descriptions:=descriptions||array[' ||
      quote_literal('Напиши про шлях, якого немає в жодному розкладі.') || ',' ||
      quote_literal('Хто телефонує, коли зв’язок уже давно втрачено?') || ',' ||
      quote_literal('Уяви зустріч, яка змінює фінал історії.') || ',' ||
      quote_literal('Опиши місто, що кожному сниться по-своєму.') || ',' ||
      quote_literal('Яке повідомлення надіслав би собі з майбутнього?') || ',' ||
      quote_literal('Відкрий двері, до яких давно загубився ключ.') || ',' ||
      quote_literal('Розкажи, що змінює перший сніг.') || ',' ||
      quote_literal('Поверни героя туди, де він ніколи не був.') || ',' ||
      quote_literal('Яку таємницю приховує проміжок між двома вікнами?') || ',' ||
      quote_literal('Створи ніч, у якій імена втрачають значення.') || ',' ||
      quote_literal('Які історії можуть зберігати звичайні речі?') || ',' ||
      quote_literal('Хто чекає на світло в нічному коридорі?') || ',' ||
      quote_literal('Що відбувається у місті після заходу сонця?') || ',' ||
      quote_literal('Куди веде квиток на розмову, якої не сталося?') || ',' ||
      quote_literal('Які рішення залишаються в порожній кімнаті?') || ',' ||
      quote_literal('Знайди між сторінками лист, що пережив свого автора.') || ',' ||
      quote_literal('Про що мовчить вікно навпроти?') || ',' ||
      quote_literal('Покажи місто очима того, хто повернувся здалеку.') || ',' ||
      quote_literal('Дай голосу нарешті прозвучати знову.') || ',' ||
      quote_literal('Що змінює людина, яка пам’ятає ще не пережите?') || ',' ||
      quote_literal('Зустрінь когось у час, коли зима здається нескінченною.') || ',' ||
      quote_literal('Пройди дорогою, яка стирає сліди за спиною.') || ',' ||
      quote_literal('Що може вирости посеред бетону?') || ',' ||
      quote_literal('Напиши останні рядки так, щоб після них хотілося мовчати.') ||
    '];' || week_marker);

  definition := pg_catalog.replace(definition, old_base,
    'base_slot:=mod((((wk-date ''2026-01-05'')/7)*6),array_length(topics,1))::integer;');
  definition := pg_catalog.replace(definition, 'for n in 1..3 loop', 'for n in 1..6 loop');
  execute definition;
end
$migration$;

-- Make this week's three fresh topics available immediately. The existing three
-- prompts already have active duels and are intentionally left unchanged.
insert into public.esc_weekly_duel_prompts(week_start,slot,title,description)
values
  ((date_trunc('week',now() at time zone 'Europe/Kyiv'))::date,4,'Останній лист у старій книзі','Знайди між сторінками лист, що пережив свого автора.'),
  ((date_trunc('week',now() at time zone 'Europe/Kyiv'))::date,5,'Світло у вікні навпроти','Про що мовчить вікно навпроти?'),
  ((date_trunc('week',now() at time zone 'Europe/Kyiv'))::date,6,'День, коли ніхто не впізнав місто','Покажи місто очима того, хто повернувся здалеку.')
on conflict on constraint esc_weekly_duel_prompts_week_start_slot_key do nothing;

commit;
