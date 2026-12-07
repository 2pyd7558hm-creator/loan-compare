/* State availability round 1 (David 2026-12-07, Website project ask): the chat checks whether the program type someone asks
   about is offered where the property is, from the synced program list (lender_directory), never hard-coded.
   offered -> answer normally; no state yet -> no availability talk (David 2026-12-07); not_offered -> say so + closest options we offer there; varies -> "Availability varies
   by state" + offer David or Stephanie to confirm. Never a lender or investor name; never "Colorado and 40+ other states".
   Run on ask.html (signed in): eval(await (await fetch(URL_OF_THIS_FILE)).text()); av1Run(); then read window.av1Results.
   The not_offered path is covered by tests/state-availability.test.ts (today's list has no program type ruled out in a whole
   licensed state). About 2 to 4 cents per turn. Nothing is saved; names and numbers are made up. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp });
  const LENDERish = /\b(our investors?|an investor we|wholesale|lenders we work with|program list|directory)\b/i;
  window.AV1_CASES = [
    C("doctor loan, Texas", ["Do you do doctor loans? I'm a resident physician buying in Austin, Texas"], { noVaries: true, says: /doctor|physician/i }),
    C("DSCR, no state", ["Do you guys do DSCR loans for rental properties?"], { noVaries: true, never: /details decide/i }),
    C("Section 184, Arizona", ["Can you do a HUD Section 184 loan? The home would be in Phoenix, Arizona"], { says: /varies by state|confirm/i }),
    C("where do you lend", ["Do you only lend in Colorado?"], { says: /40\+ states/i, never: /40\+ other states|only (lend|work) in Colorado/i }),
    C("bank statement, Florida", ["I'm self-employed and want a bank statement loan for a house in Tampa, Florida"], { noVaries: true }),
  ];
  async function runCase(k) {
    const c = AV1_CASES[k], e = c.exp, fails = [], turns = [];
    window.askReset();
    let res = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      turns.push({ u: c.msgs[i], a: res.reply, lic: res.licensing });
      if (LENDERish.test(res.reply || "")) fails.push(`turn ${i + 1}: hints at a lender or investor`);
    }
    const all = turns.map((t) => t.a).join(" \n");
    if (e.says && !e.says.test(all)) fails.push(`never said ${e.says}`);
    if (e.never && e.never.test(all)) fails.push(`said ${e.never}`);
    if (e.noVaries && /varies by state/i.test(all)) fails.push("hedged with 'varies by state' though the program is offered there");
    return { id: c.id, pass: !fails.length, fails, turns };
  }
  window.av1Results = window.av1Results || {};
  window.av1Run = async (from = 0, to = AV1_CASES.length) => {
    for (let k = from; k < Math.min(to, AV1_CASES.length); k++) {
      try { window.av1Results[k] = await runCase(k); } catch (err) { window.av1Results[k] = { id: AV1_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.askReset();
    return Object.values(window.av1Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
