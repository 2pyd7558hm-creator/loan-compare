-- One reminder email about 2 hours before a chat. none, sending, sent, skipped, failed or moved. Safe to run again.
alter table public.sched_bookings add column if not exists remind_mail text not null default 'none';
