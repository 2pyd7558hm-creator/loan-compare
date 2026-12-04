-- Quick start templates for Loan options ("Choose a common comparison..."). Staff can edit, add and delete them in the workspace (Manage).
-- Each option's rate is stored as a difference from option A's rate (rate_adj), and down_pct null means "same as option A".
create table if not exists public.option_templates (
  id uuid primary key default gen_random_uuid(),
  slug text unique,                              -- built-in ones keep a short code the Assistant uses (starter, down, points, convfha, term, convfhava)
  name text not null unique,                     -- what shows in the Quick start list
  options jsonb not null default '[]'::jsonb,    -- [{name, type: conv|fha|va|jumbo, term, arm, rate_adj, points, down_pct}]
  sort int not null default 100,
  updated_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.option_templates enable row level security;
drop policy if exists "staff manage option templates" on public.option_templates;
create policy "staff manage option templates" on public.option_templates
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
revoke all on public.option_templates from anon;
grant select, insert, update, delete on public.option_templates to authenticated;
drop trigger if exists option_templates_touch on public.option_templates;
create trigger option_templates_touch before update on public.option_templates
  for each row execute function public.touch_updated_at();

-- The six that came with the page (December 2026)
insert into public.option_templates (slug, name, sort, options) values
  ('starter', 'Conventional 3% vs 5% vs FHA 3.5%', 10, '[{"name":"Conventional - 3% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":3},{"name":"Conventional - 5% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":5},{"name":"FHA - 3.5% down","type":"fha","term":30,"arm":0,"rate_adj":-0.25,"points":0,"down_pct":3.5}]'::jsonb),
  ('down', 'Down payment: 5% vs 10% vs 20%', 20, '[{"name":"5% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":5},{"name":"10% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":10},{"name":"20% down - no PMI","type":"conv","term":30,"arm":0,"rate_adj":-0.125,"points":0,"down_pct":20}]'::jsonb),
  ('points', 'Points: none vs 1 vs 2', 30, '[{"name":"No points","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":null},{"name":"1 point","type":"conv","term":30,"arm":0,"rate_adj":-0.25,"points":1,"down_pct":null},{"name":"2 points","type":"conv","term":30,"arm":0,"rate_adj":-0.5,"points":2,"down_pct":null}]'::jsonb),
  ('convfha', 'Conventional vs FHA', 40, '[{"name":"Conventional - 5% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":5},{"name":"FHA - 3.5% down","type":"fha","term":30,"arm":0,"rate_adj":-0.25,"points":0,"down_pct":3.5}]'::jsonb),
  ('term', '30-year vs 15-year', 50, '[{"name":"30-year fixed","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":null},{"name":"15-year fixed","type":"conv","term":15,"arm":0,"rate_adj":-0.5,"points":0,"down_pct":null}]'::jsonb),
  ('convfhava', 'Conventional vs FHA vs VA', 60, '[{"name":"Conventional - 5% down","type":"conv","term":30,"arm":0,"rate_adj":0,"points":0,"down_pct":5},{"name":"FHA - 3.5% down","type":"fha","term":30,"arm":0,"rate_adj":-0.25,"points":0,"down_pct":3.5},{"name":"VA - 0% down","type":"va","term":30,"arm":0,"rate_adj":-0.375,"points":0,"down_pct":0}]'::jsonb)
on conflict (name) do nothing;
notify pgrst, 'reload schema';
