begin;

alter table public.esc_book_characters
  add column if not exists board_x numeric(5,2) check (board_x is null or board_x between 0 and 100),
  add column if not exists board_y numeric(5,2) check (board_y is null or board_y between 0 and 100);

alter table public.esc_book_character_links
  add column if not exists importance smallint not null default 2 check (importance between 1 and 3);

create table if not exists public.esc_book_outline_nodes (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid,
  node_type text not null check (node_type in ('part','chapter','subchapter')),
  title text not null check (char_length(trim(title)) between 1 and 180),
  summary text not null default '' check (char_length(summary) <= 3000),
  sort_order integer not null default 0 check (sort_order >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, book_id, author_id),
  foreign key (parent_id, book_id, author_id)
    references public.esc_book_outline_nodes(id, book_id, author_id)
    on delete cascade
);

create index if not exists esc_book_outline_order_idx
  on public.esc_book_outline_nodes(book_id, author_id, sort_order, created_at);

alter table public.esc_book_outline_nodes enable row level security;
revoke all on public.esc_book_outline_nodes from public, anon, authenticated;
grant select, insert, update, delete on public.esc_book_outline_nodes to authenticated;

drop policy if exists esc_book_outline_owner on public.esc_book_outline_nodes;
create policy esc_book_outline_owner
  on public.esc_book_outline_nodes for all to authenticated
  using (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.esc_author_books b
      where b.id = book_id and b.author_id = (select auth.uid())
    )
  )
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.esc_author_books b
      where b.id = book_id and b.author_id = (select auth.uid())
    )
  );

commit;
