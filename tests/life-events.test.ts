// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/life-events.test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { lifeEventsBlock } from "../supabase/functions/draft-reader/index.ts";

Deno.test("no cards: nothing added", () => assertEquals(lifeEventsBlock([]), ""));
Deno.test("handoff alone adds nothing", () => assertEquals(lifeEventsBlock([{ slug: "handoff", title: "h", facts: "Not tax advice.", personal_line: "", helpers: "" }]), ""));
Deno.test("cards render with handoff, personal and helpers", () => {
  const t = lifeEventsBlock([
    { slug: "handoff", title: "h", facts: "Not tax advice.", personal_line: "", helpers: "" },
    { slug: "1031", title: "1031 exchanges", facts: "- 45 days to name options", personal_line: "David and Stephanie have done these.", helpers: "QI, CPA" },
    { slug: "gift", title: "Gift money", facts: "- Gift letter", personal_line: "", helpers: "" },
  ]);
  assert(t.includes("HANDOFF: Not tax advice."));
  assert(t.includes("TOPIC: 1031 exchanges\n- 45 days to name options\nPERSONAL: David and Stephanie have done these.\nHELPERS: QI, CPA"));
  assert(t.includes("TOPIC: Gift money\n- Gift letter\n"));
  assert(!t.includes("TOPIC: Gift money\n- Gift letter\nPERSONAL"));
});
