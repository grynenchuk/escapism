-- Keep a community's own posts visible to its members even when the author's
-- personal profile is private. The social feed still requires membership.
create or replace function public.esc_joined_group_feed()
returns table(
  id uuid,
  community_id uuid,
  group_name text,
  group_photo text,
  author_id uuid,
  author_alias text,
  author_photo text,
  body text,
  image text,
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  attachment_size integer,
  created_at timestamptz,
  posted_as_community boolean
)
language sql stable set search_path = '' as $$
  select p.id,g.id,g.name,g.photo,p.author_id,a.alias,a.photo,p.body,p.image,
         p.attachment_path,p.attachment_name,p.attachment_mime,p.attachment_size,
         p.created_at,p.posted_as_community
  from public.esc_lit_group_posts p
  join public.esc_community_members m
    on m.community_id=p.community_id and m.user_id=(select auth.uid())
  join public.esc_literary_communities g on g.id=p.community_id
  left join public.esc_public_profiles a
    on a.user_id=p.author_id and a.is_public
  where (select auth.uid()) is not null
    and (p.posted_as_community or a.user_id is not null)
  order by p.created_at desc
  limit 100
$$;
revoke all on function public.esc_joined_group_feed() from public,anon;
grant execute on function public.esc_joined_group_feed() to authenticated;
