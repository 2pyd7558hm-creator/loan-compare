-- Our own confirmation email to the visitor, tracked apart from Stephanie's. Safe to run again.
alter table public.sched_bookings add column if not exists guest_mail text not null default 'none';
