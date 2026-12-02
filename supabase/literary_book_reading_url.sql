alter table public.esc_author_books add column if not exists reading_url text not null default '';
alter table public.esc_author_books drop constraint if exists esc_author_books_reading_url_https_check;
alter table public.esc_author_books add constraint esc_author_books_reading_url_https_check check (reading_url = '' or reading_url ~* '^https://');
