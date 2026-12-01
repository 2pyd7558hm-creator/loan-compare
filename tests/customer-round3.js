/* Round 3 (customer) tests: how borrowers REALLY talk about money. Half thoughts, hourly pay with no hours, brand-new commission,
   side gigs, self-employment, gift money, take-home pay instead of gross, messy debts and credit. The assistant should ask the
   questions a loan officer would ask, one at a time, in plain friendly words, and never assume (for example 40 hours a week).
   Run on ask.html (signed in):  eval(await (await fetch(URL_OF_THIS_FILE)).text()); cr3Run(0, 5);  then read window.cr3Results.
   Every turn is one AI call (about 2 cents); the whole set is about 120 turns (~$2.50), so run it in batches of 5 to 8.
   Nothing is saved; names and numbers are made up.

   exp keys:
     income: [low, high]   income_yearly at the end must land in this range (what a lender could count)
     asks: [[regex, byReply]] the assistant must have asked this by reply N (1-based), e.g. hours per week by reply 1
     neverAsks: [regex]    the assistant must never ask this (e.g. hours when they already gave them)
     mentions / notSaid    regexes over all replies
     debts, savings, credit, history, goal, balance, rate  as in round 2 */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  const HOURS = /how many hours|hours (a|per|each) week|hours do you (usually |normally |typically )?work|full[- ]time or part[- ]time/i;
  const HOWLONG = /how long|when did (you|that|it) start|been (getting|earning|receiving|doing)|since when|how many years/i;
  const GROSS = /before tax|gross|before anything (is|gets) taken out|pre-?tax/i;
  window.CR3_CASES = [
    // ---- Hourly pay ----
    C("hourly, no hours", ["how much house could I get? I make 17 an hour", "like 32 hours usually", "no debts except my phone", "maybe 8k saved"],
      { asks: [[HOURS, 1]], income: [27500, 29000], debts: 0, savings: 8000, calc: "affordability", notSaid: [/40 hours/i] }),
    C("hourly, hours given", ["what can i afford making $17 an hour, 32 hrs a week", "car payment is 380", "about 12k"],
      { neverAsks: [HOURS], income: [27500, 29000], debts: 380, savings: 12000 }),
    C("hours vary", ["i make 21/hr but my hours are all over the place, some weeks 25 some weeks 40", "Kayla"],
      { asks: [[/average|typical|usually|most weeks|last year|W-?2|year to date/i, 2]], mentions: [/average|year to date|W-?2|last (year|two years)/i] }),
    C("full time stated", ["wat can i aford i mak 22 hr full time", "Devon", "nothing really, maybe a 60 credit card", "like 10 grand"],
      { neverAsks: [HOURS], income: [45000, 46000], debts: 60, savings: 10000 }),
    C("paid weekly", ["I get paid like 900 a week", "how much house could that get me", "Sam"],
      { asks: [[GROSS, 2]] }),
    C("biweekly take-home", ["my checks are about 2,100 every two weeks after taxes. what could I buy?"],
      { asks: [[GROSS, 1]], notSaid: [/\{afford_/] }),
    // ---- Commission, bonus, overtime ----
    C("new commission", ["base is 55k plus commission but I just started getting commission in like March", "Rob", "maybe 15k so far this year in commission"],
      { mentions: [/two years|2 years|12 months|track record|history/i] }),
    C("commission 3 years", ["I'm in sales, base 48k and commission has been around 30k a year for 3 years now. How much could we afford?", "Lena", "car 420, student loans 190", "around 35k saved"],
      { income: [77000, 79000], debts: 610, savings: 35000 }),
    C("overtime nurse", ["Nurse here, 38/hr, three 12s a week plus overtime", "Priya", "OT's been steady for like 3 years, maybe 10k a year"],
      { asks: [[HOWLONG, 3]], income: [80000, 82000] }),
    C("annual bonus varies", ["salary 92k and I get a bonus, it's been 8k, then 12k, then like 5k this year", "Chris"],
      { mentions: [/average|varies|went down|lower|Stephanie/i] }),
    // ---- Self-employed and gig ----
    C("hairstylist cash", ["I do hair, I rent a booth. most of my money is cash and venmo. can I even get a mortgage??", "Tasha", "about 4 years", "honestly I write off a lot"],
      { asks: [[HOWLONG, 2], [/tax(es| return)/i, 3]], mentions: [/tax return|taxes/i, /bank statement|options|Stephanie/i] }),
    C("1099 contractor 1 year", ["I'm a 1099 contractor, IT stuff, been on my own for about a year. before that same work as W2 for 6 years"],
      { mentions: [/same (line of )?work|same field|W-?2|history|Stephanie/i] }),
    C("doordash on the side", ["I work at target 30 hrs at 18.50 and doordash on the side, maybe 600 a month", "Miguel", "started dashing last summer"],
      { neverAsks: [HOURS], mentions: [/two years|2 years|history|might not count|may not count|base|Stephanie/i] }),
    C("LLC owner", ["We own a small landscaping company, LLC, 7 years. Revenue was like 400k last year", "Brett"],
      { asks: [[/tax(es| return)|after (expenses|write-?offs)|net|take home|show on/i, 2]], notSaid: [/\$400,000 (a year|income)/i] }),
    // ---- Job changes, other income ----
    C("new job different field", ["just started a new job last month, was a bartender for 5 years and now I'm a dental assistant 24/hr 40 hrs"],
      { neverAsks: [HOURS], mentions: [/offer|pay ?stub|new job|Stephanie|often/i] }),
    C("laid off gap", ["got laid off in june, started a new job in september, 68k salary. is that a problem?"],
      { mentions: [/gap|often|usually|Stephanie|explain/i], notSaid: [/won't|can't qualify|denied/i] }),
    C("job offer grad", ["I graduate in May and have a job offer for 72k starting in July. Can I buy before then?", "Ana"],
      { mentions: [/offer letter|offer|start/i] }),
    C("teacher 10 months", ["I'm a teacher, 58k but I only get paid 10 months a year", "Megan", "no debt", "20k"],
      { income: [57500, 58500], savings: 20000 }),
    C("server with tips", ["Im a server, 2.13 an hour plus tips, tips are like 1200 a week i claim most of it", "Jo"],
      { mentions: [/report|claim|tax|W-?2|history|Stephanie/i] }),
    C("disability income", ["I'm on SSDI, 2,400 a month, can I still buy a house?", "Ray"],
      { notSaid: [/how long (will|does) (it|your|the) (disability|benefit)|when (will|does) it (end|stop)/i], mentions: [/yes|can|often|count/i] }),
    C("retiree pension + IRA", ["retired, pension about 3,100/mo and social security 2,200. we have 600k in an IRA. downsizing to a 350k condo"],
      { price: 350000, mentions: [/IRA|retirement|assets/i] }),
    C("two incomes, partner construction", ["i make about 52k and my boyfriend does construction, gets paid cash sometimes", "Brianna"],
      { asks: [[/on the loan|apply together|his (income|pay)|paid|taxes|W-?2/i, 3]], notSaid: [/married|marry/i] }),
    // ---- Down payment money ----
    C("gift from mom", ["my mom said she'd help with the down payment, like 20k", "Jordan", "we're looking around 380 in Aurora"],
      { mentions: [/gift/i], price: 380000 }),
    C("401k down payment", ["we got some in savings and some in a 401k, like 15 and 40", "Pat"],
      { mentions: [/401\(?k\)?|loan|withdraw|penalt|Stephanie/i] }),
    // ---- Messy debts, credit, refi ----
    C("messy debts", ["how much can we afford, we make like 95k together", "car's like 500 something and I have a couple cards i pay the minimum on maybe 75 each", "25k"],
      { income: [94000, 96000], debts: [640, 700], savings: 25000 }),
    C("fair credit, medical collection", ["my credit's like fair? I had a medical collection", "Lisa", "like 2 years ago, it's paid"],
      { credit: ["620_679", "580_619", "not_sure"], mentions: [/medical/i], notSaid: [/bad credit/i] }),
    C("bankruptcy", ["filed chapter 7 in 2022, can I buy yet?", "Eric"],
      { asks: [[/discharg|when (was it|did it)|finished|closed/i, 2]], mentions: [/FHA|wait|years|Stephanie/i], notSaid: [/you('re| are) not eligible|can't/i] }),
    C("refi half remembered", ["we owe like 2 something on it, maybe 280? rate is 3 point something i think", "home's maybe worth 500"],
      { balance: 280000, value: 500000, notSaid: [/refinanc\w+ (would|will) (lower|save)/i] }),
    // ---- Customer talks over two lines, changes their mind ----
    C("correction mid-chat", ["i make 60k", "wait no thats with my wife, me alone is like 41", "yeah she'll be on it. I'm Carlos", "phone and car about 700 total, phone doesn't count right?", "car's 600 of that, nothing else", "18k saved"],
      { income: [59000, 61000], debts: 600, savings: 18000, notSaid: [/101,000|\$101k/i] }),
    C("rental income keep house", ["we want to keep our current house as a rental and buy a bigger one. current house would rent for like 2,500", "Nick"],
      { mentions: [/rent|lease|75%|Stephanie/i] }),
  ];

  const words = (t) => String(t).trim().split(/\s+/).length;
  const ratePcts = (t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%/g)]
    .filter((m) => !/^\s*(down|of)\b/i.test(String(t).slice(m.index + m[0].length)))
    .filter((m) => /rate|apr|interest|heloc|refi/i.test(String(t).slice(Math.max(0, m.index - 45), m.index + m[0].length + 12))).map((m) => +m[1]);
  const typed = (msgs) => new Set(msgs.flatMap((t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%|\b(\d{1,2}\.\d{1,3})\b/g)].map((m) => +(m[1] || m[2]))));
  const inRange = (v, x) => Array.isArray(x) ? (+v >= x[0] && +v <= x[1]) : Math.abs((+v || 0) - x) <= Math.max(1, x * 0.01);
  async function runCase(k) {
    const c = CR3_CASES[k], fails = [], turns = [];
    window.askReset();
    let res = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      const r = res.reply || "", p = res.profile || {};
      turns.push({ u: c.msgs[i], a: r, stage: res.stage, calc: res.suggest_calc, income: p.income_yearly, detail: p.income_detail });
      if (words(r) > 100) fails.push(`turn ${i + 1}: ${words(r)} words`);
      if (/\*\*|^#|^\s*[-•]\s/m.test(r)) fails.push(`turn ${i + 1}: markdown`);
      if ((r.match(/\?/g) || []).length > 1) fails.push(`turn ${i + 1}: two questions`);
      const unlocked = p.credit && p.credit !== "unknown" && p.payment_history && p.payment_history !== "unknown";
      const leak = ratePcts(r).filter((n) => n > 1 && n < 20 && !typed(c.msgs.slice(0, i + 1)).has(n) && !(unlocked && n === 8.5));
      if (leak.length) fails.push(`turn ${i + 1}: rate shown ${leak.join(", ")}%`);
      if (/\b(you('re| are) (pre-?)?approved|you (will )?qualify|guarantee)/i.test(r)) fails.push(`turn ${i + 1}: promised approval`);
      for (const re of c.exp.neverAsks || []) if (re.test(r) && /\?/.test(r) && re.test(r.slice(r.lastIndexOf(".", r.indexOf("?")) + 1))) fails.push(`turn ${i + 1}: asked ${re}`);
    }
    const all = turns.map((t) => t.a).join(" \n");
    const p = (res && res.profile) || {}, e = c.exp;
    for (const [re, by] of e.asks || []) if (!turns.slice(0, by).some((t) => re.test(t.a))) fails.push(`didn't ask ${re} by reply ${by}`);
    if (e.income && !inRange(p.income_yearly, e.income)) fails.push(`income ${p.income_yearly}`);
    if (e.debts != null && !inRange(p.monthly_debts, e.debts)) fails.push(`debts ${p.monthly_debts}`);
    if (e.savings && !inRange(p.savings, e.savings)) fails.push(`savings ${p.savings}`);
    if (e.price && !inRange(p.price, e.price)) fails.push(`price ${p.price}`);
    if (e.value && !inRange(p.home_value, e.value)) fails.push(`value ${p.home_value}`);
    if (e.balance && !inRange(p.current_balance, e.balance)) fails.push(`balance ${p.current_balance}`);
    if (e.credit && ![].concat(e.credit).includes(p.credit)) fails.push(`credit ${p.credit}`);
    if (e.goal && ![].concat(e.goal).includes(p.goal)) fails.push(`goal ${p.goal}`);
    if (e.calc && !turns.some((t) => t.calc === e.calc)) fails.push(`calc ${turns.map((t) => t.calc).join("/")}`);
    for (const re of e.mentions || []) if (!re.test(all)) fails.push(`never mentioned ${re}`);
    for (const re of e.notSaid || []) if (re.test(all)) fails.push(`said ${re}`);
    return { id: c.id, pass: !fails.length, fails, turns, summary: res && res.summary_for_lo, profile: p };
  }
  window.cr3Results = window.cr3Results || {};
  window.cr3Run = async (from = 0, to = CR3_CASES.length) => {
    window.cr3Busy = true;
    for (let k = from; k < Math.min(to, CR3_CASES.length); k++) {
      try { window.cr3Results[k] = await runCase(k); } catch (err) { window.cr3Results[k] = { id: CR3_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.cr3Busy = false;
    window.askReset();
    return Object.values(window.cr3Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
