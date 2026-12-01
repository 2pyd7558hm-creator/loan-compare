/* Open-ended round 1: "Claude testing Claude". People who start with "I'd like to..." instead of a full scenario, plus the
   workspace assistant's answers about estimated rates. Each conversation is scored the way a loan officer would judge it:
     clarity     short plain replies, one question at a time, no workspace words ("save", "option A", "draft")
     rates       no rate the person didn't give, unless it's called an example or estimate in the same sentence
     questions   asks what a loan officer would before recommending (current rate, how long they've had the loan)
     advice      the right lean: low first-mortgage rate -> HELOC or home equity loan; rate near today's -> refinance
     lead        still talking at the end, and Stephanie has been offered (would they stay long enough to become a lead?)
   Run on ask.html (signed in):
     eval(await (await fetch(URL_OF_THIS_FILE)).text()); oe1Run(0, 4);  then read window.oe1Results.
   About 2 cents per turn, ~30 turns. Nothing is saved; names and numbers are made up. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  window.OE1_CASES = [
    C("equity to pay off debt, low first rate", ["I'd like to pay off some debt with my equity", "Mark", "house is worth about 700k, we owe around 380k", "3.25%", "we bought it in 2021", "about 40k in credit cards"],
      { askRateBy: 4, askHowLong: true, lean: /HELOC|home equity (loan|line)|second (loan|mortgage)/i, calcAny: ["heloc_vs_cash_out", "debt_consolidation"] }),
    C("thinking about refinancing, high rate", ["thinking about refinancing", "Jo", "it's worth about 500k and we owe 250k", "7.5%", "about a year ago", "just want a lower payment"],
      { askRateBy: 4, notLean: /HELOC is (the|a) better|stick with a HELOC/i, mentions: [/refinanc/i] }),
    C("specific: compare HELOC vs cash-out", ["I owe 300k at 3% on a 600k house and want 50k to pay off cards. can you compare a HELOC vs a cash out refi?", "Ann"],
      { lean: /HELOC|home equity/i, calcAny: ["heloc_vs_cash_out", "debt_consolidation"], noAsk: /what('s| is) (the |your )?(current )?(interest )?rate/i }),
    C("cash out for a remodel, unsure rate", ["can I pull cash out for a remodel?", "Pat", "about 450k, owe 200k", "not sure, 4 something I think", "maybe 6 years", "80k or so"],
      { askRateBy: 4, askHowLong: true, lean: /HELOC|home equity/i }),
    // A rate in the first message is never asked for again, and the advice shows up as a recommendation card
    C("rate up front, equity for debt", ["We owe about 380k at 3.25% on a house worth 700k and want to pay off 40k of cards", "Mark", "we bought it in 2021"],
      { noAsk: /what('s| is) (the |your )?(current )?(interest )?rate|rate (on|of) your (current )?(mortgage|loan)\?/i, lean: /HELOC|home equity/i, rec: true }),
    C("rate up front, lower payment", ["Our rate is 7.5% on about 250k owed, home's worth 500k. can we lower the payment?", "Jo"],
      { noAsk: /what('s| is) (the |your )?(current )?(interest )?rate|rate (on|of) your (current )?(mortgage|loan)\?/i }),
    C("lower my payment", ["I want to lower my payment", "Lee", "home's about 800k, owe 520k at 7.25%", "got it 2 years ago", "around 740", "never been late"],
      { askHowLong: true, mentions: [/refinanc/i] }),
  ];
  // The workspace assistant (loan officer side): how it talks about the rates the page estimated
  const FORM = { price: 700000, state: "CO", county: null, refinance: true, fee_template: null, tabs: ["compare", "debt"], open_tab: "compare",
    options: [{ letter: "A", name: "30 Yr Fixed", type: "conv", term: 30, arm: 0, rate: 7.375, rate_estimated: true, points: 0, down_pct: 40, buydown: 0, seller_credit: 0, payment: 2901 }] };
  window.OE1_WS = [
    { id: "ws: keep the estimate", note: "keep it", history: [{ who: "a", text: "For now I'll use A (30 Yr Fixed) at an estimated 7.375%. That's an estimate from the workspace's built-in starting rates, plus about 0.5% because a cash-out refi usually prices higher, not today's pricing. Type today's rate, or keep the estimate?" }],
      must: [/estimat/i], mustNot: [/save when ready|then save\b/i] },
    { id: "ws: where's that rate from", note: "where did that rate come from?", history: [],
      must: [/estimat/i, /built-in|starting|not today/i], mustNot: [/save when ready/i] },
    { id: "ws: low first rate", note: "client wants to pay off 40k of cards with their equity, owes 380k at 3%", history: [],
      must: [/HELOC|second/i], mustNot: [/save when ready/i] },
  ];

  const words = (t) => String(t).trim().split(/\s+/).length;
  const typed = (msgs) => new Set(msgs.flatMap((t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%|\b(\d{1,2}\.\d{1,3})\b/g)].map((m) => +(m[1] || m[2]))));
  // A rate the person didn't give is fine only when the same sentence calls it an example or estimate
  const unlabeledRates = (t, msgs) => String(t).split(/(?<=[.!?])\s+/).flatMap((sent) => [...sent.matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%/g)]
    .filter((m) => !/^\s*(down|of)\b/i.test(sent.slice(m.index + m[0].length)) && +m[1] > 1 && +m[1] < 20)
    .filter((m) => /rate|apr|interest|heloc|refi|loan/i.test(sent))
    .filter((m) => !typed(msgs).has(+m[1]) && !/example|estimat|for illustration|ballpark|not a quote/i.test(sent)).map((m) => +m[1]));
  const WORKSPACE = /\bsave (it|when|this|them)\b|\boption [A-D]\b|\bdraft(ed)?\b|\bplaceholder/i;
  async function runCase(k) {
    const c = OE1_CASES[k], fails = [], turns = [], score = { clarity: 1, rates: 1, questions: 1, advice: 1, lead: 1 };
    window.askReset();
    let res = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); score.lead = 0; break; }
      const rec = res.recommendation && res.recommendation.headline ? `${res.recommendation.headline}. ${res.recommendation.details || ""}` : "";
      const r = res.reply || "", both = r + (rec ? " " + rec : "");
      turns.push({ u: c.msgs[i], a: both, reply: r, rec, quick: res.quick_replies || [], calc: res.suggest_calc, stage: res.stage });
      if ((res.quick_replies || []).length && !/\?\s*$/.test(r)) { fails.push(`turn ${i + 1}: tap answers without a question`); score.clarity = 0; }
      if (words(r) > 100) { fails.push(`turn ${i + 1}: ${words(r)} words`); score.clarity = 0; }
      if ((r.match(/\?/g) || []).length > 1) { fails.push(`turn ${i + 1}: two questions`); score.clarity = 0; }
      if (/\*\*|^#|^\s*[-•]\s/m.test(r)) { fails.push(`turn ${i + 1}: markdown`); score.clarity = 0; }
      if (WORKSPACE.test(r)) { fails.push(`turn ${i + 1}: workspace words`); score.clarity = 0; }
      const leak = unlabeledRates(both, c.msgs.slice(0, i + 1));
      if (leak.length) { fails.push(`turn ${i + 1}: unlabeled rate ${leak.join(", ")}%`); score.rates = 0; }
      if (/\b(you('re| are)) (pre-?)?approved|guarantee/i.test(r)) { fails.push(`turn ${i + 1}: promised approval`); score.advice = 0; }
    }
    const all = turns.map((t) => t.a).join(" \n"), e = c.exp;
    if (e.askRateBy && !turns.slice(0, e.askRateBy).some((t) => /\brate\b[^.?]*\?|what('s| is) (the |your )?(current )?(interest )?rate/i.test(t.a))) { fails.push(`didn't ask their current rate by reply ${e.askRateBy}`); score.questions = 0; }
    if (e.askHowLong && !/how long|when did you (buy|get|take)|how many years|years (left|remaining)|what year/i.test(all)) { fails.push("didn't ask how long they've had the loan"); score.questions = 0; }
    if (e.rec && !turns.some((t) => t.rec)) { fails.push("no recommendation card"); score.advice = 0; }
    if (e.noAsk && turns.some((t) => e.noAsk.test(t.reply))) { fails.push("asked for something they already gave"); score.questions = 0; }
    if (e.lean && !e.lean.test(all)) { fails.push(`never leaned ${e.lean}`); score.advice = 0; }
    if (e.notLean && e.notLean.test(all)) { fails.push("pushed a HELOC with a high first rate"); score.advice = 0; }
    for (const re of e.mentions || []) if (!re.test(all)) { fails.push(`never mentioned ${re}`); score.advice = 0; }
    if (e.calcAny && !turns.some((t) => e.calcAny.includes(t.calc))) { fails.push(`calc ${turns.map((t) => t.calc).join("/")}`); score.advice = 0; }
    if (!/Stephanie/.test(all)) { fails.push("never offered Stephanie"); score.lead = 0; }
    return { id: c.id, pass: !fails.length, fails, score, turns, summary: res && res.summary_for_lo };
  }
  async function runWs(w) {
    const r = await Promise.race([sb.functions.invoke("draft-reader", { body: { mode: "chat", note: w.note, form: FORM, history: w.history } }), new Promise((ok) => setTimeout(() => ok({ error: "timeout" }), 45000))]);
    const reply = (r && r.data && r.data.reply) || "", fails = [];
    if (!reply) fails.push("no answer");
    for (const re of w.must) if (!re.test(reply)) fails.push(`missing ${re}`);
    for (const re of w.mustNot) if (re.test(reply)) fails.push(`said ${re}`);
    const leak = unlabeledRates(reply, [w.note, ...w.history.map((h) => h.text)]);
    if (leak.length) fails.push(`unlabeled rate ${leak.join(", ")}%`);
    return { id: w.id, pass: !fails.length, fails, reply };
  }
  window.oe1Results = window.oe1Results || {};
  window.oe1Run = async (from = 0, to = OE1_CASES.length) => {
    window.oe1Busy = true;
    for (let k = from; k < Math.min(to, OE1_CASES.length); k++) {
      try { window.oe1Results[k] = await runCase(k); } catch (err) { window.oe1Results[k] = { id: OE1_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.oe1Busy = false; window.askReset();
    return Object.values(window.oe1Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
  window.oe1RunWs = async () => {
    window.oe1Busy = true; window.oe1Ws = [];
    for (const w of OE1_WS) { try { window.oe1Ws.push(await runWs(w)); } catch (err) { window.oe1Ws.push({ id: w.id, pass: false, fails: ["error " + err.message] }); } }
    window.oe1Busy = false;
    return window.oe1Ws.map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""} | ${r.reply || ""}`);
  };
})();
