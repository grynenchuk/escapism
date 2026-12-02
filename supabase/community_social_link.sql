-- Optional public social link for a community, editable by its owner.
begin;
alter table public.esc_literary_communities add column if not exists social_url text not null default '';
alter table public.esc_literary_communities drop constraint if exists esc_lit_social_url_check;
alter table public.esc_literary_communities add constraint esc_lit_social_url_check check (char_length(social_url)<=500 and (social_url='' or social_url ~* '^https?://[^[:space:]]+$'));
grant insert(social_url), update(social_url) on public.esc_literary_communities to authenticated;
commit;
