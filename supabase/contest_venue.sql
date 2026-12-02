begin;
alter table public.esc_community_contests add column if not exists venue text check(venue is null or venue in ('Escapism','Telegram','Instagram','Facebook','Інше'));
grant insert(venue) on public.esc_community_contests to authenticated;
create or replace function public.esc_contest_search_v2(p_min_fee numeric default null,p_max_fee numeric default null,p_min_prize numeric default null,p_max_prize numeric default null,p_rounds integer default null,p_order text default 'newest',p_mine boolean default false) returns table(id uuid,owner_id uuid,title text,conditions text,topic text,fee numeric,prize numeric,capacity integer,image text,created_at timestamptz,entry_count bigint,joined boolean,rounds integer,venue text) language sql stable security definer set search_path='' as $$select c.id,c.owner_id,c.title,c.conditions,c.topic,c.fee,c.prize,c.capacity,c.image,c.created_at,(select count(*) from public.esc_contest_entries e where e.contest_id=c.id),exists(select 1 from public.esc_contest_entries e where e.contest_id=c.id and e.user_id=auth.uid()),c.rounds,c.venue from public.esc_community_contests c where auth.uid() is not null and (not p_mine or c.owner_id=auth.uid() or exists(select 1 from public.esc_contest_entries e where e.contest_id=c.id and e.user_id=auth.uid())) and (p_min_fee is null or c.fee>=p_min_fee) and (p_max_fee is null or c.fee<=p_max_fee) and (p_min_prize is null or c.prize>=p_min_prize) and (p_max_prize is null or c.prize<=p_max_prize) and (p_rounds is null or c.rounds=p_rounds) order by case when p_order='oldest' then c.created_at end asc,case when p_order<>'oldest' then c.created_at end desc,c.id limit 200$$;
revoke all on function public.esc_contest_search_v2(numeric,numeric,numeric,numeric,integer,text,boolean) from public,anon;
grant execute on function public.esc_contest_search_v2(numeric,numeric,numeric,numeric,integer,text,boolean) to authenticated;
create or replace function public.esc_create_contest_v2(p_title text,p_conditions text,p_topic text,p_fee numeric,p_prize numeric,p_capacity integer,p_rounds integer,p_image text,p_join boolean,p_venue text) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid; u uuid:=auth.uid();
begin
 if u is null then raise exception 'authentication required';end if;
 insert into public.esc_community_contests(owner_id,title,conditions,topic,fee,prize,capacity,rounds,image,venue) values(u,p_title,p_conditions,p_topic,p_fee,p_prize,p_capacity,p_rounds,p_image,p_venue) returning id into new_id;
 if coalesce(p_join,false) then perform public.esc_contest_join(new_id,true);end if;
 return new_id;
end$$;
revoke all on function public.esc_create_contest_v2(text,text,text,numeric,numeric,integer,integer,text,boolean,text) from public,anon;
grant execute on function public.esc_create_contest_v2(text,text,text,numeric,numeric,integer,integer,text,boolean,text) to authenticated;

commit;
