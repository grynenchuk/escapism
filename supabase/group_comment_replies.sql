begin;
alter table public.esc_group_post_comments add column if not exists reply_to_id uuid;
create unique index if not exists esc_group_comments_id_post_idx on public.esc_group_post_comments(id, post_id);
do $$ begin
 if not exists (select 1 from pg_constraint where conname='esc_group_comment_reply_same_post_fk' and conrelid='public.esc_group_post_comments'::regclass) then
  alter table public.esc_group_post_comments add constraint esc_group_comment_reply_same_post_fk foreign key (reply_to_id,post_id) references public.esc_group_post_comments(id,post_id) on delete cascade;
 end if;
end $$;
create index if not exists esc_group_comment_reply_to_idx on public.esc_group_post_comments(reply_to_id) where reply_to_id is not null;
commit;
