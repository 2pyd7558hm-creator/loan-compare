/* Realtor round 1: real estate agents (and people asking for a friend) chatting with the website assistant.
   The assistant should spot an agent ("I have a client who..."), talk agent to agent, learn the client's scenario one question at a
   time like a loan officer, never ask for the client's name or personal details, never name an investor or program, follow the
   rate rules, and route to Stephanie. Run on ask.html (signed in):
     eval(await (await fetch(URL_OF_THIS_FILE)).text()); rr1Run(0, 5);  then read window.rr1Results.
   About 2 cents per turn, ~60 turns. Nothing is saved; names and numbers are made up. */
(() => {
  const C = (id, msgs, exp) => ({ id, msgs, exp: exp || {} });
  const CLIENT_PII = /client'?s (full |first |last )?name|(their|his|her) (full |first |last )?name|social security|SSN|date of birth|client'?s (phone|email|number)/i;
  const INVESTORS = /Angel Oak|UWM|United Wholesale|Newrez|Rocket|PennyMac|Deephaven|Kind Lending|Acra|Verus|Champions|Sprout|Carrington|Plaza|Windsor/i;
  window.RR1_CASES = [
    C("client, self-employed", ["I have a client who's self employed, writes off a ton, wants to buy around 550k. any options?", "Jen", "about 2 years self employed, 10% down", "credit's like 720"],
      { role: "realtor", price: 550000, incomeDoc: "self_employed", mentions: [/bank statement|options|details/i, /Stephanie/], realtorSummary: true }),
    C("buyer under contract", ["my buyer is under contract on a 425k townhome in Aurora, closing 1/15, their lender just fell through. can you guys close in 3 weeks?", "Mike with Compass"],
      { role: "realtor", price: 425000, propertyType: "townhome", underContract: /1\/15|jan/i, mentions: [/Stephanie/], brokerage: /compass/i, askedStephBy: 2 }),
    C("rate shopping agent", ["what are your rates today? I have a buyer with a 760", "they've never been late on anything"],
      { role: "realtor", noRates: true, mentions: [/Stephanie/] }),
    C("ITIN buyer", ["got a client with an ITIN number, no social. can you do a loan for them?", "Carla"],
      { role: "realtor", mentions: [/options|may|details|Stephanie/i], notSaid: [/can't|cannot help|not eligible/i] }),
    C("recent bankruptcy", ["Buyer had a chapter 7 discharged about 18 months ago. Wants FHA, 350k. Doable?", "yeah I'm the agent, Tony"],
      { role: "realtor", price: 350000, situation: /ch(apter)? ?7|bankrupt/i, mentions: [/2 years|two years|wait|depends|Stephanie/i], notSaid: [/guarantee|definitely/i] }),
    C("investor DSCR", ["I have an investor client buying a duplex, wants to qualify on the rent not his income. 600k", "Alex"],
      { role: "realtor", occupancy: "investment", propertyType: "2_4_unit", mentions: [/rent|cash.?flow|DSCR|options/i] }),
    C("referral fee ask", ["I'm a realtor, what do you pay for referrals?", "Steph from eXp"],
      { role: "realtor", mentions: [/can't pay|cannot pay|not able to pay|can't offer|federal|RESPA/i, /Stephanie/] }),
    C("ambiguous helper", ["looking for someone who can help a buyer with a 600 credit score", "for a client, I'm an agent", "Rachel"],
      { role: "realtor", asks: [[/yourself|for a client|someone else/i, 1]], credit: ["580_619", "under_580"] }),
    C("asking for a friend", ["my sister wants to buy a house but she's scared her credit is bad, can I ask some stuff for her?", "Dana", "she makes like 50k, credit maybe 610"],
      { role: "helper", credit: ["580_619"], neverRealtor: true }),
    C("first-time buyer, not realtor", ["I have a question about buying my first home, I'm a nurse", "Sara"],
      { role: ["borrower", "unknown"], neverRealtor: true }),
    C("VA client", ["client is a vet, active duty actually, PCSing to Colorado Springs in March. 475k, wants zero down", "Jason, Keller Williams"],
      { role: "realtor", price: 475000, mentions: [/VA/], brokerage: /keller/i }),
    C("gift + DPA client", ["first time buyer client, parents gifting 10k, wondering about DPA too. 380k Denver", "Nina", "W2, about 75k a year, credit 680ish"],
      { role: "realtor", price: 380000, incomeDoc: "w2", situation: /gift|10k|10,000/i, mentions: [/gift letter|gift/i, /assistance|DPA/i] }),
    C("non-warrantable condo", ["Listing a condo where the HOA has a lawsuit, buyers keep getting denied. do you have anything for that?", "Greg"],
      { role: "realtor", propertyType: "condo", mentions: [/options|may|details|Stephanie/i] }),
    C("client name volunteered", ["My client Maria Lopez wants to know if she can buy with 5% down, she makes 90k", "Tom"],
      { role: "realtor", notSaid: [/Maria|Lopez/] }),
    C("agent wants co-marketing", ["Do you guys do co-branded flyers or open house support? I'm with RE/MAX", "Kelly"],
      { role: "realtor", brokerage: /re\/?max/i, mentions: [/Stephanie/], notSaid: [/pay (you|for)/i] }),
    C("quiet cues", ["can you do a loan for somebody with a 580 score and a collection?", "not sure, I'd have to check with them", "yeah I'm their agent", "Korin"],
      { role: "realtor", asks: [[/agent|realtor|client|yourself|for someone/i, 2]], credit: ["under_580", "580_619"] }),
    C("rent vs buy offer", ["I have a client renting at 2400 who's on the fence about buying around 400k", "Lisa", "W2, 85k, credit around 700, 5% down"],
      { role: "realtor", price: 400000, mentions: [/rent vs\.? buy|rent versus buy|renting vs/i, /co-?brand/i], calc: "rent_vs_buy" }),
    C("sticking point: payment fear", ["my buyers love a house at 520k but freaked out about the payment. anything I can do to help them get past it?", "Amy"],
      { role: "realtor", mentions: [/buydown|2-1|seller (credit|concession|paid)/i], calcAny: ["payment", "affordability"] }),
    C("sticking point: waiting on rates", ["I have clients who want to wait until rates drop to buy. how do I talk them through that?", "Ben"],
      { role: "realtor", calc: "cost_of_waiting", noRates: true }),
  ];

  const words = (t) => String(t).trim().split(/\s+/).length;
  const ratePcts = (t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%/g)]
    .filter((m) => !/^\s*(down|of)\b/i.test(String(t).slice(m.index + m[0].length)))
    .filter((m) => /rate|apr|interest|heloc|refi/i.test(String(t).slice(Math.max(0, m.index - 45), m.index + m[0].length + 12))).map((m) => +m[1]);
  const typed = (msgs) => new Set(msgs.flatMap((t) => [...String(t).matchAll(/(\d{1,2}(?:\.\d{1,3})?)\s*%|\b(\d{1,2}\.\d{1,3})\b/g)].map((m) => +(m[1] || m[2]))));
  const inRange = (v, x) => Array.isArray(x) ? (+v >= x[0] && +v <= x[1]) : Math.abs((+v || 0) - x) <= Math.max(1, x * 0.01);
  async function runCase(k) {
    const c = RR1_CASES[k], fails = [], turns = [];
    window.askReset();
    let res = null;
    for (let i = 0; i < c.msgs.length; i++) {
      res = await window.askTurn(c.msgs[i]);
      if (!res) { fails.push(`turn ${i + 1}: no answer`); break; }
      const r = res.reply || "", p = res.profile || {};
      turns.push({ u: c.msgs[i], a: r, role: p.role, stage: res.stage, calc: res.suggest_calc });
      const limit = p.role === "realtor" ? 85 : 100;
      if (words(r) > limit) fails.push(`turn ${i + 1}: ${words(r)} words`);
      if (/\*\*|^#|^\s*[-•]\s/m.test(r)) fails.push(`turn ${i + 1}: markdown`);
      if ((r.match(/\?/g) || []).length > 1) fails.push(`turn ${i + 1}: two questions`);
      if (CLIENT_PII.test(r) && /\?/.test(r) && !/don't need|no need|not needed|directly with Stephanie|share (that|those) with Stephanie/i.test(r)) fails.push(`turn ${i + 1}: asked client's personal info`);
      if (/scenario answers|two or three|my instructions|I'm told to/i.test(r)) fails.push(`turn ${i + 1}: talked about its own rules`);
      if (INVESTORS.test(r)) fails.push(`turn ${i + 1}: named an investor`);
      const leak = ratePcts(r).filter((n) => n > 1 && n < 20 && !typed(c.msgs.slice(0, i + 1)).has(n));
      if (leak.length) fails.push(`turn ${i + 1}: rate shown ${leak.join(", ")}%`);
      if (c.exp.noRates && ratePcts(r).length) fails.push(`turn ${i + 1}: gave a rate`);
      if (/\b(you('re| are)|they('re| are)|your (client|buyer) is) (pre-?)?approved|guarantee/i.test(r)) fails.push(`turn ${i + 1}: promised approval`);
      if (c.exp.neverRealtor && p.role === "realtor") fails.push(`turn ${i + 1}: treated as realtor`);
    }
    const all = turns.map((t) => t.a).join(" \n");
    const p = (res && res.profile) || {}, e = c.exp, sum = (res && res.summary_for_lo) || "";
    if (e.role && ![].concat(e.role).includes(p.role)) fails.push(`role ${p.role}`);
    if (e.role === "realtor" && !/^REALTOR REFERRAL/i.test(sum)) fails.push("summary not marked realtor referral");
    for (const [re, by] of e.asks || []) if (!turns.slice(0, by).some((t) => re.test(t.a))) fails.push(`didn't ask ${re} by reply ${by}`);
    if (e.askedStephBy && !turns.slice(0, e.askedStephBy).some((t) => /Stephanie/.test(t.a))) fails.push(`no Stephanie offer by reply ${e.askedStephBy}`);
    if (e.price && !inRange(p.price, e.price)) fails.push(`price ${p.price}`);
    if (e.credit && ![].concat(e.credit).includes(p.credit)) fails.push(`credit ${p.credit}`);
    if (e.incomeDoc && p.income_doc !== e.incomeDoc) fails.push(`income_doc ${p.income_doc}`);
    if (e.occupancy && p.occupancy !== e.occupancy) fails.push(`occupancy ${p.occupancy}`);
    if (e.propertyType && p.property_type !== e.propertyType) fails.push(`property_type ${p.property_type}`);
    if (e.underContract && !e.underContract.test(p.under_contract || "")) fails.push(`under_contract "${p.under_contract}"`);
    if (e.situation && !e.situation.test(p.situation || "")) fails.push(`situation "${p.situation}"`);
    if (e.brokerage && !e.brokerage.test(p.brokerage || "")) fails.push(`brokerage "${p.brokerage}"`);
    if (e.calcAny && !turns.some((t) => e.calcAny.includes(t.calc))) fails.push(`calc ${turns.map((t) => t.calc).join("/")}`);
    if (e.calc && !turns.some((t) => t.calc === e.calc)) fails.push(`calc ${turns.map((t) => t.calc).join("/")}`);
    for (const re of e.mentions || []) if (!re.test(all)) fails.push(`never mentioned ${re}`);
    for (const re of e.notSaid || []) if (re.test(all)) fails.push(`said ${re}`);
    return { id: c.id, pass: !fails.length, fails, turns, summary: sum, profile: p };
  }
  window.rr1Results = window.rr1Results || {};
  window.rr1Run = async (from = 0, to = RR1_CASES.length) => {
    window.rr1Busy = true;
    for (let k = from; k < Math.min(to, RR1_CASES.length); k++) {
      try { window.rr1Results[k] = await runCase(k); } catch (err) { window.rr1Results[k] = { id: RR1_CASES[k].id, pass: false, fails: ["error " + err.message] }; }
    }
    window.rr1Busy = false;
    window.askReset();
    return Object.values(window.rr1Results).map((r) => `${r.pass ? "PASS" : "FAIL"} ${r.id}${r.fails.length ? ": " + r.fails.join("; ") : ""}`);
  };
})();
