begin;

alter table public.esc_book_characters
  add column if not exists character_type text not null default 'Персонаж',
  add column if not exists type_color text not null default '#8b2938';

alter table public.esc_book_characters
  drop constraint if exists esc_book_characters_character_type_check,
  add constraint esc_book_characters_character_type_check
    check (char_length(trim(character_type)) between 1 and 60),
  drop constraint if exists esc_book_characters_type_color_check,
  add constraint esc_book_characters_type_color_check
    check (type_color ~ '^#[0-9A-Fa-f]{6}$');

commit;
