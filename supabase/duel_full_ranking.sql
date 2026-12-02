-- Return every ranked duel participant so the UI can reveal the complete list.
do $migration$
declare
  definition text;
begin
  definition := pg_catalog.pg_get_functiondef('public.esc_duel_ranking(text)'::regprocedure);
  if pg_catalog.strpos(definition,'limit 50')>0 then
    definition := pg_catalog.replace(definition,'limit 50','');
    execute definition;
  end if;
end
$migration$;
