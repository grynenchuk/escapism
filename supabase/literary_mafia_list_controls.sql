-- Return only caller-specific room controls; never expose role/action data in the lobby list.
begin;
create or replace function public.esc_lit_mafia_list()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'sign in required'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.scheduled_at desc),'[]'::jsonb) into result from (
  select r.id,r.title,r.creator_id,coalesce(cp.alias,cp.name,'Автор') creator_alias,r.scheduled_at,r.max_players,r.status,r.phase,r.round_no,r.phase_ends_at,r.winner,r.created_at,
   (select count(*) from public.esc_lit_mafia_players p where p.room_id=r.id and p.status in ('interested','playing','eliminated'))::integer participant_count,
   (select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,'alias',coalesce(pp.alias,pp.name,'Автор'),'status',p.status) order by p.joined_at),'[]'::jsonb) from public.esc_lit_mafia_players p join public.esc_public_profiles pp on pp.user_id=p.user_id and pp.is_public where p.room_id=r.id and p.status in ('interested','playing','eliminated')) players,
   exists(select 1 from public.esc_lit_mafia_players mine where mine.room_id=r.id and mine.user_id=u and mine.status in ('interested','playing','eliminated')) is_joined, (r.creator_id=u or r.moderator_id=u) is_moderator, r.creator_id=u is_creator
  from public.esc_lit_mafia_rooms r left join public.esc_public_profiles cp on cp.user_id=r.creator_id and cp.is_public
  where r.status in ('scheduled','playing') or (r.status in ('finished','cancelled') and (r.creator_id=u or exists(select 1 from public.esc_lit_mafia_players m where m.room_id=r.id and m.user_id=u) or r.created_at>now()-interval '7 days'))
  order by case when r.status in ('scheduled','playing') then 0 else 1 end,r.scheduled_at desc limit 100
 ) x;
 return result;
end $$;
revoke all on function public.esc_lit_mafia_list() from public,anon;
grant execute on function public.esc_lit_mafia_list() to authenticated;
commit;
