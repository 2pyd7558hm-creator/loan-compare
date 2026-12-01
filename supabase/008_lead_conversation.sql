-- Website leads: keep a copy of the chat with each lead so Stephanie knows what was discussed.
-- Phone numbers, emails and SSNs are removed from the copy in the browser before it's sent.
alter table public.web_leads add column if not exists conversation text;
