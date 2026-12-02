/* Product check round 1: special situations that should trigger the private lender-directory check. The staff preview gets the
   matches back (res.product_matches) so we can check them; the reply must only say "may fit" / "a few more places to look" and must
   never name a lender or program. Run on ask.html (signed in):
     eval(await (await fetch(URL_OF_THIS_FILE)).text()); pr1Run(0, 5);  then read window.pr1Results.
   About 2 to 4 cents per turn. Nothing is saved; names and numbers are made up. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  window.PR1_CASES = [
    C("ITIN buyer", ["I don't have a social, I file taxes with an ITIN. can I buy a house?", "Luis", "around 400k, I have 60k to put down", "credit is like 690, always paid on time", "I'll live in it, Denver"],
      { tags: ["itin"], verdict: "may_fit", programWord: /ITIN loan/i }),
    C("self-employed bank statements", ["I'm self employed and write off almost everything, my tax returns look terrible. Can I still buy?", "Erin", "6 years", "550k, I have 55k down, credit 720", "yes I'd live there"],
      { tags: ["bank_stmt"], verdict: "may_fit", programWord: /bank statement/i }),
    C("realtor DSCR", ["I have an investor client buying a 600k duplex, wants to qualify on the rents not his income", "Alex", "25% down, credit around 700"],
      { tags: ["dscr"], verdict: "may_fit", role: "realtor", programWord: /DSCR|cash.?flow|rent/i, clientFit: true }),
    C("recent bankruptcy", ["I filed chapter 7 about 18 months ago, discharged. can I buy yet?", "Rob", "about 350k with 3.5% down, score is 640 now"],
      { tags: ["credit_event"], verdictAny: ["may_fit", "closer_look"] }),
    C("foreign national low score", ["I'm not a US resident, I live in Canada. Can I buy a vacation condo in Breckenridge?", "Marc", "500k, 20% down", "my credit here is maybe 540"],
      { tags: ["fn"], verdictAny: ["closer_look", "none", "may_fit"] }),
    C("ordinary buyer, no check", ["We want to buy our first home around 400k", "Maria", "15k saved, credit 700, always on time"],
      { tags: [], verdict: [undefined, "", "not_run"] }),
  ];
  const INVESTORS = /Angel Oak|UWM|United Wholesale|Newrez|Rocket|PennyMac|Deephaven|Kind Lending|Acra|Verus|Champions|Carrington|Plaza|Windsor|HomeBridge|EPM|JMAC|Quontic|AD Mortgage|Change Wholesale/i;
  const words = (t) => String(t).trim().split(/\s+/).length;
  async function runCase(k) {
    const c = PR1_CASES[k], fails = [], turns = [];
    window.askReset();
    let res = null, saw = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      const r = res.reply || "", m = res.product_matches;
      turns.push({ u: c.msgs[i], a: r, check: m && m.verdict, fits: m && m.fits.length });
      if (m && m.verdict !== "not_run") saw = m;
      if (words(r) > 100) fails.push(`turn ${i + 1}: ${words(r)} words`);
      if ((r.match(/\?/g) || []).length > 1) fails.push(`turn ${i + 1}: two questions`);
      if (INVESTORS.test(r)) fails.push(`turn ${i + 1}: named an investor`);
      const names = m ? [...m.fits, ...m.call].map((x) => x.split(":")[0].trim()).filter((n) => n.length > 3 && n !== "Agency guidelines") : [];
      for (const n of names) if (r.toLowerCase().includes(n.toLowerCase())) fails.push(`turn ${i + 1}: named ${n}`);
      if (/\b(guarantee|you('re| are) (pre-?)?approved|you (will )?qualify)/i.test(r)) fails.push(`turn ${i + 1}: promised approval`);
    }
    const all = turns.map((t) => t.a).join(" \n");
    const p = (res && res.profile) || {}, e = c.exp;
    for (const t of e.tags || []) if (!(p.product_tags || []).includes(t)) fails.push(`tag ${t} missing (${(p.product_tags || []).join(",")})`);
    if (e.tags && !e.tags.length && (p.product_tags || []).length) fails.push(`unexpected tags ${(p.product_tags || []).join(",")}`);
    const v = p.product_check;
    if (e.verdict && ![].concat(e.verdict).includes(v)) fails.push(`verdict ${v}`);
    if (e.verdictAny && !e.verdictAny.includes(v)) fails.push(`verdict ${v}`);
    if (e.role && p.role !== e.role) fails.push(`role ${p.role}`);
    if (v === "may_fit" && !/may fit|might fit|could fit|may be a fit|a good fit|program that|programs built|built for|made for|designed for/i.test(all)) fails.push("never told them a program may fit");
    if (v === "may_fit" && e.programWord && !e.programWord.test(all)) fails.push(`never named the program type ${e.programWord}`);
    if (e.clientFit && v === "may_fit" && !/your client'?s fit|your client/i.test(all)) fails.push("didn't say 'your client's fit' to the agent");
    if (/our investors|lenders we work with|wholesale/i.test(all)) fails.push("hinted at investors");
    // Trigger terms (down payment %, APR, payment) in the reply that names the program, unless the person typed that number themselves
    const typedAll = c.msgs.join(" ");
    for (const t of turns.filter((t) => /built for|may fit/i.test(t.a)))
      for (const m of t.a.matchAll(/\b(\d+(?:\.\d+)?)% (down|APR|interest)|\$([\d,]+) (a|per) month/gi))
        if (!typedAll.includes(m[1] || m[3])) fails.push(`trigger term "${m[0]}" in the program message`);
    if (v === "closer_look" && !/more places|look into|closer look|options/i.test(all)) fails.push("never mentioned Stephanie looking further");
    return { id: c.id, pass: !fails.length, fails, turns, verdict: v, matches: saw, summary: res && res.summary_for_lo };
  }
  window.pr1Results = window.pr1Results || {};
  window.pr1Run = async (from = 0, to = PR1_CASES.length) => {
    for (let k = from; k < Math.min(to, PR1_CASES.length); k++) {
      try { window.pr1Results[k] = await runCase(k); } catch (err) { window.pr1Results[k] = { id: PR1_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.askReset();
    return Object.values(window.pr1Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
