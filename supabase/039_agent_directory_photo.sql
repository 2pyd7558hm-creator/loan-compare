-- Agent photos from Surefire (2026-12-23): Surefire's agent list v2 has a photo_url for some agents. Surefire goes away in
-- spring, so we keep our own small private copy (a 160px picture) with each agent in the staff-only directory instead of
-- linking to Surefire's copy. Picking that agent on Agent pages carries the photo onto their new page.
--
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.

alter table public.agent_directory add column if not exists photo text check (photo is null or length(photo) < 200000);
alter table public.agent_directory add column if not exists photo_source text;

notify pgrst, 'reload schema';
