// Run: node tests/chat-yes.test.js   (free: no AI, no browser)
// Which typed questions get an instant answer, and which must still go to the AI (David 2027-01-02)
const { simpleYes, yesSay, YES_TOPICS } = require("../chat-yes.js");
const { CARDS } = require("../chat-cards.js");
const YES = {
  rental: ["Can I buy a rental home?", "can i buy a rental", "Do you do investment property loans?", "Could we buy an investment property in Colorado?", "What about a rental property?", "I want to buy a rental home", "Can I get a loan for a rental property?", "can I buy an investmant property", "Do you finance rentals?", "Can I buy a rental house in the spring?", "We're thinking about buying a rental"],
  str: ["Can I buy an Airbnb?", "do you do short-term rental loans"], dscr: ["Do you do DSCR loans?", "dscr loan?"],
  second: ["Can I buy a second home?", "Can we buy a vacation home?", "Do you do second home loans?", "what about a second home"],
  fha: ["Do you do FHA loans?", "FHA?", "Can I get an FHA loan?", "what about fha", "Can I buy a house with an FHA loan?"], va: ["Do you offer VA loans?", "Can I use my VA loan?", "Can I use my VA benefits?", "Hi, do you guys do VA loans?"],
  usda: ["Do you have USDA loans?"], jumbo: ["do you do jumbo loans"], conventional: ["Do you do conventional loans?"], doctor: ["Do you have physician loans?", "do you do doctor loans"],
  self: ["Do you work with self-employed people?", "Can I buy a home if I'm self-employed?", "Do you do bank statement loans?", "Can I get a mortgage if I'm self employed?"],
  first: ["Can you help me buy my first home?", "Do you help first-time buyers?", "Do you work with first time home buyers?"],
  dpa: ["Do you have down payment assistance?", "Can I get help with the down payment?", "Do you do CHFA?", "Is there down payment assistance?", "Can you help with the down payment?"],
  before: ["Can I buy before I sell?", "Can we buy our next home before we sell this one?"], reno: ["Can I buy a fixer upper?", "Do you do renovation loans?"], build: ["Can I build a home?", "Do you do construction loans?"],
  manufactured: ["Can I buy a manufactured home?"], cashout: ["Can I take cash out?", "Do you do cash-out refinances?", "Can I get cash out of my house?"],
  heloc: ["Do you do HELOCs?", "Can I get a HELOC?", "Can I use my home equity?", "can i tap my equity", "Do you have home equity loans?"],
  lower: ["Can you lower my payment?", "Can I lower my mortgage payment?"], debt: ["Can I pay off credit card debt?", "can i consolidate debt"],
  refi: ["Can I refinance?", "can i refinace my house", "Do you do refinances?", "Can I refinance my mortgage?"],
  preapproval: ["Can I get pre-approved?", "How about a preapproval?", "Can you help me get preapproved?"], buy: ["Can I buy a house?", "Can I buy a home in Colorado?", "Can you help me buy a condo?", "Can we buy a home next year?", "Do you do mortgages?", "Can I get a mortgage?"],
  area: ["Do you lend in Colorado?", "Do you work in Denver?"],
};
const INFO = { fha: "What is an FHA loan?", va: "How do VA loans work?", dscr: "How does a DSCR loan work?", heloc: "what's a heloc", doctor: "Tell me about the physician loan", jumbo: "What is a jumbo loan?", usda: "explain usda loans", dpa: "How does down payment assistance work?" };
const AI = ["Can I buy a rental home with bad credit?", "Can I buy a rental home but live in it first?", "Can I buy a rental home in Texas?", "Can I buy a home with 3% down?", "Can I buy a $400k house?", "Can I buy a house after bankruptcy?", "Can I buy a rental home and refinance mine?",
  "Can I buy a house with no money down?", "Can I buy my parents' house?", "Can I buy the house I'm renting?", "Can I rent out my home?", "Can I refinance my rental?", "Can I get a HELOC on a rental property?", "Can I get an FHA loan for a rental?", "Can I use a VA loan twice?", "Can my client get an FHA loan?",
  "Can I buy a horse?", "Can I buy a house in Florida?", "Do you lend in Texas?", "Can I get a VA loan if I was in the reserves?", "What's the FHA rate?", "What are your rates?", "How much can I afford?", "Can I buy a home on an H1B visa?", "Can I buy a mobile home?", "Can I refinance after divorce?",
  "Is FHA better than conventional?", "FHA or VA?", "Do you do commercial loans?", "Do you do reverse mortgages?", "Do you do car loans?", "Can I get out of my mortgage?", "Can you buy my house?", "Why can't I buy a rental home?", "Should I buy a rental home?", "Should I refinance?", "Can I buy a second home with a VA loan?",
  "Can I buy another home?", "Can I buy?", "Hi", "yes", "Thanks", "Colorado", "home", "buy", "Can I buy a rental home? I have 20k saved", "How do I buy a rental home?", "Do you have a mortgage?", "Can't I buy a rental home?", "I don't want to refinance", "Can I get pre-approved without a credit check?", "Do you do loans for doctors with bad credit?", "Can you lower my rate?",
  "Do you help with mortgages for felons?", "When can I refinance?", "Can I use my equity to buy a rental?", "Can I buy land?", "Can I get a mortgage at 70?", "Can I still buy a home after losing my job?"];
let bad = 0, n = 0; const no = (m) => { bad++; console.log("FAIL", m); };
for (const [id, list] of Object.entries(YES)) for (const q of list) { n++; const h = simpleYes(q); if (!h || h.info || h.topic.id !== id) no(`${q} -> ${h ? h.topic.id + (h.info ? " info" : "") : "AI"}, want ${id}`); }
for (const [id, q] of Object.entries(INFO)) { n++; const h = simpleYes(q); if (!h || !h.info || h.topic.id !== id) no(`${q} -> ${h && h.topic.id}, want the ${id} card`); }
for (const q of AI) { n++; const h = simpleYes(q); if (h) no(`${q} -> ${h.topic.id}, want the AI`); }
for (const t of YES_TOPICS) {
  if (!YES[t.id]) no("untested topic " + t.id);
  if (t.card && !CARDS.some((c) => c.id === t.card)) no("no card " + t.card);
  for (const asked of [true, false]) { const s = yesSay({ topic: t, asked }); if (/[$%]|\d|\brates?\b|you qualify|approved\b/i.test(s) || s.length > 175) no("wording: " + s); }
}
console.log(bad ? `\n${bad} of ${n} failed` : `all passed (${n} questions)`); process.exit(bad ? 1 : 0);
