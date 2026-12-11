-- Apply after the migrations in the selected Supabase project's SQL Editor.
-- Requires pg_cron support in the project. All times are UTC.
create extension if not exists pg_cron;
select cron.schedule('mts-control-daily','0 11 * * *',$$select private.daily_automation();$$);
-- 11:00 UTC = 08:00 America/Sao_Paulo (UTC-3).
-- Verify: select jobid,jobname,schedule,active from cron.job where jobname='mts-control-daily';
-- Verify runs: select * from cron.job_run_details order by start_time desc limit 10;
