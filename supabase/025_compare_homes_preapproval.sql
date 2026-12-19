-- Compare homes "Get pre-approved for this home" (David 2026-12-19): when the client last asked, so a double tap
-- doesn't email Stephanie twice. Run once in the Supabase SQL editor. Safe to run again.
alter table public.compare_homes add column if not exists preapprove_at timestamptz;
