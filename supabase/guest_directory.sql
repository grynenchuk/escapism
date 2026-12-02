-- Read-only guest directory: only deliberately published content and public profiles.
begin;
create or replace function public.esc_guest_posts(p_offset integer default 0,p_order text default 'newest') returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'body',p.body,'image',p.image,'post_type',p.post_type,'created_at',p.created_at,'author_alias',a.alias,'author_photo',a.photo,'attachment_name',p.attachment_name,'likes',(select count(*) from public.esc_post_likes l where l.post_id=p.id),'comments',(select count(*) from public.esc_post_feedback f where f.post_id=p.id)) from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public order by case when p_order='popular' then (select count(*) from public.esc_post_likes l where l.post_id=p.id) end desc,p.created_at desc,p.id limit 20 offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
create or replace function public.esc_guest_events() returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',q.title,'details',q.details,'location',q.location,'starts_at',q.starts_at,'category',q.category,'group_name',q.group_name) from (select e.title,e.details,e.location,e.starts_at,e.category,null::text group_name from public.esc_public_events e join public.esc_public_profiles p on p.user_id=e.creator_id and p.is_public union all select e.title,e.details,e.location,e.starts_at,e.category,g.name from public.esc_lit_group_events e join public.esc_literary_communities g on g.id=e.community_id join public.esc_public_profiles p on p.user_id=g.owner_id and p.is_public) q order by (q.starts_at<now()),case when q.starts_at>=now() then q.starts_at end asc,case when q.starts_at<now() then q.starts_at end desc limit 100
$$;
create or replace function public.esc_guest_contests() returns setof jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',c.title,'conditions',c.conditions,'topic',c.topic,'fee',c.fee,'prize',c.prize,'capacity',c.capacity,'rounds',c.rounds,'venue',c.venue,'image',c.image,'created_at',c.created_at,'organizer',p.alias,'participants',(select count(*) from public.esc_contest_entries e where e.contest_id=c.id)) from public.esc_community_contests c join public.esc_public_profiles p on p.user_id=c.owner_id and p.is_public order by c.created_at desc limit 100
$$;
revoke all on function public.esc_guest_posts(integer,text),public.esc_guest_events(),public.esc_guest_contests() from public;
grant execute on function public.esc_guest_posts(integer,text),public.esc_guest_events(),public.esc_guest_contests() to anon,authenticated;
commit;
