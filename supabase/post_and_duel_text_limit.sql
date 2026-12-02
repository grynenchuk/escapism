begin;
do $migration$
declare
  item record;
begin
  for item in
    select conrelid::regclass as relation, conname, pg_get_constraintdef(oid) as definition
    from pg_constraint
    where connamespace = 'public'::regnamespace
      and conname in ('esc_public_posts_body_check','esc_duels_challenger_text_check',
        'esc_duels_opponent_text_check','esc_lit_group_posts_body_check',
        'esc_weekly_duel_entries_poem_check','esc_open_duel_calls_creator_text_check')
      and pg_get_constraintdef(oid) like '%12000%'
  loop
    execute format('alter table %s drop constraint %I, add constraint %I %s',
      item.relation,item.conname,item.conname,replace(item.definition,'12000','30000'));
  end loop;
  for item in
    select pg_get_functiondef(oid) as definition from pg_proc
    where oid in ('public.esc_duel_respond(uuid,boolean,text)'::regprocedure,
      'public.esc_weekly_duel_join(uuid,text)'::regprocedure,
      'public.esc_duel_open_join(uuid,text)'::regprocedure,
      'public.esc_duel_open_create(text,text,integer)'::regprocedure,
      'public.esc_group_post_edit(uuid,text)'::regprocedure,
      'public.esc_post_edit(uuid,text,text,text)'::regprocedure)
      and prosrc like '%12000%'
  loop
    execute replace(item.definition,'12000','30000');
  end loop;
end
$migration$;
commit;
