-- Dellivery NDR Rescue: Sub-daily Scheduler Reference Migration
-- Active in Supabase project sfvolqjnlhbflalbjbqu (ap-south-1).
-- Prerequisites (run once via Vault without committing secrets):
--   SELECT vault.create_secret('<PRODUCTION_APP_URL>', 'dellivery_app_url', 'Production Vercel base URL');
--   SELECT vault.create_secret('<CRON_SECRET>', 'dellivery_cron_secret', 'Bearer secret for cron endpoints');

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- TMS NDR polling every 10 minutes
SELECT cron.schedule(
  'dellivery-tms-sync',
  '*/10 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dellivery_app_url') || '/api/sync/tms?pages=1',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dellivery_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Single polite reminder processing every 15 minutes
SELECT cron.schedule(
  'dellivery-reminders',
  '*/15 * * * *',
  $$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dellivery_app_url') || '/api/reminders/process',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dellivery_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);
