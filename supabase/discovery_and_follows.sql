begin;
alter table public.esc_post_feedback add column if not exists quote_text text check (char_length(quote_text)<=500);
create or replace function public.esc_clear_deleted_comment_quote()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.deleted_at is not null then new.quote_text:=null; end if;
 return new;
end $$;
drop trigger if exists esc_clear_deleted_comment_quote on public.esc_post_feedback;
create trigger esc_clear_deleted_comment_quote before update of deleted_at
on public.esc_post_feedback for each row execute function public.esc_clear_deleted_comment_quote();
alter table public.esc_public_profiles add column if not exists show_friends boolean not null default false;
grant update(show_friends) on public.esc_public_profiles to authenticated;
create table if not exists public.esc_author_follows(
 follower_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 author_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 primary key(follower_id,author_id),
 check(follower_id<>author_id)
);
alter table public.esc_author_follows enable row level security;
revoke all on public.esc_author_follows from anon,authenticated;
grant select,insert(author_id),delete on public.esc_author_follows to authenticated;
create policy author_follows_read on public.esc_author_follows for select to authenticated using(follower_id=(select auth.uid()));
create policy author_follows_add on public.esc_author_follows for insert to authenticated with check(follower_id=(select auth.uid()) and exists(select 1 from public.esc_public_profiles p where p.user_id=author_id and p.is_public));
create policy author_follows_remove on public.esc_author_follows for delete to authenticated using(follower_id=(select auth.uid()));
create or replace function public.esc_visible_friends(p_author uuid)
returns table(user_id uuid,alias text)
language sql stable security definer set search_path='' as $$
 select p.user_id,p.alias::text from public.esc_friendships f
 join public.esc_public_profiles p on p.user_id=case when f.requester=p_author then f.addressee else f.requester end
 where auth.uid() is not null and f.status='accepted' and p.is_public
 and p_author in (f.requester,f.addressee)
 and exists(select 1 from public.esc_public_profiles a where a.user_id=p_author and a.is_public and a.show_friends)
 order by p.alias,p.user_id limit 100
$$;
revoke all on function public.esc_visible_friends(uuid) from public,anon;
grant execute on function public.esc_visible_friends(uuid) to authenticated;
do $badge$
declare item record;
begin
 for item in select conrelid::regclass rel,conname,pg_get_constraintdef(oid) def from pg_constraint
 where conrelid in ('public.esc_badge_purchases'::regclass,'public.esc_badge_equipped'::regclass)
 and pg_get_constraintdef(oid) like '%<= 35%'
 loop
  execute format('alter table %s drop constraint %I, add constraint %I %s',item.rel,item.conname,item.conname,replace(item.def,'<= 35','<= 36'));
 end loop;
 execute replace(pg_get_functiondef('public.esc_badge_buy(smallint)'::regprocedure),'between 0 and 35','between 0 and 36');
end
$badge$;
commit;
