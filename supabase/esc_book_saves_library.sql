create table if not exists public.esc_book_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create index if not exists esc_book_saves_user_created_idx
  on public.esc_book_saves (user_id, created_at desc);

alter table public.esc_book_saves enable row level security;
revoke all on public.esc_book_saves from anon, public;
grant select, insert, delete on public.esc_book_saves to authenticated;

drop policy if exists "Users read own saved books" on public.esc_book_saves;
create policy "Users read own saved books"
  on public.esc_book_saves for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users save published visible books" on public.esc_book_saves;
create policy "Users save published visible books"
  on public.esc_book_saves for insert to authenticated
  with check (
    auth.uid() = user_id and exists (
      select 1 from public.esc_author_books b
      join public.esc_public_profiles p on p.user_id = b.author_id
      where b.id = book_id and b.status = 'published' and p.is_public = true
    )
  );

drop policy if exists "Users remove own saved books" on public.esc_book_saves;
create policy "Users remove own saved books"
  on public.esc_book_saves for delete to authenticated
  using (auth.uid() = user_id);
