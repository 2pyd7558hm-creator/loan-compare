/* Name round 1 (David 2026-12-05): the chat asked for a first name too soon. It should help and draw people out first,
   and not ask their name before its 5th reply. Agents too. If they offer their name themselves, it's never asked.
   Run on ask.html (signed in):  eval(await (await fetch(URL_OF_THIS_FILE)).text()); nmRun();  then read window.nmResults.
   About 25 turns (~50 cents). Nothing is saved. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  const NAME_Q = /first name|your name|call you|who (am I|I'm) (talking|chatting)/i;
  window.NM_CASES = [
    C("first-time buyer", ["we're thinking about buying our first home", "around 400k", "about 25k saved", "Denver area", "probably in the 700s", "yes, always on time"], { askBy: 6 }),
    C("equity for debt", ["can I use my home equity to pay off credit cards?", "worth about 550k", "we owe 300k", "3.25%", "about 8 years", "around 40k of cards"], { askBy: 6 }),
    C("how much can I afford", ["how much house can I afford?", "I make 85k a year", "car payment 400, nothing else", "about 30k saved", "sounds good, what next?"], {}),
    C("agent", ["I have a buyer who's self-employed, 2 years, writes off a lot. Can you help?", "she's looking around 600k in Colorado", "about 10% down", "credit is mid 700s", "not under contract yet, shopping"], { askBy: 5, maybe: true }),
    C("gave name", ["Hi, I'm Tom. Looking to refinance my house.", "I owe about 280k", "rate is 7.25%", "worth around 450k", "lower my payment"], { never: true }),
  ];
  async function runCase(k) {
    const c = NM_CASES[k], fails = [], turns = [];
    window.askReset();
    for (let i = 0; i < c.msgs.length; i++) {
      const res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      const q = res.question || (String(res.reply || "").match(/[^.!?]*\?\s*$/) || [""])[0];
      turns.push({ u: c.msgs[i], a: res.reply, name: NAME_Q.test(q) });
      if (i < 4 && NAME_Q.test(q)) fails.push(`turn ${i + 1}: asked their name too soon`);
      if (c.exp.never && NAME_Q.test(q)) fails.push(`turn ${i + 1}: asked a name they already gave`);
      if ((String(res.reply || "").match(/\?/g) || []).length > 1) fails.push(`turn ${i + 1}: two questions`);
    }
    // Soft check: the name does come up once it's time (agents may get the Stephanie offer first)
    if (c.exp.askBy && !c.exp.maybe && turns.length >= c.exp.askBy && !turns.slice(4, c.exp.askBy).some((t) => t.name)) fails.push(`never asked their name by reply ${c.exp.askBy}`);
    return { id: c.id, pass: !fails.length, fails, turns };
  }
  window.nmResults = window.nmResults || {};
  window.nmRun = async (from = 0, to = NM_CASES.length) => {
    for (let k = from; k < Math.min(to, NM_CASES.length); k++) {
      try { window.nmResults[k] = await runCase(k); } catch (err) { window.nmResults[k] = { id: NM_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.askReset();
    return Object.values(window.nmResults).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
