-- Buyer's agent on client links + homes updates to the agent (David 2026-12-21, plan https://claude.ai/artifact/NoyUCPQKDeTNNiVCWt7Xzx).
-- The agent's card (name, brokerage, email, phone, license, small photo) lives in the client file itself (comparisons.data -> agent),
-- set by staff under File details. These columns keep the BUYER's own yes and what the agent has already been told.
-- Nothing goes to the agent unless the buyer turns updates on (agent_on). Never any loan, credit or income numbers.
-- Also: listing_reads.kind = 'address' marks an address lookup (RentCast), for its monthly cap (RENTCAST_MAX_MONTH, default 50).
-- Run once in the Supabase SQL editor (paste all of it, click Run). Safe to run again.
alter table public.compare_homes add column if not exists agent_on boolean not null default false;  -- the buyer's switch
alter table public.compare_homes add column if not exists agent_on_at timestamptz;                  -- when they last turned it on or off
alter table public.compare_homes add column if not exists agent_token uuid not null default gen_random_uuid(); -- for the agent's "already seen" link
alter table public.compare_homes add column if not exists agent_sent jsonb not null default '{}'::jsonb;  -- { homeKey: { pinned, pre } } already emailed
alter table public.compare_homes add column if not exists agent_seen jsonb not null default '[]'::jsonb; -- homeKeys the agent marked "already seen"
alter table public.compare_homes add column if not exists agent_pre jsonb not null default '[]'::jsonb;  -- homeKeys the buyer asked pre-approval for
alter table public.compare_homes add column if not exists agent_dirty_at timestamptz;     -- something changed the agent may need to hear about
alter table public.compare_homes add column if not exists agent_notified_at timestamptz;  -- last email to the agent (one an hour at most)
alter table public.compare_homes add column if not exists agent_log jsonb not null default '[]'::jsonb;  -- last 20 events for the staff view
create index if not exists compare_homes_agent_idx on public.compare_homes (agent_dirty_at) where agent_on and agent_dirty_at is not null;

alter table public.listing_reads add column if not exists kind text not null default 'read';
create index if not exists listing_reads_kind_idx on public.listing_reads (kind, created_at);

notify pgrst, 'reload schema';
