-- Run AFTER all migrations, in project vajcmakbtknxyawwynfq.
-- Create two secrets in Supabase Vault before running this file:
-- mts_project_url = https://vajcmakbtknxyawwynfq.supabase.co
-- mts_cron_secret = the SAME MTS_CRON_SECRET deployed to billing-push.
-- Never put the service_role key or VAPID private key in a frontend variable.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create or replace function private.billing_cron_tick() returns void
language plpgsql security definer set search_path='' as $$
declare project_url text;cron_secret text;
begin
 perform pg_advisory_xact_lock(hashtext('mts-billing-cron'));
 perform private.daily_automation();
 select decrypted_secret into project_url from vault.decrypted_secrets where name='mts_project_url';
 select decrypted_secret into cron_secret from vault.decrypted_secrets where name='mts_cron_secret';
 if project_url is null or cron_secret is null then raise warning 'Configure mts_project_url e mts_cron_secret no Vault para enviar Web Push';return;end if;
 if project_url<>'https://vajcmakbtknxyawwynfq.supabase.co' then raise exception 'Projeto Supabase divergente';end if;
 perform net.http_post(url:=project_url||'/functions/v1/billing-push',headers:=jsonb_build_object('Content-Type','application/json','x-mts-cron-secret',cron_secret),body:='{"action":"dispatch"}'::jsonb,timeout_milliseconds:=45000);
end $$;
revoke all on function private.billing_cron_tick() from public,anon,authenticated;
-- Replace ONLY the old MTS scheduler. Other application jobs remain intact.
do $$declare j bigint;begin for j in select jobid from cron.job where jobname in ('mts-control-daily','mts-control-billing') loop perform cron.unschedule(j);end loop;end $$;
select cron.schedule('mts-control-billing','*/15 * * * *','select private.billing_cron_tick();');
-- Cron ticks every 15 minutes. Preference time and day offsets are checked in São Paulo.
-- Check: select jobname,schedule,active from cron.job where jobname='mts-control-billing';
-- Check: select status,return_message,start_time from cron.job_run_details order by start_time desc limit 10;
-- Check delivery COUNTS (no private endpoints): select status,count(*) from notification_deliveries group by status;
