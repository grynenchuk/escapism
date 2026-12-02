-- Author supplied topic labels and private reader exclusions.
alter table public.esc_public_posts add column if not exists tags text[] not null default '{}'::text[];
alter table public.esc_public_posts drop constraint if exists esc_public_posts_tags_check;
alter table public.esc_public_posts add constraint esc_public_posts_tags_check check (
 cardinality(tags)<=8 and array_to_string(tags,',') ~ '^[[:alnum:]_А-Яа-яІіЇїЄєҐґʼ\- ,]*$'
 and coalesce(length(array_to_string(tags,',')),0)<=263
);
create index if not exists esc_public_posts_tags_idx on public.esc_public_posts using gin(tags);
create table if not exists public.esc_reader_muted_tags (
 user_id uuid primary key references auth.users(id) on delete cascade,
 tags text[] not null default '{}'::text[],
 updated_at timestamptz not null default now(),
 constraint esc_reader_muted_tags_limit check(cardinality(tags)<=50 and coalesce(length(array_to_string(tags,',')),0)<=1650)
);
alter table public.esc_reader_muted_tags enable row level security;
revoke all on public.esc_reader_muted_tags from anon,authenticated;
grant select,insert,update,delete on public.esc_reader_muted_tags to authenticated;
drop policy if exists esc_reader_muted_tags_own on public.esc_reader_muted_tags;
create policy esc_reader_muted_tags_own on public.esc_reader_muted_tags for all to authenticated
 using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create or replace function public.esc_post_edit_with_tags(p_id uuid,p_body text,p_feedback text,p_type text,p_tags text[])
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_tags is null or cardinality(p_tags)>8 then raise exception 'invalid tags'; end if;
 perform public.esc_post_edit(p_id,p_body,p_feedback,p_type);
 update public.esc_public_posts set tags=p_tags where id=p_id and user_id=auth.uid();
 if not found then raise exception 'post unavailable'; end if;
end$$;
revoke all on function public.esc_post_edit_with_tags(uuid,text,text,text,text[]) from public,anon;
grant execute on function public.esc_post_edit_with_tags(uuid,text,text,text,text[]) to authenticated;
