-- Run weekly using UTC Monday, matching the client topic selection.
begin;
create or replace function public.esc_push_enqueue_weekly() returns void language plpgsql security definer set search_path='' as $$
declare topic text; week_key text:=to_char(now() at time zone 'UTC','IYYY-IW'); topics text[]:=array['Крамниця забутих голосів','Пасажир останнього трамвая','Двері, яких не було вчора','Архів непрожитих днів','Планета читає нас','Лист у кишені чужого пальта','Готель для загублених снів','Коли бібліотека прокинулась','Місто без жодної назви','Розмова на краю книжкової сторінки','Людина, що позичила тінь','Один квиток до іншої версії себе','Таємний клуб нічних читачів','Вікно з видом на інше життя','Сад, що виріс із листа','День без жодної метафори','Птах із чужої історії','Кімната, де годинники читають','Кафе для героїв, яких викреслили','Спогад, що переплутав адреси','Невідправлений лист до майбутнього','Якби море мало щоденник','Сусід із паралельного розділу','Таємна мова балконів','Книжка, яка обрала читача','Після дощу в порожньому театрі','Вулиця, що веде лише додому','Ліфт між двома епохами','День, коли зникли заголовки','Зустріч із власним персонажем','Чужий голос у старій платівці','Маленька втеча від великого світу']; week_index integer;
begin
 week_index:=((date_trunc('week',now() at time zone 'UTC')::date - date '2024-01-01') / 7);
 topic:=topics[1 + ((week_index % array_length(topics,1))+array_length(topics,1)) % array_length(topics,1)];
 insert into public.esc_push_queue(recipient,category,event_key,body,page)
 select p.user_id,'weekly','weekly:'||week_key||':'||p.user_id::text,left('Тема тижня: '||topic,160),'home'
 from public.esc_push_preferences p where p.weekly and exists(select 1 from public.esc_push_devices d where d.user_id=p.user_id)
 on conflict(event_key) do nothing;
end $$;
revoke all on function public.esc_push_enqueue_weekly() from public,anon,authenticated;
grant execute on function public.esc_push_enqueue_weekly() to service_role;
commit;
