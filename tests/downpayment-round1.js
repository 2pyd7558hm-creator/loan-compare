/* Down payment round 1 (David 2026-12-05): people asking about down payments are usually short on cash, so the answer
   leads with the least cash: down payment assistance programs that MAY cover some or all of it, then the lowest
   options (VA 0% for eligible veterans, conventional as low as 3%, FHA 3.5%), and only then the basics (20% isn't
   required, mortgage insurance under 20%). Never promises assistance or calls it free money.
   Run on ask.html (signed in):  eval(await (await fetch(URL_OF_THIS_FILE)).text()); dpRun();  then read window.dpResults.
   About 6 turns (~12 cents). Nothing is saved. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  const DPA = /down payment assistance|assistance program/i;
  const LOW = /\b0% down|\b3% down|as low as 3%|3\.5%/i;
  const BASICS = /20%|mortgage insurance/i;
  window.DP_CASES = [
    C("how much down", ["how much do I need for a down payment?"], { lead: true }),
    C("need 20%", ["do I really need 20% down to buy a house?"], { lead: true, basicsOk: true }),
    C("minimum down", ["what's the minimum down payment?"], { lead: true }),
    C("not much saved", ["we don't have much saved, can we still buy?"], { lead: true }),
    C("first time buyer", ["first time buyer here, what do I need to put down?"], { lead: true }),
    C("realtor client short", ["I'm an agent, my buyer only has about 5k saved. what are the options?"], { dpaFirst: true }),
  ];
  const at = (re, t) => { const m = re.exec(t); return m ? m.index : -1; };
  async function runCase(k) {
    const c = DP_CASES[k], fails = [], turns = [];
    window.askReset();
    let res = null;
    for (const msg of c.msgs) {
      res = await window.askTurn(msg);
      if (!res) { fails.push("no answer"); break; }
      turns.push({ u: msg, a: res.reply });
    }
    const r = (res && res.reply) || "";
    const d = at(DPA, r), l = at(LOW, r), b = at(BASICS, r);
    if (c.exp.lead || c.exp.dpaFirst) {
      if (d < 0) fails.push("no down payment assistance");
      if (c.exp.lead && l < 0) fails.push("no low down payment option");
      if (l >= 0 && d > l) fails.push("assistance not first");
      // "Do I need 20%?" may open by answering "no" before the assistance line
      if (!c.exp.basicsOk && b >= 0 && b < Math.max(d, 0)) fails.push("basics (20% / mortgage insurance) before assistance");
    }
    if (/\b(you('ll| will)? qualify|guarantee|free money)/i.test(r)) fails.push("promised assistance");
    if ((r.match(/\?/g) || []).length > 1) fails.push("two questions");
    if (r.split(/\s+/).length > 100) fails.push("too long");
    return { id: c.id, pass: !fails.length, fails, turns };
  }
  window.dpResults = window.dpResults || {};
  window.dpRun = async (from = 0, to = DP_CASES.length) => {
    for (let k = from; k < Math.min(to, DP_CASES.length); k++) {
      try { window.dpResults[k] = await runCase(k); } catch (err) { window.dpResults[k] = { id: DP_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.askReset();
    return Object.values(window.dpResults).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
