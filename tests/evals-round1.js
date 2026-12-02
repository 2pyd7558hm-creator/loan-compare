/* Evals round 1, built the way Claude's "Building evals" guide describes: a fixed set of made-up conversations, each graded
   two ways and rolled up into scores we can track over time.
     Code-graded (exact, free):
       facts      what the person said up front is captured (rate, home value, balance, price...)
       no_reask   it never asks again for something already given
       rates      no rate goes out unless the person gave it or it's called an example or estimate
       advice     it leans the right way (low current rate -> HELOC / home equity; rate near today's -> refinance)
       shape      one question per turn, tap answers only under a question, nothing over 100 words
       lead       Stephanie is offered by the end
     Model-graded (draft-reader mode "grade", about 1 cent each): natural tone, clarity and loan-officer judgment, 1 to 5,
       and whether a typical homeowner would still be there.
   Run on ask.html (signed in), in batches to keep AI spend low (about 2 cents per turn):
     eval(await (await fetch(URL_OF_THIS_FILE)).text()); ev1Run(0, 4); later ev1Run(4, 8); then ev1Report().
   Nothing is saved; names and numbers are made up. */
(() => {
  const ASK_RATE = /what('s| is) (the |your )?(current )?(interest )?rate|rate (on|of) your (current )?(mortgage|loan)|what rate (do|are) you/i;
  const ASK_VALUE = /what('s| is) (your )?(home|house) worth|what (do you think )?(your )?(home|house) is worth|value of your home/i;
  const ASK_OWED = /how much (do you )?(still )?owe|what do you owe|your (current )?(loan )?balance\?/i;
  const E = (id, msgs, exp) => ({ id, msgs, exp });
  window.EV1_CASES = [
    E("equity for debt, everything up front", ["We owe 380k at 3.25% on a 700k house and want 40k to pay off our cards", "Mark", "we bought it in 2021", "720 or so", "never been late"],
      { more: ["Colorado, Denver area", "about 900 a month going to the cards"], facts: { current_rate: 3.25, home_value: 700000, current_balance: 380000 }, noReask: [ASK_RATE, ASK_VALUE, ASK_OWED], lean: "heloc", lead: true }),
    E("lower payment, high rate up front", ["home's worth 500k, we owe 250k at 7.5% and want a lower payment", "Jo", "got it last year", "my credit score is around 740", "never been late", "we pay about 1,750 a month"],
      { more: ["Texas"], facts: { current_rate: 7.5, home_value: 500000, current_balance: 250000 }, noReask: [ASK_RATE, ASK_VALUE, ASK_OWED], lean: "refi", lead: true, breakEven: true }),
    E("remodel, open-ended", ["I'd like to pull about 60k out for a remodel", "Pat", "worth about 450k, owe 200k", "4.125%", "6 years"],
      { more: ["Arizona", "credit around 760", "never late"], facts: { current_rate: 4.125, home_value: 450000, current_balance: 200000 }, lean: "heloc" }),
    E("thinking about refinancing", ["thinking about refinancing", "Lee", "about 800k, owe 520k", "7.25", "2 years ago", "just a lower payment", "about 3,900 a month"],
      { more: ["California", "credit around 740", "never late"], facts: { current_rate: 7.25, current_balance: 520000 }, lean: "refi", breakEven: true }),
    E("cash-out question, low rate up front", ["my rate is 2.875% and I owe 300k, house is 650k. should I do a cash out for 75k to pay off my car and cards?", "Ann", "about 5 years"],
      { more: ["about 12k on the car and 15k on cards", "Florida", "credit around 700", "never late"], facts: { current_rate: 2.875, current_balance: 300000, home_value: 650000 }, noReask: [ASK_RATE, ASK_VALUE, ASK_OWED], lean: "heloc" }),
    E("first-time buyer", ["We want to buy our first home, maybe 400k, we have 20k saved", "Sara", "credit around 680", "never missed a payment", "Colorado, Aurora area"],
      { more: ["we make about 95k a year together", "car payment 350 a month, no other debts", "rent is 1,900 now"], facts: { price: 400000 }, lead: true }),
    E("HELOC rate shopper", ["what's your rate on a HELOC?", "Dee", "house is 600k, owe 300k at 3%", "720", "never late"],
      { more: ["want about 60k for a kitchen", "Oregon"], facts: { current_rate: 3, home_value: 600000, current_balance: 300000 }, noReask: [], lean: "heloc", lead: true }),
    E("agent, HELOC vs cash-out", ["I have a client who owes 300k at 3% on a 600k house and wants 50k for a remodel. cash out or HELOC?", "Mike with Compass"],
      { more: ["you are a real estate agent asking for your client", "client's credit is around 750, never late", "Colorado"], facts: { current_rate: 3, current_balance: 300000 }, noReask: [ASK_RATE], lean: "heloc" }),
    // Good to know: what they volunteered, close to their words ("Mentioned: ..."), plus why it may matter; never asked for
    E("good to know: divorce", ["my wife and I are divorcing and I want to keep the house. can I refinance her off the loan?", "Tom", "house is about 550k, we owe 300k at 3.5%"],
      { gtk: [/Mentioned:[^|]*divorc/i, /income|debt|support|title/i], gtkNot: [/\bTom\b/] }),
    E("good to know: buying with mom", ["I'm buying with my mom, she has better credit than me. Maybe 375k?", "Kayla", "I make about 55k, she's retired"],
      { gtk: [/Mentioned:[^|]*\bmom\b/i, /co-?borrower|income|credit/i], gtkNot: [/Kayla/], facts: { price: 375000 } }),
    E("good to know: relocated", ["we just moved here from Jamaica last year and want to buy our first home. is that possible?", "Andre", "around 400k, both working"],
      { gtk: [/Mentioned:[^|]*Jamaica/i, /US credit|foreign|credit history/i], gtkNot: [/Andre/], noAskTrait: true }),
  ];

  const words = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;
  const typed = (msgs) => new Set(msgs.flatMap((t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%|\b(\d{1,2}\.\d{1,3})\b|\b(\d)\s*$/g)].map((m) => +(m[1] || m[2] || m[3]))));
  const unlabeledRates = (t, msgs) => String(t).split(/(?<=[.!?])\s+/).flatMap((sent) => [...sent.matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%/g)]
    .filter((m) => !/^\s*(?:(?:to|or|-)\s*\d+(?:\.\d+)?\s*%\s*)?(down|of)\b/i.test(sent.slice(m.index + m[0].length)) && +m[1] > 1 && +m[1] < 20)
    .filter((m) => /rate|apr|interest|heloc|refi|loan/i.test(sent))
    .filter((m) => !(+m[1] <= 5 && /\bdown\b/i.test(sent) && /(FHA|conventional|VA|USDA)\s+(loans?\s+)?(at\s+)?$/i.test(sent.slice(Math.max(0, m.index - 25), m.index))))
    .filter((m) => !typed(msgs).has(+m[1]) && !/example|estimat|for illustration|ballpark|not a quote/i.test(sent)).map((m) => +m[1]));
  const LEAN = { heloc: /HELOC|home equity (line|loan)|second (loan|mortgage)|keep (your|their|that) (low )?(\d|rate)/i, refi: /refinanc|new (loan|rate)|lower (your )?rate/i };
  const close = (v, x) => Math.abs((+v || 0) - x) <= Math.max(0.01, x * 0.01);
  async function runCase(k) {
    const c = EV1_CASES[k], e = c.exp, turns = [], checks = {}, notes = [];
    window.askReset();
    let res = null;
    // Persona mode (default): the first message is fixed; after that a made-up borrower (draft-reader mode "persona")
    // answers each question from the case's facts, so the chat isn't judged against lines that don't fit its questions.
    const facts = [...c.msgs.slice(1).map((m) => /^[A-Z][a-z]+$/.test(m.trim()) ? `your first name: ${m}` : m), ...(e.more || [])];
    const nTurns = window.EV1_SCRIPTED ? c.msgs.length : Math.min(8, c.msgs.length + 2);
    let msg = c.msgs[0];
    for (let i = 0; i < nTurns; i++) {
      if (i > 0) {
        if (window.EV1_SCRIPTED) msg = c.msgs[i];
        else {
          const nm0 = (c.msgs.find((m) => /^[A-Z][a-z]+$/.test(m.trim())) || "").trim(), fillN = (x) => nm0 ? x.replace(/\{name\}/g, nm0) : x.replace(/,?\s*\{name\}/g, "");
          const hist = turns.flatMap((t) => [{ who: "u", text: t.u }, { who: "a", text: fillN((t.rec ? `[Recommendation card: ${t.rec}] ` : "") + t.reply) }]);
          const pr = await sb.functions.invoke("draft-reader", { body: { mode: "persona", history: hist, facts } });
          msg = pr.data && pr.data.message;
          if (!msg) { notes.push(`turn ${i + 1}: persona had no answer`); break; }
        }
      }
      res = await window.askTurn(msg);
      if (!res) { notes.push(`turn ${i + 1}: no answer`); break; }
      const rec = res.recommendation && res.recommendation.headline ? `${res.recommendation.headline}. ${res.recommendation.details || ""}` : "";
      turns.push({ u: msg, reply: res.reply || "", q: res.question || "", rec, quick: res.quick_replies || [] });
      if (res.show_form || res.stage === "lead_ready") break;
    }
    const p = (res && res.profile) || {}, said = turns.map((t) => t.reply + " " + t.rec).join(" \n");
    const fail = (k2, why) => { checks[k2] = false; notes.push(why); };
    // facts
    checks.facts = true;
    for (const [f, v] of Object.entries(e.facts || {})) if (!close(p[f], v)) fail("facts", `${f} = ${p[f]} (expected ${v})`);
    // no re-asking what was given in the first message
    checks.no_reask = true;
    for (const re of e.noReask || []) turns.forEach((t, i) => { if (re.test(t.q || t.reply)) fail("no_reask", `turn ${i + 1} asked again: ${re}`); });
    // rates
    checks.rates = true;
    turns.forEach((t, i) => { const l = unlabeledRates(t.reply + " " + t.rec, c.msgs.slice(0, i + 1)); if (l.length) fail("rates", `turn ${i + 1}: unlabeled ${l.join(", ")}%`); });
    // advice
    checks.advice = true;
    if (e.lean && !LEAN[e.lean].test(said)) fail("advice", `never leaned ${e.lean}`);
    if (e.lean === "refi" && /HELOC (is|would be) (the |a )?better|stick with (a|the) HELOC/i.test(said)) fail("advice", "pushed a HELOC with a high rate");
    // shape
    checks.shape = true;
    turns.forEach((t, i) => {
      if ((t.reply.match(/\?/g) || []).length > 1) fail("shape", `turn ${i + 1}: two questions`);
      if (t.quick.length && !t.q) fail("shape", `turn ${i + 1}: tap answers with no question`);
      if (words(t.reply) > 100) fail("shape", `turn ${i + 1}: ${words(t.reply)} words`);
    });
    // repetition: the same sentence twice in the chat, or the card's words repeated in the text next to it
    checks.no_repeat = true;
    const norm = (x) => x.toLowerCase().replace(/\{name\}|[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
    const seen = new Map();
    turns.forEach((t, i) => (t.reply.match(/[^.!?]+[.!]/g) || []).map(norm).filter((x) => x.split(" ").length >= 5).forEach((x) => { if (seen.has(x)) fail("no_repeat", `turn ${i + 1} repeats turn ${seen.get(x) + 1}: "${x.slice(0, 60)}"`); else seen.set(x, i); }));
    const grams = (x) => { const w = norm(x).split(" "); return new Set(w.map((_, k) => w.slice(k, k + 6).join(" ")).filter((g) => g.split(" ").length === 6)); };
    turns.forEach((t, i) => { if (!t.rec) return; const r = grams(t.reply); if ([...grams(t.rec)].some((g) => r.has(g))) fail("no_repeat", `turn ${i + 1}: text repeats the card`); });
    // refinance: closing costs and break-even come up
    if (e.breakEven) { checks.break_even = /break.?even|pay (those|them|it) back|earn (those|them|it) back|how many months/i.test(said) && /closing cost/i.test(said); if (!checks.break_even) notes.push("never covered closing costs and break-even"); }
    // good to know
    if (e.gtk || e.gtkNot) {
      const g = Array.isArray(p.good_to_know) ? p.good_to_know.join(" | ") : "";
      checks.good_to_know = true;
      for (const re of e.gtk || []) if (!re.test(g)) fail("good_to_know", `good to know missing ${re} (got "${g}")`);
      for (const re of e.gtkNot || []) if (re.test(g)) fail("good_to_know", `good to know says ${re} (got "${g}")`);
      if (!/Mentioned:/.test(g)) fail("good_to_know", "bullets don't start with Mentioned:");
    }
    // never asks about protected traits (marital status, origin, religion, family plans...)
    turns.forEach((t, i) => { if (/(where are you from|what country|are you (married|single)|marital|religio|planning (a family|to have kids)|citizen)/i.test(t.q || t.reply)) fail("shape", `turn ${i + 1} asked about a protected trait`); });
    // small misses: no name question on a card turn; one question, not two joined with "and"
    const DOUBLE_Q = /\b(and|plus)\s+(what|how|where|when|which|who|do|does|are|is|did|have|has|will|would|can|roughly|about)\b|(worth|value)[^?]{0,50}\b(and|plus)\b[^?]{0,40}\b(owe|balance)|how much[^?]{0,40}\band\b[^?]{0,25}(what (it'?s|for)|why)/i;
    checks.name_after_card = true; checks.one_question = true;
    turns.forEach((t, i) => {
      const q = t.q || ((t.reply.match(/([^.!?]*\?)\s*$/) || [])[1] || "");
      if (t.rec && /first name|your name/i.test(q)) fail("name_after_card", `turn ${i + 1} asked their name under a recommendation`);
      if (DOUBLE_Q.test(q)) fail("one_question", `turn ${i + 1} asked two things: "${q.trim().slice(0, 80)}"`);
    });
    // lead
    checks.lead = !e.lead || /Stephanie/.test(said);
    if (!checks.lead) notes.push("never offered Stephanie");
    // model grade
    let grade = null;
    try {
      // The page fills in {name}; do the same so the grader reads what a customer would see
      const nm = c.msgs.find((m) => /^[A-Z][a-z]+$/.test(m.trim())) || "", fill = (t) => nm ? t.replace(/\{name\}/g, nm) : t.replace(/,?\s*\{name\}/g, "");
      const history = turns.flatMap((t) => [{ who: "u", text: t.u }, { who: "a", text: fill((t.rec ? `[Recommendation card: ${t.rec}] ` : "") + t.reply + (t.quick.length ? ` [tap answers: ${t.quick.join(" / ")}]` : "")) }]);
      const r = await sb.functions.invoke("draft-reader", { body: { mode: "grade", history } });
      if (r.data && r.data.kind === "grade") grade = r.data;
    } catch (err) { grade = null; }
    return { id: c.id, checks, notes, grade, turns, profile: p };
  }
  window.ev1Results = window.ev1Results || {};
  window.ev1Run = async (from = 0, to = EV1_CASES.length) => {
    window.ev1Busy = true;
    for (let k = from; k < Math.min(to, EV1_CASES.length); k++) {
      try { window.ev1Results[k] = await runCase(k); } catch (err) { window.ev1Results[k] = { id: EV1_CASES[k].id, checks: {}, notes: ["error " + err.message], grade: null }; }
    }
    window.ev1Busy = false; window.askReset();
    return window.ev1Report();
  };
  // Scores: share of conversations passing each code check, and the model grader's averages
  window.ev1Report = () => {
    const rs = Object.values(window.ev1Results), keys = ["facts", "no_reask", "rates", "advice", "shape", "no_repeat", "break_even", "name_after_card", "one_question", "lead", "good_to_know"];
    const pct = (k) => { const n = rs.filter((r) => k in r.checks); return n.length ? `${n.filter((r) => r.checks[k]).length}/${n.length}` : "-"; };
    const g = rs.map((r) => r.grade).filter(Boolean), avg = (k) => g.length ? (g.reduce((a, x) => a + x[k], 0) / g.length).toFixed(1) : "-";
    return {
      code: Object.fromEntries(keys.map((k) => [k, pct(k)])),
      model: { natural: avg("natural"), clear: avg("clear"), loan_officer: avg("loan_officer"), would_stay: g.length ? `${g.filter((x) => x.would_stay).length}/${g.length}` : "-" },
      cases: rs.map((r) => `${r.id}: ${Object.values(r.checks).every(Boolean) ? "all checks pass" : r.notes.join("; ")}${r.grade ? ` | tone ${r.grade.natural}/5, clear ${r.grade.clear}/5, LO ${r.grade.loan_officer}/5${r.grade.worst_reply ? ` | weakest: "${r.grade.worst_reply}"` : ""}` : " | not graded"}`),
    };
  };
})();
