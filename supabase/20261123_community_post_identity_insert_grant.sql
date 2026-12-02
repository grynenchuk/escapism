-- The posts table uses column-level INSERT grants. Allow clients to set the
-- community identity flag; the lit_post_write RLS policy limits true to owners.
grant insert (posted_as_community)
  on public.esc_lit_group_posts to authenticated;
