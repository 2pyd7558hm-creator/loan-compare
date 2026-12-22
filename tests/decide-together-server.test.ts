// Run: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/decide-together-server.test.ts
// "Decide together" (David 2026-12-22): answers stay private until both are done, and only the basics are ever kept.
import { assert, assertEquals } from "jsr:@std/assert@1";
import { tgHomeAnswer, tgHomes, tgMoney, tgName, tgSendLines, tgSplit, tgView } from "../supabase/functions/draft-reader/index.ts";
const H = ["12 Elm St, Parker, CO|465000", "9 Oak Ct|515000"], M = { amount: 500, debts: [{ kind: "card", bal: 8400, rate: 22.9, pay: 250 }] };
const pts = (o: object) => ({ p: { pay: 0, commute: 0, yard: 0, school: 0, ready: 0, room: 0, ...o }, w: {}, done: true });
const row = (x = {}) => ({ name_a: "Maya", name_b: "Chris", key_a: "k1", key_b: "k2", homes: H, money: M, a_home: pts({ pay: 10 }), b_home: { ...pts({ yard: 6 }), done: false }, a_money: { x: { d0: 500 }, done: true }, b_money: { x: { d0: 100 }, done: false }, ours: { d0: 500, house: 0, save: 0, life: 0 }, rev: 3, a_ok: 3, b_ok: 2, sent: null, ...x });
Deno.test("the other person's answers never leave before both are done", () => {
  const a = JSON.stringify(tgView(row(), "a")), b = tgView(row(), "b");
  assert(!a.includes('"yard":6') && !a.includes('"d0":100') && !a.includes("k1") && !a.includes("k2"));
  assertEquals(b.other, { home: null, money: null }); assertEquals(b.otherDone, { home: true, money: true }); assertEquals(b.ours, null);
  const c = tgView(row({ b_home: pts({ yard: 10 }), b_money: { x: { d0: 500 }, done: true } }), "a");
  assertEquals(c.other.home!.p.yard, 10); assertEquals(c.yes, { a: true, b: false });
});
Deno.test("only a debt's kind, balance, rate and payment are kept", () => {
  assertEquals(tgMoney({ amount: 510, income: 9e4, debts: [{ kind: "Chase Visa 4111", lender: "Chase", account: "4111", bal: 8400, rate: 22.9, pay: 250 }, { kind: "car", bal: 14200, rate: 8.9, pay: 10 }] }), { amount: 500, debts: [{ kind: "other", bal: 8400, rate: 22.9, pay: 250 }] });
  assertEquals(tgMoney({ amount: "x", debts: "y" })!.debts, []); assertEquals(tgMoney(null), null);
  assertEquals(tgName("  Maya <b>4111</b> "), "Maya bb"); assertEquals(tgName("José-María O’Neil"), "José-María O’Neil");
});
Deno.test("points and splits always add up", () => {
  const h = tgHomeAnswer({ p: { pay: 9, yard: 9 }, w: { yard: H[1], pay: "nope", commute: 3 }, done: true }, H);
  assertEquals([h.p.pay, h.p.yard, h.done], [9, 1, true]); assertEquals(h.w, { yard: H[1] });
  assertEquals(tgHomeAnswer({ p: { pay: 3 }, done: true }, H).done, false);
  assertEquals(tgSplit({ d0: 400, house: 400, junk: 5 }, M), { x: { d0: 400, house: 100, save: 0, life: 0 }, full: true });
  assertEquals(tgHomes([H[0], H[0], 5, "<b>"]), null); assertEquals(tgHomes(H), H);
});
Deno.test("Stephanie gets a plan only when both said yes to this version", () => {
  const done = { b_home: pts({ yard: 10 }), b_money: { x: { d0: 500 }, done: true } };
  assertEquals(tgSendLines(row(done), "plan", ""), null);
  const t = tgSendLines(row({ ...done, b_ok: 3 }), "plan", "")!.join("\n"); assert(t.includes("$500 on the credit card ($8,400 at 22.9%"), t);
  assertEquals(tgSendLines(row(), "list", ""), null);
  const l = tgSendLines(row(done), "list", "")!.join("\n"); assert(l.includes("a yard") && !/Maya|Chris|10/.test(l), l);
  assert(tgSendLines(row(done), "pay", H[1])![0].includes("9 Oak Ct ($515,000)")); assertEquals(tgSendLines(row(done), "pay", "other|1"), null);
});
