alter table public.esc_author_books
  add column if not exists literary_direction text,
  add column if not exists literary_genre text;

alter table public.esc_author_books
  drop constraint if exists esc_author_books_literary_direction_check,
  add constraint esc_author_books_literary_direction_check
    check (literary_direction is null or literary_direction = any(array['poetry','prose','essay','fanfiction','drama','translation','criticism','other']::text[])),
  drop constraint if exists esc_author_books_literary_genre_check,
  add constraint esc_author_books_literary_genre_check
    check (literary_genre is null or char_length(literary_genre) between 1 and 40);
