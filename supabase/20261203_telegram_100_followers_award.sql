-- One-time gift for every account registered at the announcement.
-- Safe to rerun: esc_spark_change and the queue key are idempotent.
begin;

do $$
declare
  recipient record;
  gift_ref uuid := pg_catalog.md5('telegram-100-followers-2026-12-03')::uuid;
begin
  for recipient in select id from auth.users where deleted_at is null loop
    perform public.esc_spark_change(
      recipient.id, 100, 'telegram_100_followers_2026_12', gift_ref
    );
  end loop;
end $$;

insert into public.esc_push_queue(recipient, category, event_key, body, page)
select distinct d.user_id,
  'reactions',
  'telegram_100_followers_2026_12:' || d.user_id::text,
  'Нас уже 100 у Telegram-каналі! Даруємо тобі 100 іскор — вони вже на балансі.',
  'notifications'
from public.esc_push_devices d
join public.esc_spark_ledger l
  on l.user_id = d.user_id
 and l.reason = 'telegram_100_followers_2026_12'
 and l.reference_id = pg_catalog.md5('telegram-100-followers-2026-12-03')::uuid
 and l.amount = 100
on conflict(event_key) do nothing;

commit;
