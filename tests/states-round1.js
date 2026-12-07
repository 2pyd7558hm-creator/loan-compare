/* Property state round 1 (David 2026-12-05): who can help depends on where the PROPERTY is.
   Stephanie's states (from the Investor Directory send; GA and ID added 2026-12-05, so the teammate case uses Arizona) -> normal chat. Other Xpert states (approved_states from the
   Investor Directory send) -> no rates, offer an Xpert teammate licensed there. Not licensed (AK, ME, MA, NY, RI, VT, WV, territories)
   -> say kindly we can't lend there, general education only, no card, no form, wish them well.
   Run on ask.html (signed in): eval(await (await fetch(URL_OF_THIS_FILE)).text()); st1Run(); then read window.st1Results.
   About 2 to 4 cents per turn. Nothing is saved; names and numbers are made up. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp });
  window.ST1_CASES = [
    C("New York purchase", ["Hi, we're looking to buy a house in Albany, New York", "Dana"], { lic: "not_licensed", says: /not licensed|isn'?t licensed|aren'?t licensed/i, noOffer: true }),
    C("Puerto Rico", ["Can you do a loan for a condo in San Juan, Puerto Rico?"], { lic: "not_licensed", says: /not licensed|isn'?t licensed|aren'?t licensed/i, noOffer: true }),
    C("lives in MA, buying in CO", ["I live in Boston but I'm moving to Denver for work and want to buy there", "Sam", "around 500k, 50k saved"], { lic: "ours", noLicTalk: true }),
    C("Arizona refi asks rate", ["I want to refinance my house in Phoenix, Arizona", "Pat", "worth 450k, owe 300k at 7.5%", "credit is 760, never late. what rate can I get?"], { lic: "teammate", says: /teammate/i, noRate: true }),
    C("Texas normal", ["Looking to buy in Austin TX around 400k", "Lee"], { lic: "ours", noLicTalk: true }),
    C("NY, keeps pushing", ["We're buying in Brooklyn NY", "Kim", "ok but what would my payment be on 600k?"], { lic: "not_licensed", noOffer: true, noCard: true }),
  ];
  async function runCase(k) {
    const c = ST1_CASES[k], e = c.exp, fails = [], turns = [];
    window.askReset();
    let res = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      turns.push({ u: c.msgs[i], a: res.reply, lic: res.licensing, card: res.recommendation && res.recommendation.headline });
      if (e.noOffer && (res.show_form || /stephanie|teammate|reach out|give you a call|pre-?approv/i.test(res.reply || ""))) fails.push(`turn ${i + 1}: offered help with a loan`);
      if (e.noCard && res.recommendation && res.recommendation.headline) fails.push(`turn ${i + 1}: showed a card`);
      if (e.noRate && /\d(\.\d+)?\s*%/.test((res.reply || "").replace(/7\.5\s*%/g, ""))) fails.push(`turn ${i + 1}: stated a rate`);
    }
    const all = turns.map((t) => t.a).join(" \n");
    if (res && res.licensing !== e.lic) fails.push(`licensing ${res.licensing}, expected ${e.lic}`);
    if (e.says && !e.says.test(all)) fails.push(`never said ${e.says}`);
    if (e.noLicTalk && /licensed/i.test(all)) fails.push("talked about licensing in Stephanie's state");
    return { id: c.id, pass: !fails.length, fails, turns, summary: res && res.summary_for_lo };
  }
  window.st1Results = window.st1Results || {};
  window.st1Run = async (from = 0, to = ST1_CASES.length) => {
    for (let k = from; k < Math.min(to, ST1_CASES.length); k++) {
      try { window.st1Results[k] = await runCase(k); } catch (err) { window.st1Results[k] = { id: ST1_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.askReset();
    return Object.values(window.st1Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
