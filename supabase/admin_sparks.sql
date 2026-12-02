-- Administrative adjustments reuse the existing ledger and its balance lock.
begin;
create table if not exists public.esc_admin_spark_audit (
  request_id uuid primary key,
  admin_id uuid not null references auth.users(id),
  user_id uuid not null references auth.users(id),
  amount bigint not null check (amount <> 0),
  reason text not null check (char_length(trim(reason)) between 3 and 500),
  created_at timestamptz not null default now()
);
alter table public.esc_admin_spark_audit enable row level security;
revoke all on public.esc_admin_spark_audit from public, anon, authenticated;
create or replace function public.esc_admin_sparks_adjust(p_user uuid,p_amount bigint,p_reason text,p_request uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare prior public.esc_admin_spark_audit%rowtype; result bigint; actor uuid:=auth.uid();
begin
 if actor is distinct from '5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid then raise exception 'access denied' using errcode='42501'; end if;
 if p_user is null or p_request is null or p_amount is null or p_amount=0 or abs(p_amount)>1000000 or p_reason is null or char_length(trim(p_reason)) not between 3 and 500 then raise exception 'invalid adjustment'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,779005));
 select * into prior from public.esc_admin_spark_audit where request_id=p_request;
 if found then
  if prior.admin_id<>actor or prior.user_id<>p_user or prior.amount<>p_amount or prior.reason<>trim(p_reason) then raise exception 'request conflict'; end if;
  return public.esc_spark_change(p_user,p_amount,'admin_adjustment',p_request);
 end if;
 result:=public.esc_spark_change(p_user,p_amount,'admin_adjustment',p_request);
 insert into public.esc_admin_spark_audit(request_id,admin_id,user_id,amount,reason) values(p_request,actor,p_user,p_amount,trim(p_reason));
 return result;
end $$;
revoke all on function public.esc_admin_sparks_adjust(uuid,bigint,text,uuid) from public,anon;
grant execute on function public.esc_admin_sparks_adjust(uuid,bigint,text,uuid) to authenticated;
create or replace function public.esc_admin_find_users(p_query text)
returns table(user_id uuid,alias text,name text) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is distinct from '5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid then raise exception 'access denied' using errcode='42501'; end if;
 if char_length(trim(coalesce(p_query,'')))<2 then return; end if;
 return query select p.user_id,p.alias,p.name from public.esc_public_profiles p where p.alias ilike '%'||trim(p_query)||'%' or p.name ilike '%'||trim(p_query)||'%' order by p.alias nulls last limit 30;
end $$;
create or replace function public.esc_admin_spark_history() returns table(admin_id uuid,user_id uuid,alias text,amount bigint,reason text,created_at timestamptz) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is distinct from '5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid then raise exception 'access denied' using errcode='42501'; end if;
 return query select a.admin_id,a.user_id,coalesce(p.alias,p.name,'Автор'),a.amount,a.reason,a.created_at from public.esc_admin_spark_audit a left join public.esc_public_profiles p on p.user_id=a.user_id order by a.created_at desc limit 100;
end $$;
revoke all on function public.esc_admin_find_users(text),public.esc_admin_spark_history() from public,anon;
grant execute on function public.esc_admin_find_users(text),public.esc_admin_spark_history() to authenticated;
commit;
