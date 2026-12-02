begin;

create table if not exists public.esc_author_books (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text not null default '' check (char_length(description) <= 8000),
  cover text check (cover is null or char_length(cover) <= 500000),
  publication_mode text not null default 'online' check (publication_mode in ('online','external','both')),
  publisher text not null default '' check (char_length(publisher) <= 180),
  edition_info text not null default '' check (char_length(edition_info) <= 1000),
  isbn text not null default '' check (char_length(isbn) <= 32),
  purchase_url text not null default '' check (purchase_url = '' or purchase_url ~ '^https://'),
  status text not null default 'draft' check (status in ('draft','published')),
  rights_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists esc_author_books_public_idx on public.esc_author_books(status, updated_at desc);

create table if not exists public.esc_book_chapters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 180),
  body text not null default '' check (char_length(body) <= 1000000),
  sort_order integer not null default 0 check (sort_order >= 0),
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(book_id, sort_order)
);
create index if not exists esc_book_chapters_order_idx on public.esc_book_chapters(book_id, sort_order);

create table if not exists public.esc_book_characters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  role text not null default '' check (char_length(role) <= 120),
  description text not null default '' check (char_length(description) <= 3000),
  arc text not null default '' check (char_length(arc) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.esc_book_character_links (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.esc_author_books(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  from_character uuid not null references public.esc_book_characters(id) on delete cascade,
  to_character uuid not null references public.esc_book_characters(id) on delete cascade,
  relation text not null check (char_length(trim(relation)) between 1 and 120),
  check (from_character <> to_character)
);

create table if not exists public.esc_writing_sessions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid references public.esc_author_books(id) on delete cascade,
  chapter_id uuid references public.esc_book_chapters(id) on delete set null,
  written_on date not null default current_date,
  words_added integer not null default 0 check (words_added between 0 and 50000),
  minutes integer not null default 0 check (minutes between 0 and 1440),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists esc_writing_sessions_day_idx on public.esc_writing_sessions(author_id, written_on desc);

create table if not exists public.esc_literary_articles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('interview','review','analysis','contemporary_literature','essay','craft','news','other')),
  title text not null check (char_length(trim(title)) between 1 and 180),
  excerpt text not null default '' check (char_length(excerpt) <= 800),
  body text not null default '' check (char_length(body) <= 30000),
  cover text check (cover is null or char_length(cover) <= 500000),
  literary_direction text not null default 'literary_blog' check (literary_direction in ('essay','criticism','literary_blog')),
  literary_genre text not null default 'other' check (char_length(literary_genre) between 1 and 40),
  status text not null default 'draft' check (status in ('draft','published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists esc_literary_articles_feed_idx on public.esc_literary_articles(status, published_at desc);

create table if not exists public.esc_professional_offers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profession text not null check (char_length(trim(profession)) between 2 and 120),
  role text not null default 'other' check (role in ('editor','proofreader','critic','publisher','translator','writing_mentor','specialist','other')),
  specialties text[] not null default '{}',
  offer text not null default '' check (char_length(offer) <= 2000),
  contact_url text not null default '' check (contact_url = '' or contact_url ~ '^https://'),
  is_active boolean not null default false,
  updated_at timestamptz not null default now(),
  check (cardinality(specialties) <= 20)
);
create index if not exists esc_professional_offers_active_idx on public.esc_professional_offers(is_active, role);

alter table public.esc_author_books enable row level security;
alter table public.esc_book_chapters enable row level security;
alter table public.esc_book_characters enable row level security;
alter table public.esc_book_character_links enable row level security;
alter table public.esc_writing_sessions enable row level security;
alter table public.esc_literary_articles enable row level security;
alter table public.esc_professional_offers enable row level security;

revoke all on public.esc_author_books, public.esc_book_chapters, public.esc_book_characters,
  public.esc_book_character_links, public.esc_writing_sessions, public.esc_literary_articles,
  public.esc_professional_offers from public, anon, authenticated;
grant select, insert, update, delete on public.esc_author_books to authenticated;
grant select, insert, update, delete on public.esc_book_chapters to authenticated;
grant select, insert, update, delete on public.esc_book_characters to authenticated;
grant select, insert, update, delete on public.esc_book_character_links to authenticated;
grant select, insert, delete on public.esc_writing_sessions to authenticated;
grant select, insert, update, delete on public.esc_literary_articles to authenticated;
grant select, insert, update, delete on public.esc_professional_offers to authenticated;

drop policy if exists esc_books_read on public.esc_author_books;
create policy esc_books_read on public.esc_author_books for select to authenticated using (
  author_id=(select auth.uid()) or (status='published' and exists(select 1 from public.esc_public_profiles p where p.user_id=author_id and p.is_public))
);
drop policy if exists esc_books_insert on public.esc_author_books;
create policy esc_books_insert on public.esc_author_books for insert to authenticated with check (
  author_id=(select auth.uid()) and (status='draft' or exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public))
);
drop policy if exists esc_books_update on public.esc_author_books;
create policy esc_books_update on public.esc_author_books for update to authenticated using (author_id=(select auth.uid())) with check (
  author_id=(select auth.uid()) and (status='draft' or exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public))
);
drop policy if exists esc_books_delete on public.esc_author_books;
create policy esc_books_delete on public.esc_author_books for delete to authenticated using (author_id=(select auth.uid()));

drop policy if exists esc_book_chapters_read on public.esc_book_chapters;
create policy esc_book_chapters_read on public.esc_book_chapters for select to authenticated using (
  author_id=(select auth.uid()) or (status='published' and exists(select 1 from public.esc_author_books b join public.esc_public_profiles p on p.user_id=b.author_id where b.id=esc_book_chapters.book_id and b.author_id=esc_book_chapters.author_id and b.status='published' and p.is_public))
);
drop policy if exists esc_book_chapters_insert on public.esc_book_chapters;
create policy esc_book_chapters_insert on public.esc_book_chapters for insert to authenticated with check (
  author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid()))
);
drop policy if exists esc_book_chapters_update on public.esc_book_chapters;
create policy esc_book_chapters_update on public.esc_book_chapters for update to authenticated using (author_id=(select auth.uid())) with check (
  author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid()))
);
drop policy if exists esc_book_chapters_delete on public.esc_book_chapters;
create policy esc_book_chapters_delete on public.esc_book_chapters for delete to authenticated using (author_id=(select auth.uid()));

drop policy if exists esc_book_characters_owner on public.esc_book_characters;
create policy esc_book_characters_owner on public.esc_book_characters for all to authenticated using (
  author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid()))
) with check (author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid())));
drop policy if exists esc_book_character_links_owner on public.esc_book_character_links;
create policy esc_book_character_links_owner on public.esc_book_character_links for all to authenticated using (
  author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid()))
) with check (author_id=(select auth.uid()) and exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid()))
  and exists(select 1 from public.esc_book_characters a where a.id=esc_book_character_links.from_character and a.book_id=esc_book_character_links.book_id and a.author_id=(select auth.uid()))
  and exists(select 1 from public.esc_book_characters z where z.id=esc_book_character_links.to_character and z.book_id=esc_book_character_links.book_id and z.author_id=(select auth.uid())));

drop policy if exists esc_writing_sessions_owner on public.esc_writing_sessions;
create policy esc_writing_sessions_owner on public.esc_writing_sessions for all to authenticated using (author_id=(select auth.uid())) with check (
  author_id=(select auth.uid()) and (book_id is null or exists(select 1 from public.esc_author_books b where b.id=book_id and b.author_id=(select auth.uid())))
);

drop policy if exists esc_articles_read on public.esc_literary_articles;
create policy esc_articles_read on public.esc_literary_articles for select to authenticated using (
  author_id=(select auth.uid()) or (status='published' and exists(select 1 from public.esc_public_profiles p where p.user_id=author_id and p.is_public))
);
drop policy if exists esc_articles_insert on public.esc_literary_articles;
create policy esc_articles_insert on public.esc_literary_articles for insert to authenticated with check (
  author_id=(select auth.uid()) and (status='draft' or exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public))
);
drop policy if exists esc_articles_update on public.esc_literary_articles;
create policy esc_articles_update on public.esc_literary_articles for update to authenticated using (author_id=(select auth.uid())) with check (
  author_id=(select auth.uid()) and (status='draft' or exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public))
);
drop policy if exists esc_articles_delete on public.esc_literary_articles;
create policy esc_articles_delete on public.esc_literary_articles for delete to authenticated using (author_id=(select auth.uid()));

drop policy if exists esc_professional_offers_read on public.esc_professional_offers;
create policy esc_professional_offers_read on public.esc_professional_offers for select to authenticated using (
  user_id=(select auth.uid()) or (is_active and exists(select 1 from public.esc_public_profiles p where p.user_id=user_id and p.is_public))
);
drop policy if exists esc_professional_offers_write on public.esc_professional_offers;
create policy esc_professional_offers_write on public.esc_professional_offers for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));

create or replace function public.esc_book_save_chapter(p_book uuid,p_chapter uuid,p_title text,p_body text,p_order integer,p_status text,p_written_on date default current_date)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); chapter_id uuid:=p_chapter; old_words integer:=0; new_words integer; prior_status text;
begin
  if u is null or p_book is null or char_length(coalesce(p_title,''))>180 or char_length(coalesce(p_body,''))>1000000 or p_order<0 or p_status not in ('draft','published') then raise exception 'invalid chapter'; end if;
  -- Save access is based on ownership. Public visibility is still constrained by
  -- esc_book_chapters_read, which requires both the book and author profile to be public.
  if not exists(select 1 from public.esc_author_books b where b.id=p_book and b.author_id=u) then raise exception 'book owner mismatch' using errcode='42501'; end if;
  if p_chapter is not null then
    select case when trim(body)='' then 0 else coalesce(array_length(regexp_split_to_array(trim(body), E'\\s+'),1),0) end,status into old_words,prior_status from public.esc_book_chapters where id=p_chapter and book_id=p_book and author_id=u for update;
    if not found then raise exception 'chapter unavailable'; end if;
  end if;
  new_words:=case when trim(coalesce(p_body,''))='' then 0 else coalesce(array_length(regexp_split_to_array(trim(p_body), E'\\s+'),1),0) end;
  if p_chapter is null then
    insert into public.esc_book_chapters(book_id,author_id,title,body,sort_order,status) values(p_book,u,trim(coalesce(p_title,'')),coalesce(p_body,''),p_order,p_status) returning id into chapter_id;
  else
    update public.esc_book_chapters set title=trim(coalesce(p_title,'')),body=coalesce(p_body,''),sort_order=p_order,status=p_status,updated_at=now() where id=p_chapter and author_id=u;
  end if;
  if new_words>old_words then
    insert into public.esc_writing_sessions(author_id,book_id,chapter_id,written_on,words_added) values(u,p_book,chapter_id,coalesce(p_written_on,current_date),least(new_words-old_words,50000));
  end if;
  return chapter_id;
end $$;
revoke all on function public.esc_book_save_chapter(uuid,uuid,text,text,integer,text,date) from public,anon;
grant execute on function public.esc_book_save_chapter(uuid,uuid,text,text,integer,text,date) to authenticated;

commit;
