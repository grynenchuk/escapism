-- Enforce valid direction/genre pairs for newly published public posts.
-- Legacy records were backfilled with their old direction and a neutral genre.
alter table public.esc_public_posts
  drop constraint if exists esc_public_posts_literary_classification_check,
  add constraint esc_public_posts_literary_classification_check
  check (
    (literary_direction is null and literary_genre is null)
    or (literary_direction = 'poetry' and literary_genre = any(array['lyrical','philosophical','civic','war','nature','love','urban','humor','haiku','free_verse','other']::text[]))
    or (literary_direction = 'prose' and literary_genre = any(array['fantasy','science_fiction','detective','romance','contemporary','historical','adventure','horror','psychological','other']::text[]))
    or (literary_direction = 'essay' and literary_genre = any(array['personal','cultural','documentary','philosophical','other']::text[]))
    or (literary_direction = 'criticism' and literary_genre = any(array['review','analysis','literary_process','other']::text[]))
    or (literary_direction = 'fanfiction' and literary_genre = any(array['books','film_tv','games','anime','other']::text[]))
    or (literary_direction = 'literary_blog' and literary_genre = any(array['book_blog','reviews','author_diary','industry','other']::text[]))
    or (literary_direction = 'drama' and literary_genre = any(array['drama','comedy','tragedy','other']::text[]))
    or (literary_direction = 'translation' and literary_genre = any(array['poetry','prose','classic','other']::text[]))
    or (literary_direction = 'general' and literary_genre = any(array['reflection','question','announcement','proposal','personal_note','other']::text[]))
  );

drop policy if exists esc_posts_insert on public.esc_public_posts;
create policy esc_posts_insert on public.esc_public_posts
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and literary_direction is not null
    and literary_genre is not null
    and exists (
      select 1 from public.esc_public_profiles p
      where p.user_id = (select auth.uid()) and p.is_public
    )
  );
