create table if not exists public.esc_book_views (
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  primary key (book_id, user_id)
);

create index if not exists esc_book_views_user_idx
  on public.esc_book_views (user_id, book_id);

alter table public.esc_book_views enable row level security;
revoke all on public.esc_book_views from anon, public, authenticated;

create or replace function public.esc_book_engagement_counts(p_books uuid[])
returns table(book_id uuid, view_count bigint, library_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select b.id,
         count(distinct v.user_id)::bigint,
         count(distinct s.user_id)::bigint
  from public.esc_author_books b
  left join public.esc_book_views v on v.book_id = b.id
  left join public.esc_book_saves s on s.book_id = b.id
  where b.id = any(coalesce(p_books, '{}'::uuid[]))
    and (
      b.author_id = (select auth.uid())
      or (
        b.status = 'published'
        and exists (
          select 1 from public.esc_public_profiles p
          where p.user_id = b.author_id and p.is_public
        )
      )
    )
  group by b.id;
$$;

create or replace function public.esc_book_register_view(p_book uuid)
returns table(view_count bigint, library_count bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_author uuid;
  v_status text;
  v_visible boolean;
begin
  if v_user is null then
    raise exception 'authentication required';
  end if;

  select b.author_id, b.status, coalesce(p.is_public, false)
    into v_author, v_status, v_visible
  from public.esc_author_books b
  left join public.esc_public_profiles p on p.user_id = b.author_id
  where b.id = p_book;

  if not found then
    raise exception 'book unavailable';
  end if;
  if v_author <> v_user and (v_status <> 'published' or not v_visible) then
    raise exception 'book unavailable';
  end if;

  insert into public.esc_book_views(book_id, user_id)
  values (p_book, v_user)
  on conflict (book_id, user_id)
  do update set last_viewed_at = now();

  return query
    select (select count(*)::bigint from public.esc_book_views v where v.book_id = p_book),
           (select count(*)::bigint from public.esc_book_saves s where s.book_id = p_book);
end;
$$;

revoke all on function public.esc_book_engagement_counts(uuid[]) from public, anon;
revoke all on function public.esc_book_register_view(uuid) from public, anon;
grant execute on function public.esc_book_engagement_counts(uuid[]) to authenticated;
grant execute on function public.esc_book_register_view(uuid) to authenticated;
