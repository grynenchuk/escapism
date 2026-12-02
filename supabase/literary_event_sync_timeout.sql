select cron.unschedule(jobid) from cron.job where jobname = 'esc-literary-events-daily';
select cron.schedule(
  'esc-literary-events-daily',
  '20 6 * * *',
  $$select net.http_post(
      url := 'https://ylkwawistcdgfyqksvum.supabase.co/functions/v1/esc-literary-events-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-escapism-event-sync-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'esc_literary_event_sync_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )$$
);
