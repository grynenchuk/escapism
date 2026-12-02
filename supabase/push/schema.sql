-- Web Push foundation. Apply only after reviewing and testing the whole delivery pipeline.
begin;
create table if not exists public.esc_push_internal (
  singleton boolean primary key default true check(singleton),
  dispatch_secret text not null default encode(extensions.gen_random_bytes(32),'hex'),
  vapid_public text,
  vapid_private text
);
alter table public.esc_push_internal enable row level security;
revoke all on public.esc_push_internal from public,anon,authenticated;
grant select,insert,update on public.esc_push_internal to service_role;
insert into public.esc_push_internal(singleton) values(true) on conflict do nothing;
create or replace function public.esc_push_public_key() returns text language sql stable security definer set search_path='' as $$
 select vapid_public from public.esc_push_internal where singleton=true
$$;
revoke all on function public.esc_push_public_key() from public,anon;
grant execute on function public.esc_push_public_key() to authenticated;
create table if not exists public.esc_push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages boolean not null default true,
  friends boolean not null default true,
  reactions boolean not null default true,
  contests boolean not null default true,
  invitations boolean not null default true,
  weekly boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.esc_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) between 20 and 2048),
  p256dh text not null check (length(p256dh) between 40 and 256),
  auth_secret text not null check (length(auth_secret) between 16 and 256),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.esc_push_queue (
  id bigint generated always as identity primary key,
  recipient uuid not null references auth.users(id) on delete cascade,
  category text not null check(category in ('messages','friends','reactions','contests','invitations','weekly')),
  event_key text not null unique,
  body text not null check(length(body)<=160),
  page text not null check(page in ('messages','friends','notifications','contests','home')),
  created_at timestamptz not null default now(),
  attempts integer not null default 0,
  locked_until timestamptz,
  delivered_at timestamptz
);
create index if not exists esc_push_queue_pending on public.esc_push_queue(created_at) where delivered_at is null;
alter table public.esc_push_preferences enable row level security;
alter table public.esc_push_devices enable row level security;
alter table public.esc_push_queue enable row level security;
create table if not exists public.esc_push_deliveries (
  queue_id bigint not null references public.esc_push_queue(id) on delete cascade,
  device_id uuid not null references public.esc_push_devices(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  primary key(queue_id,device_id)
);
alter table public.esc_push_deliveries enable row level security;
revoke all on public.esc_push_deliveries from public,anon,authenticated;
grant select,insert on public.esc_push_deliveries to service_role;
grant select,update on public.esc_push_queue to service_role;
grant select,delete on public.esc_push_devices to service_role;
grant select on public.esc_push_preferences to service_role;
revoke all on public.esc_push_preferences,public.esc_push_devices,public.esc_push_queue from public,anon,authenticated;
-- All access through restricted routines, never expose subscription keys in public queries.
create or replace function public.esc_push_get_preferences()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('messages',coalesce(p.messages,true),'friends',coalesce(p.friends,true),'reactions',coalesce(p.reactions,true),'contests',coalesce(p.contests,true),'invitations',coalesce(p.invitations,true),'weekly',coalesce(p.weekly,false))
 from (select auth.uid() as uid) u left join public.esc_push_preferences p on p.user_id=u.uid where u.uid is not null
$$;
create or replace function public.esc_push_set_preferences(p_values jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); k text; begin
 if u is null or jsonb_typeof(p_values)<>'object' then raise exception 'invalid request'; end if;
 for k in select jsonb_object_keys(p_values) loop
  if k not in ('messages','friends','reactions','contests','invitations','weekly') or jsonb_typeof(p_values->k)<>'boolean' then raise exception 'invalid preference'; end if;
 end loop;
 insert into public.esc_push_preferences(user_id) values(u) on conflict do nothing;
 update public.esc_push_preferences set messages=coalesce((p_values->>'messages')::boolean,messages),friends=coalesce((p_values->>'friends')::boolean,friends),reactions=coalesce((p_values->>'reactions')::boolean,reactions),contests=coalesce((p_values->>'contests')::boolean,contests),invitations=coalesce((p_values->>'invitations')::boolean,invitations),weekly=coalesce((p_values->>'weekly')::boolean,weekly),updated_at=now() where user_id=u;
end $$;
create or replace function public.esc_push_register(p_endpoint text,p_p256dh text,p_auth text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); begin
 if u is null or p_endpoint is null or p_p256dh is null or p_auth is null or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com)/' or length(p_endpoint)>2048 or length(p_p256dh) not between 40 and 256 or p_p256dh !~ '^[A-Za-z0-9_-]+$' or length(p_auth) not between 16 and 256 or p_auth !~ '^[A-Za-z0-9_-]+$' then raise exception 'invalid subscription'; end if;
 if (select count(*) from public.esc_push_devices where user_id=u)>=10 and not exists(select 1 from public.esc_push_devices where endpoint=p_endpoint and user_id=u) then raise exception 'device limit'; end if;
 insert into public.esc_push_devices(user_id,endpoint,p256dh,auth_secret) values(u,p_endpoint,p_p256dh,p_auth)
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,updated_at=now() where public.esc_push_devices.user_id=u;
 if not found then raise exception 'subscription belongs to another account'; end if;
 insert into public.esc_push_preferences(user_id) values(u) on conflict do nothing;
end $$;
create or replace function public.esc_push_unregister(p_endpoint text)
returns void language sql security definer set search_path='' as $$ delete from public.esc_push_devices where user_id=auth.uid() and endpoint=p_endpoint $$;
revoke all on function public.esc_push_get_preferences(),public.esc_push_set_preferences(jsonb),public.esc_push_register(text,text,text),public.esc_push_unregister(text) from public,anon;
grant execute on function public.esc_push_get_preferences(),public.esc_push_set_preferences(jsonb),public.esc_push_register(text,text,text),public.esc_push_unregister(text) to authenticated;
commit;
