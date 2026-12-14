-- Chat quality tests: the runner no longer calls itself (Supabase limits function-to-function calls in one trace),
-- so the database timer nudges it every minute instead of every 2. Run once in the SQL editor.
select cron.alter_job((select jobid from cron.job where jobname = 'chat-tests-tick'), schedule := '* * * * *');
