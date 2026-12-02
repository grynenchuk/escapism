-- Cancel a queued event reminder when a user removes the event from their saved list.
create or replace function public.esc_cancel_event_reminder_on_unsave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.esc_push_queue
  where recipient = old.user_id
    and event_key = 'esc_event_reminder:curated:' || old.event_id::text || ':' || old.user_id::text
    and delivered_at is null;
  return old;
end;
$$;

revoke all on function public.esc_cancel_event_reminder_on_unsave() from public, anon, authenticated;

drop trigger if exists esc_cancel_event_reminder_on_unsave on public.esc_literary_event_saves;
create trigger esc_cancel_event_reminder_on_unsave
after delete on public.esc_literary_event_saves
for each row execute function public.esc_cancel_event_reminder_on_unsave();

create or replace function public.esc_cancel_event_interest_reminder_on_unsave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.public_event_id is not null then
    delete from public.esc_push_queue
    where recipient = old.user_id
      and event_key = 'esc_event_reminder:public:' || old.public_event_id::text || ':' || old.user_id::text
      and delivered_at is null;
  elsif old.group_event_id is not null then
    delete from public.esc_push_queue
    where recipient = old.user_id
      and event_key = 'esc_event_reminder:group:' || old.group_event_id::text || ':' || old.user_id::text
      and delivered_at is null;
  end if;
  return old;
end;
$$;

revoke all on function public.esc_cancel_event_interest_reminder_on_unsave() from public, anon, authenticated;

drop trigger if exists esc_cancel_event_interest_reminder_on_unsave on public.esc_event_interests;
create trigger esc_cancel_event_interest_reminder_on_unsave
after delete on public.esc_event_interests
for each row execute function public.esc_cancel_event_interest_reminder_on_unsave();
