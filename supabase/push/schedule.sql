-- Configure vault secret esc_push_dispatch_secret and deploy the dispatcher before scheduling.
-- JWT validation remains enabled; the function additionally validates x-esc-push-secret.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
do $$ begin
 if not exists(select 1 from public.esc_push_internal where singleton) then raise exception 'push secret is not initialized'; end if;
 if exists(select 1 from cron.job where jobname in ('esc-push-delivery','esc-push-weekly')) then raise exception 'push schedule already exists'; end if;
end $$;
select cron.schedule('esc-push-delivery','* * * * *',
 $job$select net.http_post(url:='https://ylkwawistcdgfyqksvum.supabase.co/functions/v1/esc-push-dispatch',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlsa3dhd2lzdGNkZ2Z5cWtzdnVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyOTgwMDIsImV4cCI6MjEwODg3NDAwMn0.WVsMgQ7htEHtMwrzu_eph5Gcrx78N-ZWK5GLUJMRRr4','x-esc-push-secret',(select dispatch_secret from public.esc_push_internal where singleton)),body:='{}'::jsonb)$job$);
select cron.schedule('esc-push-weekly','0 9 * * 1',$job$select public.esc_push_enqueue_weekly()$job$);
commit;
