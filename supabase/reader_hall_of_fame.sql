begin;

create function public.esc_reader_of_week()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 select jsonb_build_object(
  'user_id',p.user_id,
  'alias',p.alias,
  'name',p.name,
  'photo',p.photo,
  'books_read',activity.books_read,
  'last_read_at',activity.last_read_at
 ) into result
 from (
  select r.user_id,count(distinct r.book_id)::integer as books_read,max(r.updated_at) as last_read_at
  from public.esc_book_reading_progress r
  join public.esc_author_books b on b.id=r.book_id and b.status='published' and b.author_id<>r.user_id
  where r.updated_at>=now()-interval '7 days'
  group by r.user_id
 ) activity
 join public.esc_public_profiles p on p.user_id=activity.user_id and p.is_public
 order by activity.books_read desc,activity.last_read_at desc,p.user_id
 limit 1;
 return result;
end $$;

revoke all on function public.esc_reader_of_week() from public,anon,authenticated;
grant execute on function public.esc_reader_of_week() to authenticated;

commit;
