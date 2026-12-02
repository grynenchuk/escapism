create or replace function public.esc_create_contest(p_title text,p_conditions text,p_topic text,p_fee numeric,p_prize numeric,p_capacity integer,p_rounds integer,p_image text,p_join boolean default false) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid; u uuid:=auth.uid();
begin
 if u is null then raise exception 'authentication required';end if;
 insert into public.esc_community_contests(owner_id,title,conditions,topic,fee,prize,capacity,rounds,image) values(u,p_title,p_conditions,p_topic,p_fee,p_prize,p_capacity,p_rounds,p_image) returning id into new_id;
 if coalesce(p_join,false) then perform public.esc_contest_join(new_id,true);end if;
 return new_id;
end$$;
revoke all on function public.esc_create_contest(text,text,text,numeric,numeric,integer,integer,text,boolean) from public,anon;
grant execute on function public.esc_create_contest(text,text,text,numeric,numeric,integer,integer,text,boolean) to authenticated;
