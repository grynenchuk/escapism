begin;

alter table public.esc_author_books
  add column if not exists character_board_width integer not null default 1600
    check (character_board_width >= 1600),
  add column if not exists character_board_height integer not null default 1200
    check (character_board_height >= 1200);

create or replace function public.esc_book_expand_character_board(
  p_book uuid,
  p_width integer,
  p_height integer,
  p_positions jsonb
)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  old_width integer;
  old_height integer;
  expected_count integer;
  updated_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select character_board_width, character_board_height
    into old_width, old_height
    from public.esc_author_books
    where id = p_book and author_id = (select auth.uid())
    for update;

  if not found then
    raise exception 'Manuscript not found or not owned by caller';
  end if;

  if p_width <= old_width or p_height <= old_height
      or jsonb_typeof(p_positions) <> 'array' then
    raise exception 'Invalid character board expansion';
  end if;

  select count(*) into expected_count
    from public.esc_book_characters
    where book_id = p_book and author_id = (select auth.uid());

  if jsonb_array_length(p_positions) <> expected_count then
    raise exception 'Character positions are incomplete';
  end if;

  update public.esc_author_books
    set character_board_width = p_width,
        character_board_height = p_height,
        updated_at = now()
    where id = p_book and author_id = (select auth.uid());

  update public.esc_book_characters as character
    set board_x = position.board_x,
        board_y = position.board_y,
        updated_at = now()
    from jsonb_to_recordset(p_positions) as position(id uuid, board_x numeric, board_y numeric)
    where character.id = position.id
      and character.book_id = p_book
      and character.author_id = (select auth.uid());

  get diagnostics updated_count = row_count;
  if updated_count <> expected_count then
    raise exception 'Character positions could not be saved';
  end if;
end;
$$;

revoke all on function public.esc_book_expand_character_board(uuid, integer, integer, jsonb) from public;
grant execute on function public.esc_book_expand_character_board(uuid, integer, integer, jsonb) to authenticated;

commit;
