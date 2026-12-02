begin;

alter table public.esc_event_interests
  add column if not exists reminder_sent_at timestamptz;

create table if not exists public.esc_literary_event_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  event_id uuid not null references public.esc_literary_event_imports(id) on delete cascade,
  created_at timestamptz not null default now(),
  reminder_sent_at timestamptz,
  primary key (user_id, event_id)
);

alter table public.esc_literary_event_saves enable row level security;
revoke all on public.esc_literary_event_saves from public, anon, authenticated;
grant select, insert, delete on public.esc_literary_event_saves to authenticated;

drop policy if exists literary_event_saves_own_read on public.esc_literary_event_saves;
create policy literary_event_saves_own_read on public.esc_literary_event_saves
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists literary_event_saves_own_insert on public.esc_literary_event_saves;
create policy literary_event_saves_own_insert on public.esc_literary_event_saves
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists literary_event_saves_own_delete on public.esc_literary_event_saves;
create policy literary_event_saves_own_delete on public.esc_literary_event_saves
  for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.esc_queue_event_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare queued integer := 0;
begin
  with due as (
    select i.user_id, i.public_event_id as event_id, e.title, e.starts_at, e.location,
      'public'::text as kind
    from public.esc_event_interests i
    join public.esc_public_events e on e.id = i.public_event_id
    where i.public_event_id is not null and i.reminder_sent_at is null
      and e.starts_at > now() + interval '23 hours 45 minutes'
      and e.starts_at <= now() + interval '24 hours'
    union all
    select i.user_id, i.group_event_id, e.title, e.starts_at, e.location,
      'group'::text
    from public.esc_event_interests i
    join public.esc_lit_group_events e on e.id = i.group_event_id
    where i.group_event_id is not null and i.reminder_sent_at is null
      and e.starts_at > now() + interval '23 hours 45 minutes'
      and e.starts_at <= now() + interval '24 hours'
    union all
    select s.user_id, s.event_id, e.title, e.starts_at, coalesce(nullif(e.location,''),e.city),
      'curated'::text
    from public.esc_literary_event_saves s
    join public.esc_literary_event_imports e on e.id = s.event_id
    where s.reminder_sent_at is null
      and e.starts_at > now() + interval '23 hours 45 minutes'
      and e.starts_at <= now() + interval '24 hours'
  ), inserted as (
    insert into public.esc_push_queue(recipient, category, event_key, body, page)
    select d.user_id, 'invitations',
      'esc_event_reminder:' || d.kind || ':' || d.event_id::text || ':' || d.user_id::text,
      left('Нагадування: завтра подія «' || d.title || '»' ||
        case when coalesce(d.location,'') <> '' then ' · ' || d.location else '' end, 160),
      'notifications'
    from due d
    on conflict (event_key) do nothing
    returning event_key
  )
  select count(*) into queued from inserted;

  update public.esc_event_interests i set reminder_sent_at = now()
  from public.esc_public_events e
  where i.public_event_id = e.id and i.reminder_sent_at is null
    and e.starts_at > now() + interval '23 hours 45 minutes'
    and e.starts_at <= now() + interval '24 hours';
  update public.esc_event_interests i set reminder_sent_at = now()
  from public.esc_lit_group_events e
  where i.group_event_id = e.id and i.reminder_sent_at is null
    and e.starts_at > now() + interval '23 hours 45 minutes'
    and e.starts_at <= now() + interval '24 hours';
  update public.esc_literary_event_saves s set reminder_sent_at = now()
  from public.esc_literary_event_imports e
  where s.event_id = e.id and s.reminder_sent_at is null
    and e.starts_at > now() + interval '23 hours 45 minutes'
    and e.starts_at <= now() + interval '24 hours';

  return queued;
end;
$$;

revoke all on function public.esc_queue_event_reminders() from public, anon, authenticated;
grant execute on function public.esc_queue_event_reminders() to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'esc-event-reminders';
select cron.schedule('esc-event-reminders', '*/10 * * * *',
  $$select public.esc_queue_event_reminders()$$);

commit;
