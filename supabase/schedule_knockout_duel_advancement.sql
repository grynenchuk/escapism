select cron.schedule(
 'esc-contest-knockout-resolve',
 '*/5 * * * *',
 $$select public.esc_contest_knockout_resolve_expired(c.id)
  from public.esc_community_contests c
  where c.round_format='knockout' and c.workflow_stage='accepting'
   and exists(select 1 from public.esc_contest_submissions s
    where s.contest_id=c.id and s.publication_group is not null and s.publication_pair is not null
     and s.duel_published_at<=now()-interval '24 hours')$$
);
