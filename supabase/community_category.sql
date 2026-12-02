-- Community identity is independent of its online/local/nationwide format.
begin;
alter table public.esc_literary_communities add column if not exists community_type text;
alter table public.esc_literary_communities drop constraint if exists esc_lit_community_type_check;
alter table public.esc_literary_communities add constraint esc_lit_community_type_check check (community_type in ('literary','local','brand','venue','publisher'));
grant insert(community_type), update(community_type) on public.esc_literary_communities to authenticated;
commit;
