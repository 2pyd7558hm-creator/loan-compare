-- Run when the scheduling window is connected (not before). Every 5 minutes: notices cancelled, moved or deleted chats, and catches up
-- any lead or email that didn't go out. The call carries nothing and returns nothing about anyone.
-- To stop it: select cron.unschedule('schedule-tidy');
select cron.schedule('schedule-tidy', '*/5 * * * *', $$
  select net.http_post(url := 'https://qrtyewmkarwtphcoqlko.supabase.co/functions/v1/schedule',
    headers := '{"Content-Type":"application/json"}'::jsonb, body := '{"action":"tidy"}'::jsonb, timeout_milliseconds := 60000);
$$);
