begin;
do $$
declare definition text; updated text;
begin
 select pg_get_functiondef('public.esc_push_capture()'::regprocedure) into definition;
 updated := replace(definition, ':esc_(0[1-9]|[12][0-9]|30):', ':esc_(0[1-9]|[1-5][0-9]|6[0-6]):');
 if updated=definition then raise exception 'Notification function has changed; update was not applied'; end if;
 execute updated;
end $$;
commit;
