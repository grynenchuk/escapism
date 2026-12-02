-- Privileged queue operations. Execute only via server credentials.
begin;
create or replace function public.esc_push_claim() returns setof public.esc_push_queue language sql security definer set search_path='' as $$
 update public.esc_push_queue q set locked_until=now()+interval '5 minutes',attempts=q.attempts+1
 where q.id in (select id from public.esc_push_queue where delivered_at is null and attempts<8 and (locked_until is null or locked_until<now()) order by created_at for update skip locked limit 30)
 returning q.*
$$;
revoke all on function public.esc_push_claim() from public,anon,authenticated;
grant execute on function public.esc_push_claim() to service_role;
commit;
