-- Website chat, per day (Denver days): volume, how long people stayed, fast lane share, wait and estimated AI cost.
-- Read-only. Run in Supabase > SQL Editor. Fast lane went on 2026-12-09 (secret CHAT_QUICK_LANE=true; set it to false to switch back).
-- Cost estimate: about 1.8 cents for a normal-speed reply and twice that at fast speed (Opus 5.5, cached instructions, ~220 written tokens).
select day,
  sum(n) filter (where kind = 'chat_all')                                     as messages,
  count(*) filter (where kind = 'chat_session')                               as chats,
  round(sum(n) filter (where kind = 'chat_session')::numeric
        / nullif(count(*) filter (where kind = 'chat_session'), 0), 1)        as msgs_per_chat,
  round(100.0 * count(*) filter (where kind = 'chat_session' and n = 1)
        / nullif(count(*) filter (where kind = 'chat_session'), 0))           as pct_one_msg_chats,
  sum(n) filter (where kind = 'lead_all')                                     as leads,
  sum(n) filter (where kind = 'stat_quick')                                   as fast_lane_replies,
  round(sum(n) filter (where kind = 'stat_wait_ms')::numeric
        / nullif(sum(n) filter (where kind = 'stat_replies'), 0) / 1000, 1)   as avg_wait_sec,
  round((coalesce(sum(n) filter (where kind = 'stat_calls_normal'), 0) * 1.8
       + coalesce(sum(n) filter (where kind = 'stat_calls_fast'), 0) * 3.6) / 100, 2) as est_ai_dollars
from ask_usage group by day order by day;
