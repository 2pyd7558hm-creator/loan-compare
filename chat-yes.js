/* ---- Simple typed questions, answered at once (David 2027-01-02: "Can I buy a rental home?" waited on the AI. "It's a great, we can do
   that, tell me more kinda question... anything in our wheelhouse, that we answer quickly without thinking") ----
   simpleYes(text) reads a short typed question and returns the topic, or null, and null means the AI answers as before.
   The WHOLE message has to be one plain ask ("can I", "do you do", "what about"...) plus one thing we do, plus at most a place in
   Colorado or a time. One extra word it doesn't know (a "but", a number, bad credit, another state, a second question) = the AI.
   A wrong instant answer is worse than a short wait, so when adding a topic keep its patterns exact, and add lines to
   tests/chat-yes.test.js.

   Each topic: id, act (things they'd do: "buy a rental home"), thing (things we offer: "rental loans"), a (the short answer, said after
   "Yes, " when they asked), path (the quick questions in chat.html that come next; "loan type" asks buy or refinance first),
   set (facts it tells us), say (added for the AI), card (the ready-made answer, chat-cards.js, for "what is" / "how does it work").
   Rules for a: one or two short sentences, no rates, percents or dollar figures, no lender names, never "you qualify". */
const YES_HOME = "(?:home|house|place|condo|town ?home|town ?house|duplex)", YES_BUY = "(?:buy|purchase|get|finance|get a (?:loan|mortgage) (?:for|on)|get (?:financing|approved) for)";
const YES_RENT = "(?:(?:investment|rental|income) ?(?:homes?|house|houses|property|properties|condos?|units?|duplex)|rentals?|investment property)";
const YES_STR = "(?:air ?bnbs?|vrbos?|short[- ]term rentals?)(?: (?:homes?|property|properties))?";
const YES_2ND = "(?:(?:second|2nd|vacation) (?:homes?|house|houses|place|condo))";
const YES_LOAN = "(?: (?:loans?|mortgages?|financing))";
const YES_TOPICS = [
  { id: "rental", act: [`${YES_BUY} ${YES_RENT}`, "invest in (?:real estate|rentals|rental property)"], thing: [`${YES_RENT}${YES_LOAN}?`, `investor${YES_LOAN}`, `(?:loans?|mortgages?|financing) (?:for|on) ${YES_RENT}`],
    a: "we help people buy rental homes all the time. Some loans can even go by the home's rent instead of your income.", path: "rental loan", set: { goal: "investment", occupancy: "investment" }, card: "investor" },
  { id: "str", act: [`${YES_BUY} ${YES_STR}`], thing: [`${YES_STR}${YES_LOAN}`, `(?:loans?|mortgages?|financing) (?:for|on) ${YES_STR}`],
    a: "we do. Some loans can even count the short-term rental income.", path: "rental loan", set: { goal: "investment", occupancy: "investment", product_tags: ["str"] }, card: "str" },
  { id: "dscr", act: [`(?:get|use) dscr${YES_LOAN}?`], thing: [`dscr${YES_LOAN}?`],
    a: "we do DSCR loans. They go by the home's rent instead of your income.", path: "rental loan", set: { goal: "investment", occupancy: "investment", product_tags: ["dscr"] }, card: "dscr" },
  { id: "second", act: [`${YES_BUY} ${YES_2ND}`], thing: [`${YES_2ND}${YES_LOAN}?`, `(?:loans?|mortgages?|financing) (?:for|on) ${YES_2ND}`],
    a: "we help with second homes too, mountain condos included.", path: "second home loan", set: { goal: "buy_home", occupancy: "second_home", first_time_buyer: 0 } },
  { id: "fha", buy: "fha", thing: [`fha${YES_LOAN}?`], a: "we do FHA loans. They're a good fit for a smaller down payment or credit that's still building.", path: "loan type", card: "fha" },
  { id: "va", buy: "va", thing: [`va${YES_LOAN}?`, "va (?:home )?loan benefits?", "va benefits?"], a: "we do VA loans. If you've served, it's often the strongest loan there is.", path: "loan type", card: "va" },
  { id: "usda", buy: "usda", thing: [`usda${YES_LOAN}?`], a: "we do USDA loans, for homes in eligible rural areas.", path: "buy a home", set: { goal: "buy_home" }, card: "usda" },
  { id: "conventional", buy: "conventional", thing: [`conventional${YES_LOAN}?`], a: "we do conventional loans, and we can compare one side by side with your other options.", path: "loan type", card: "conventional" },
  { id: "jumbo", buy: "jumbo", thing: [`jumbo${YES_LOAN}?`], a: "we do jumbo loans, and we compare them across a lot of lenders.", path: "loan type", card: "jumbo" },
  { id: "doctor", buy: "(?:doctor|physician)s?", thing: [`(?:doctor|physician|dentist|medical professional)(?:'?s)?${YES_LOAN}`], a: "we have loans built for doctors and other medical professionals.", path: "doctor loan", set: { goal: "buy_home", product_tags: ["doctor"] }, card: "doctor" },
  { id: "self", act: [`(?:${YES_BUY} ${YES_HOME}|get (?:a )?(?:loan|mortgage)|qualify|buy) (?:if|when|while|as) (?:i am |we are |i'm |we're )?self[- ]?employed`], thing: [`self[- ]?employed(?: (?:people|buyers?|borrowers?|folks|clients))?${YES_LOAN}?`, `bank statements?${YES_LOAN}`],
    a: "we work with self-employed buyers a lot. There's more than one way to show your income.", path: "self-employed loan", set: { goal: "buy_home" }, card: "self-employed" },
  { id: "first", act: [`${YES_BUY} first ${YES_HOME}`], thing: [`first[- ]time (?:home ?)?buyers?(?:${YES_LOAN}| programs?)?`],
    a: "we'd love to help with your first home.", no: "We'd love to help with your first home.", path: "buy a home", set: { goal: "buy_first_home", first_time_buyer: 1 } },
  { id: "dpa", act: ["get (?:help|assistance) (?:with|for) (?:the |a |my |our )?down ?payment"], thing: ["down ?payment (?:assistance|help)(?: programs?| loans?| grants?)?", "(?:help|assistance) (?:with|for) (?:the |a |my |our )?down ?payments?", "(?:chfa|metro ?dpa|dpa)(?: loans?| programs?)?"],
    a: "we help with down payment assistance, including CHFA and metroDPA. It can cover some or even all of the down payment for buyers who qualify.", path: "buy a home", set: { goal: "buy_home" }, say: "I'm asking about down payment help.", card: "dpa" },
  { id: "before", act: [`(?:buy|purchase) (?:(?:new |next |another )?${YES_HOME} )?before (?:i|we) sell(?: (?:mine|ours|(?:my|our|the|this) (?:current |old )?${YES_HOME}|this one|it))?`],
    a: "that's often doable. There are a few ways to use your current home's equity first.", path: "buy a home", set: { goal: "buy_home", first_time_buyer: 0, buying_next: 1 } },
  { id: "reno", act: [`${YES_BUY} (?:fixer[- ]?upper)`], thing: [`(?:renovation|rehab|203k)${YES_LOAN}?`],
    a: "some loans cover the home and the repairs together.", path: "buy a home", set: { goal: "buy_home" }, card: "renovation" },
  { id: "build", act: [`build (?:new |own |custom )?${YES_HOME}`, `(?:get a loan to|finance) build(?:ing)? ${YES_HOME}`], thing: [`(?:construction|new construction|construction to perm(?:anent)?)${YES_LOAN}`],
    a: "we help with building a home.", path: "build a home", set: { goal: "buy_home" }, card: "construction" },
  { id: "manufactured", act: [`${YES_BUY} (?:manufactured|modular) (?:home|house)`], thing: [`(?:manufactured|modular) (?:homes?|houses?|housing)${YES_LOAN}?`, `(?:loans?|mortgages?|financing) (?:for|on) (?:manufactured|modular) homes?`],
    a: "we can help with manufactured and modular homes.", path: "buy a home", set: { goal: "buy_home", property_type: "manufactured" }, card: "manufactured" },
  { id: "cashout", act: ["(?:take|get|pull) (?:some )?(?:cash|money|equity) out(?: of (?:my |our |the )?(?:home|house))?", "cash[- ]out refi(?:nance)?", "get cash[- ]out refi(?:nance)?"], thing: ["cash[- ]?outs?(?: refis?| refinances?| refinancing)?(?: loans?)?"],
    a: "we do cash-out refinances.", path: "refinance", set: { goal: "cash_out" }, say: "I want to take cash out." },
  { id: "heloc", act: [`get (?:heloc|home equity (?:loan|line(?: of credit)?))`, "(?:use|tap|tap into|borrow against|borrow from|access) (?:home'?s? |home's |house's )?(?:home )?equity"], thing: ["helocs?(?: loans?)?", "home equity (?:loans?|lines?(?: of credit)?)"],
    a: "we do. You can often use your home's equity and leave your first mortgage alone.", path: "tap my home's equity", set: { goal: "heloc" }, card: "heloc-or-heloan" },
  { id: "lower", act: ["(?:lower|reduce) (?:mortgage |house |monthly |monthly mortgage )?payments?"],
    a: "we can take a look at that with you.", no: "We'd be glad to take a look at that with you.", path: "refinance", set: { goal: "refi_lower_payment" } },
  { id: "debt", act: ["(?:pay off|consolidate) (?:credit card |some )?(?:debts?|credit cards?|bills)(?: with (?:my |our )?(?:home'?s? |house )?equity)?"], thing: ["debt consolidation(?: loans?| refinances?)?"],
    a: "we help people with that a lot.", path: "pay off debt" },
  { id: "refi", act: [`(?:refinance|refi)(?: (?:${YES_HOME}|mortgage|loan|home loan))?`], thing: [`(?:refis?|refinances?|refinancing|refinance loans?|mortgage refinances?|mortgage refinancing)`],
    a: "we do refinances.", path: "refinance" },
  { id: "preapproval", act: ["get (?:pre[- ]?approved|pre[- ]?qualified|(?:a )?pre[- ]?approval(?: letter)?)"], thing: ["pre[- ]?approvals?(?: letters?)?"],
    a: "we can help you get started on that, and there's no hard credit check just to talk with us.", path: "buy a home", set: { goal: "buy_home" }, say: "I'm asking about getting pre-approved." },
  { id: "buy", act: [`(?:buy|purchase|finance|get (?:a )?(?:loan|mortgage|financing) (?:for|on|to buy)) ${YES_HOME}`, "get (?:home loan|mortgage)"], thing: ["home loans?", "mortgages", "home purchases?"],
    a: "we'd love to help with that.", no: "We'd love to help with that.", path: "buy a home", set: { goal: "buy_home" } },
  { id: "area", place: 1, a: "we lend all over Colorado. It's home for us too.", path: "loan type" },
];
// "buy a home with an FHA loan", "use my VA loan to buy a house", "refinance with a VA loan": the loan type and what it's for
for (const t of YES_TOPICS) if (t.buy) t.act = [...(t.act || []), `(?:buy|purchase|get) (?:${YES_HOME} )?(?:with|using|through) ${t.buy}${YES_LOAN}?`, `(?:get|use|apply for) ${t.buy}${YES_LOAN}?(?: to buy(?: ${YES_HOME})?)?`];
const YES_PLACE = "(?:colorado|denver|(?:the )?denver (?:metro|area)|colorado springs|fort collins|boulder|co)";
const YES_TIME = "(?:right now|now|today|soon|this year|next year|(?:in |this |next )?(?:the )?(?:spring|summer|fall|winter)|(?:in|within) (?:a few|a couple(?: of)?|two|three|six) months)";
const YES_ACT = [ // asks followed by something they'd do; true = a question (the answer starts with "Yes,")
  [/^(?:can|could|may) (?:i|we)(?: (?:still|also|even))? /, true], [/^(?:can|could|would|will) (?:you|you guys|y'all|someone)(?: please)? help (?:me|us)(?: to)? /, true], [/^(?:can|could) (?:you|you guys) (?=(?:lower|reduce|refinance|consolidate) )/, true],
  [/^(?:is it possible|would it be possible)(?: for (?:me|us))? to /, true], [/^(?:am i|are we) able to /, true], [/^(?:do|can|could) (?:you|you guys) help (?:people|folks|someone|me|us|buyers) /, true],
  [/^(?:i|we) (?:want|would like|need|am looking|are looking|am hoping|are hoping|am trying|are trying|plan|am planning|are planning) to /, false], [/^(?:looking|hoping|trying|wanting|want) to /, false],
  [/^(?:i am|we are) (?:interested in|thinking about|thinking of|looking at|looking into) /, false], [/^(?:thinking about|thinking of|interested in) /, false],
  [/^(?:what|how) about /, true], [/^do (?:you|you guys) help with /, true],
];
const YES_THING = [
  [/^(?:do|can|could|would) (?:you|you guys|y'all)(?: (?:still|also|even))? (?:do|offer|have|handle|provide|finance|work with|help with|help|deal with|write) /, true], [/^(?:can|could) (?:i|we) (?:get|use|apply for|do) /, true],
  [/^(?:what|how) about /, true], [/^(?:is|are) there /, true], [/^(?:can|could) (?:you|you guys) help (?:me|us)? ?with /, true],
  [/^(?:i|we) (?:want|need|would like|am looking for|are looking for|am interested in|are interested in) /, false], [/^(?:looking for|interested in|need) /, false], [/^/, true],
];
const YES_INFO = [/^what (?:is|are) /, /^what's /, /^how (?:do|does) (.+?) work$/, /^(?:can you |could you |please )?(?:tell me (?:more )?about|explain) /];
const YES_DET = /^(?:a|an|any|the|some|my|our|one of your|your)(?: new| next| own)? /;
// A small typo in a long word still counts ("investmant property", "refinace"); short words have to be right
const YES_WORDS = ["rental", "investment", "property", "vacation", "refinance", "refinancing", "conventional", "physician", "assistance", "manufactured", "construction", "renovation", "statement", "employed", "mortgage", "colorado", "purchase", "payment"];
function yesNear(a, b) { // one letter off, missing, extra or swapped
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
function yesNorm(t) {
  let s = String(t || "").toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
  if (!s || s.length > 110) return "";
  s = s.replace(/^(?:hi|hello|hey)(?: there| guys| stephanie| david)?[,.! ]+/, "").replace(/[?!. ]+$/, "");
  if (/[?!.;:%$\d]/.test(s.replace(/\b(?:1st|2nd|203k)\b/g, ""))) return ""; // numbers, or more than one sentence
  s = s.replace(/\bi'd like\b/, "i would like").replace(/\bwe'd like\b/, "we would like").replace(/^i'm\b/, "i am").replace(/^im\b/, "i am").replace(/^we're\b/, "we are").replace(/^(?:so|and|ok|okay|just wondering|i was wondering|wondering)(?: if)?,? /, "").replace(/\bur\b/g, "your").replace(/,? please$/, "").replace(/^please /, "");
  s = s.replace(/^(?:can|could|do|would) (?:you|you guys) help (?:me |us )?with (?:the |a |my |our )?down ?payment$/, "do you have down payment help").replace(/^(i|we) need (?:a |an )?(mortgage|home loan)$/, "$1 want to get a $2");
  return s.split(" ").map((w) => w.length < 6 || YES_WORDS.includes(w) || YES_WORDS.includes(w.replace(/s$/, "")) ? w : (YES_WORDS.find((v) => yesNear(w, v)) || w)).join(" ");
}
const YES_ING = { buying: "buy", purchasing: "purchase", getting: "get", financing: "finance", refinancing: "refinance", using: "use", building: "build", taking: "take", pulling: "pull", tapping: "tap", lowering: "lower", consolidating: "consolidate", paying: "pay", investing: "invest" };
const YES_RE = new Map();
const yesFull = (src, s) => { let r = YES_RE.get(src); if (!r) YES_RE.set(src, r = new RegExp("^(?:" + src + ")$")); return r.test(s); };
function simpleYes(text) {
  let s = yesNorm(text); if (!s) return null;
  // Do you lend in Colorado / Denver?
  const area = s.match(/^(?:do|can|could) (?:you|you guys)(?: (?:do|offer))? (?:lend|work|do loans|loans|help people|help buyers|help)(?: in| around) (.+)$/);
  if (area) return yesFull(YES_PLACE, area[1]) ? { topic: YES_TOPICS.find((t) => t.place), asked: true, co: true } : null;
  // The end of it: a place in Colorado, a time, "with you"
  let co = false, when = "", cut = true;
  while (cut) { cut = false;
    const p = s.match(new RegExp(`^(.+?),? (?:in|around|near) ${YES_PLACE}$`)); if (p) { s = p[1]; co = cut = true; continue; }
    const w = !when && s.match(new RegExp(`^(.+?),? (${YES_TIME})$`)); if (w) { s = w[1]; when = w[2]; cut = true; continue; }
    const y = s.match(/^(.+?) (?:with|through|from) (?:you|you guys|you all)$/); if (y) { s = y[1]; cut = true; }
  }
  // "a" / "my" in front of the thing doesn't change it: "buy a rental home" = "buy rental home"
  const tidy = (x) => x.replace(/\b(buy|purchase|get|finance|refinance|refi|use|build|lower|reduce|tap|tap into|for|on|with|using|through|against|from|access|consolidate|off|buying|financing|building) (?:a|an|the|some|my|our|any|your)(?: new| next| own)? /g, "$1 ").replace(YES_DET, "");
  for (const re of YES_INFO) { const m = s.match(re); if (!m) continue;
    const x = tidy(m[1] || s.slice(m[0].length)).replace(/^(?:your|you) /, "");
    const t = YES_TOPICS.find((k) => k.card && (k.thing || []).some((r) => yesFull(r, x))); return t ? { topic: t, info: true } : null; }
  s = s.replace(/^(.+?) (?:is|are) (?:possible|available|an option|something you do)$/, "$1");
  for (const [list, kind] of [[YES_ACT, "act"], [YES_THING, "thing"]]) for (const [re, asked] of list) {
    const m = s.match(re); if (!m) continue;
    let x = tidy(s.slice(m[0].length)); const w = x.split(" ")[0]; if (kind === "act" && YES_ING[w]) x = tidy(YES_ING[w] + x.slice(w.length));
    const t = YES_TOPICS.find((k) => (k[kind] || []).some((r) => yesFull(r, x))); if (t) return { topic: t, asked, co, when };
  }
  return null;
}
// "Yes, we do FHA loans." to a question, "We do FHA loans." to a statement
const yesSay = (h) => !h.asked || h.topic.no ? h.topic.no || h.topic.a[0].toUpperCase() + h.topic.a.slice(1) : "Yes, " + h.topic.a;
if (typeof module !== "undefined") module.exports = { simpleYes, yesSay, YES_TOPICS };
