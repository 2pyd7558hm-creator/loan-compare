/* ---- Ready-made answers for button questions (David 2026-12-11) ----
   Every button that asks the chat a question (the website's "Is this right for you? Ask us" links on /loan-programs/,
   the question buttons under each calculator's results, and "Let's chat about it") always asks the same thing, so it
   gets the same short answer: shown instantly, with no AI call, no cost and no "I'm human" wait. The AI is only used
   for what people type themselves (and anything typed after a card goes to the AI with the card as context).
   Only questions that arrive from a button are matched (a link with send=1, or a question from our own calculator page);
   a typed question never is.

   Each card: id, m (patterns the button's question matches, lowercase), h (the short answer, bold), d (2 to 4 points),
   go (what the "next step" button starts: buy | refi | equity | debt; none = Stephanie and a question only),
   q (optional: this card's own question, in place of the next-step one), noCalc (true: no calculator button under it), soft (true: no Stephanie button on the
   first question; chat.html offers her only if they hesitate, David 2026-12-30),
   calc (true: the button sits under a calculator, so "Ask about my numbers" is offered).
   Rules: no rates, no payment amounts, no down payment percents or dollar figures (except a card marked figures: true, which
   states a named public assistance program's published terms), no lender or investor names,
   "for buyers who qualify" where it applies, and every card can hand off to Stephanie. Edit wording here; keep it short. */
const CHFA_NEW_RULES = Date.now() >= Date.parse("2027-01-19T00:00:00-07:00");
const CHFA_POINT = CHFA_NEW_RULES
  ? "CHFA (statewide): a second mortgage with no monthly payment, up to $20,000 (most programs: the lesser of $20,000 or 4% of your loan; more for school employees), repaid when you sell, refinance or pay off."
  : "CHFA (statewide): a grant of up to 3% of your loan (max $25,000) that you don't pay back, or a second loan of up to 4% (max $25,000) repaid when you sell, refinance or pay off.";

const CARDS = [
  // ---- New site's program pages (thatmortgagecouple.com, 2026-12-13): each leads with what the program allows ----
  { id: "loan-limit-conv", figures: true, m: [/conventional loan limit/], go: "buy",
    h: "In most Colorado counties, a conventional loan can go up to $855,400 in 2027.",
    d: ["Denver metro counties: $862,500 (Boulder $885,500).", "Mountain counties go higher, up to $1,283,100 in Eagle, Lake and Summit.", "Above your county's limit, a jumbo loan takes over, and we offer those too."] },
  { id: "loan-limit-fha", figures: true, m: [/fha loan limit/], go: "buy",
    h: "FHA limits in Colorado run from $556,010 to $1,283,100 in 2027, depending on the county.",
    d: ["Denver metro counties: $862,500 (Boulder $885,500).", "Larimer $634,800, Weld $575,000, and El Paso and most other counties $556,010.", "Mountain counties go higher; tell us the county and we'll confirm."] },
  { id: "fha-or-va", figures: true, m: [/fha or va/], go: "buy",
    h: "If you're eligible for VA, it usually beats FHA.",
    d: ["VA: no down payment and no monthly mortgage insurance.", "FHA: 3.5% down with a 580+ score, with mortgage insurance up front and monthly.", "If you haven't served, we compare FHA with conventional for you."] },
  { id: "fixed-or-arm", m: [/fixed rate or an adjustable/, /adjustable-rate mortgage make sense/], go: "buy",
    h: "Fixed is the safe choice; an ARM can make sense if you'll move or refinance within a few years.",
    d: ["Fixed: the same principal and interest payment for the whole loan.", "ARM: a lower starting rate for a set number of years, then it adjusts with the market, within set caps.", "How long you plan to keep the home usually decides it."] },
  { id: "interest-only", m: [/interest-only/], go: "buy",
    h: "Interest-only loans lower your payment for the first years.",
    d: ["You pay only interest for a set period, then principal and interest.", "Popular with investors, high earners and larger loans.", "They usually need stronger credit and more down than standard loans."] },
  { id: "low-score", figures: true, m: [/credit score is low/], go: "buy",
    h: "A low score doesn't mean no.",
    d: ["FHA allows scores from 580 with 3.5% down, and from 500 with 10% down.", "Some programs go lower, and a few small fixes can raise a score quickly.", "There's no hard credit check just to talk with us."] },
  { id: "bank-stmt", m: [/with bank statements/], go: "buy",
    h: "Yes, bank statement loans qualify you on deposits instead of tax returns.",
    d: ["12 or 24 months of personal or business bank statements.", "Made for self-employed buyers whose tax returns show a lot of write-offs.", "Usually about two years self-employed, with more down than a standard loan."] },
  { id: "pnl", m: [/p&l|profit and loss/], go: "buy",
    h: "Yes, some loans qualify you on a profit and loss statement.",
    d: ["A P&L, usually prepared or signed by your CPA or tax preparer, instead of tax returns.", "Made for self-employed buyers whose returns don't show their real income.", "Usually needs more down than a standard loan."] },
  { id: "asset", m: [/savings help me qualify/], go: "buy",
    h: "Yes, savings and investments can count as your income.",
    d: ["Asset-based loans turn savings, retirement and investment accounts into qualifying income.", "Great for retirees, investors and anyone with more savings than paycheck.", "No job or tax returns needed for the income part."] },
  { id: "no-income", m: [/without showing my income/], go: "buy",
    h: "Yes, especially for investment properties.",
    d: ["DSCR loans qualify on the property's rent instead of your income.", "Asset-based loans use your savings instead of pay stubs.", "For a home you'll live in, bank statements can stand in for tax returns."] },
  { id: "cannabis", m: [/cannabis/], go: "buy",
    h: "Yes, cannabis-industry income can work.",
    d: ["Some programs accept income from licensed cannabis businesses.", "Works for a home you'll live in, a second home or an investment property.", "Bank statements or a P&L can show the income instead of tax returns."] },
  { id: "dscr", m: [/dscr loan work/],
    h: "A DSCR loan qualifies on the rent, not your income.",
    d: ["No pay stubs or tax returns for your personal income.", "The rent should cover about the full monthly payment.", "You can buy in an LLC, and it needs more down than a home you live in."] },
  { id: "str", m: [/short-term rental income/],
    h: "Yes, short-term rental income can count.",
    d: ["Some DSCR loans use Airbnb or VRBO income, from past bookings or a market estimate.", "No personal income documents needed.", "It needs more down than a home you live in."] },
  { id: "heloc-or-heloan", figures: true, m: [/heloc or a home equity loan/], go: "equity",
    h: "A HELOC is flexible; a home equity loan is a fixed lump sum.",
    d: ["HELOC: a credit line you draw on as needed, usually with a variable rate.", "Home equity loan: one lump sum with a fixed payment.", "Both keep your first mortgage and can go up to 90% of your home's value, counting what you owe."] },
  { id: "buydown", m: [/would a temporary buydown help/], go: "buy",
    h: "A temporary buydown lowers your payment for the first years.",
    d: ["Usually paid by the seller or builder as part of your offer.", "The payment steps up to the full rate after one to three years.", "Helps most if your income will grow or you might refinance."] },
  { id: "first-home", m: [/buying our first home/, /first home\. where do (we|i) start/], go: "buy",
    h: "Start with a pre-approval, then look at down payment help.",
    d: ["Down payment help can cover some or all of the down payment for buyers who qualify, and VA loans need nothing down.", "A pre-approval shows what you can buy and makes your offer stronger.", "There's no hard credit check just to talk with us."] },
  { id: "afford", m: [/how much home could i qualify for/, /how much house can i afford/], go: "buy",
    h: "It mostly comes down to your income, debts and the cash you have.",
    d: ["Lenders compare your monthly debts, including the new payment, with your income.", "FHA and VA can often stretch further than conventional.", "A few quick questions give you a real estimate."] },
  { id: "area", m: [/do you lend in my area/], go: "buy",
    h: "Very likely: we lend all over Colorado and in 40+ states.",
    d: ["Tell us the state and we'll confirm.", "Outside Colorado, a licensed teammate may help with your loan."] },
  // ---- Loan programs page (thatmortgagecouple.com/loan-programs/, one per program) ----
  { id: "conventional", figures: true, m: [/conventional loan right for me/, /conventional loan work for me/], go: "buy",
    h: "Conventional loans fit most buyers with steady income and decent credit.",
    d: ["As little as 3% down for first-time buyers who qualify, 5% otherwise.", "Mortgage insurance under 20% down, and it comes off once you reach 20% equity.", "Credit scores from 620; we compare it side by side with FHA for you."] },
  { id: "fha", figures: true, m: [/look at an fha loan/, /could an fha loan work/], go: "buy",
    h: "FHA is built for smaller down payments and credit that's still building.",
    d: ["3.5% down with a 580+ score, or 10% down with a score from 500.", "More flexible on credit and debts than most loans.", "Mortgage insurance up front and monthly, so we compare it with conventional to see which costs less."] },
  { id: "va", m: [/va loan benefit/, /could a va loan work/], go: "buy",
    h: "If you've served, VA is often the strongest loan there is.",
    d: ["No down payment and no monthly mortgage insurance for eligible veterans, service members and surviving spouses.", "A one-time funding fee that can be rolled into the loan, waived with a service-connected disability.", "No official minimum credit score, and you can use it more than once."] },
  { id: "usda", m: [/usda loan work/, /usda loan/], go: "buy",
    h: "USDA needs no down payment if the home is in an eligible rural area.",
    d: ["No down payment for buyers who qualify.", "Household income limits apply, and the address decides eligibility.", "Plenty of towns outside the big cities count, so send us the address."] },
  // CHFA changes on January 19, 2027 (CHFA notice via Investor Directory note, 2026-12-18): the grant ends, help is a second
  // mortgage only, capped at the lesser of $20,000 or 4%. The card switches by itself on that date (Mountain time).
  // Named Colorado programs get their key points (David 2026-12-12: lead with what each program offers). Public program terms
  // from chfainfo.com/dpa and the metroDPA administrator guide (2026); they change, so the last point hands off to Stephanie.
  { id: "chfa-metro", figures: true, m: [/\bchfa\b/, /\bmma\b/, /metro ?dpa/, /metro down payment assistance/, /metro mortgage assistance/], go: "buy",
    h: "Yes, both can help, and they work a little differently.",
    d: [CHFA_POINT,
      "metroDPA (Metro Down Payment Assistance, formerly called Metro Mortgage Assistance or MMA), sponsored by the City and County of Denver, for many Front Range areas: 3% or 4% of your loan as a 0% interest second loan, repaid when you sell, refinance or pay off.",
      "Both: income and price limits that depend on the county, a homebuyer class, credit scores from about 620, and you don't have to be a first-time buyer.",
      "Program terms and limits are set by each program and can change, so Stephanie checks which one gives you the most for your situation."] },
  { id: "dpa", m: [/down payment assistance/, /down payment help/, /first-time home buyer programs/], go: "buy",
    h: "Down payment help is often bigger than people think.",
    d: ["Programs can cover some or even all of the down payment, and sometimes closing costs, depending on the area and your qualifications.", "Options include CHFA and metroDPA in Colorado, FHA and conventional assistance, and gift money from family.", "Income limits, price limits and terms vary by program and can change."] },
  { id: "jumbo", m: [/jumbo loan/], go: "buy",
    h: "For homes above standard loan limits, shopping really pays off.",
    d: ["Jumbo terms vary a lot from lender to lender.", "Lenders look closely at credit, income and the savings you'll have left after closing.", "We compare options across many lenders to find the best fit."] },
  { id: "buy-before-sell", m: [/buy my next home before i sell/, /next home before we sell/], go: "buy",
    h: "Yes, buying before you sell is often doable.",
    d: ["Your current home's equity, through a HELOC or a bridge loan, can fund the next down payment.", "Or keep your current home as a rental. The rent can sometimes help you qualify.", "The best route depends on your equity, income and timing."] },
  { id: "condo", m: [/condo i want isn't approved/, /condo .*(not|isn't) (approved|warrantable)/, /non-warrantable condo/, /condo-?tel/], go: "buy",
    h: "A condo that doesn't pass a standard review isn't a dead end.",
    d: ["Condo-hotels, rental-heavy buildings and HOAs with issues need a lender that specializes in them.", "These loans may need more down or a slightly higher rate.", "Send us the building name and we'll check which options fit it."] },
  { id: "manufactured", m: [/manufactured home/], go: "buy",
    h: "Yes, manufactured and modular homes can be financed.",
    d: ["Several FHA and conventional options for buyers who qualify.", "The foundation, how the home is titled and its age all matter.", "If you already own the land, its value may help."] },
  { id: "self-employed", m: [/i'm self-employed\. how can i qualify/, /^i'm self-employed\b/], go: "buy",
    h: "Self-employed buyers have more options than they used to.",
    d: ["Qualify with tax returns, or with bank statements, a profit and loss statement or 1099s instead.", "Lenders usually look for about two years in business, but some accept less.", "We'll find the way that shows your income best."] },
  { id: "doctor", m: [/medical professional/], go: "buy",
    h: "Doctor loans are built for medical professionals, including residents.",
    d: ["For doctors, dentists, pharmacists and vets.", "Low down payment options and no mortgage insurance.", "Many allow a signed job contract before your start date and treat student loans more flexibly."] },
  { id: "attorney-pilot", m: [/attorney (and|or) (airline )?pilot/, /attorney home loan/, /pilot home loan/], go: "buy",
    h: "Attorneys and airline pilots can qualify for a special professional loan.",
    d: ["For attorneys with active bar status and pilots with an ATP certificate.", "Low down payment options and no mortgage insurance.", "Loan sizes go well into jumbo range."] },
  { id: "credit", m: [/qualify after a credit problem/, /bankruptcy or foreclosure/], go: "buy",
    h: "A past credit problem doesn't always mean no.",
    d: ["Many lenders have options after late payments, collections, bankruptcy or foreclosure, sometimes sooner than people expect.", "High debt or unusual income can often be worked with too.", "There's no hard credit check just to talk with us."] },
  { id: "itin", m: [/mortgage with an itin/, /foreign national/], go: "buy",
    h: "Yes, you can buy with an ITIN instead of a Social Security number.",
    d: ["ITIN loans use your ITIN, with tax returns or bank statements to show income.", "Buyers from outside the U.S. have foreign national options too.", "These loans usually need more down than standard loans."] },
  { id: "reverse", m: [/reverse mortgage/],
    h: "A reverse mortgage can help homeowners 62 and older use their equity.",
    d: ["Turn equity into cash or a line of credit, or use one to buy your next home.", "You still pay property taxes, insurance and upkeep.", "It's a big decision, so we walk through it together, and family is welcome on the call."] },
  { id: "construction", m: [/build a home or buy land/, /build a home/, /buy land/],
    h: "Yes, we help with building a home and buying land.",
    d: ["Construction loans cover the build, and some become your regular mortgage when it's done.", "Land loans cover lots and acreage, including rural lots with wells and septic.", "Your builder, plans and budget shape which loan fits."] },
  { id: "investor", m: [/how do investor loans work/, /rental that would rent for .* what loan options/],
    h: "Investor loans can qualify you on your income or on the property's rent.",
    d: ["Conventional investment loans use your income and tax returns.", "DSCR loans qualify on the property's rent instead of your personal income.", "Both usually need more down than a home you live in."] },
  { id: "1031", m: [/1031 exchange/],
    h: "Yes, we line up the new loan to fit your 1031 deadlines.",
    d: ["The exchange has set deadlines to name and close on the new property, so getting approved early matters.", "The exchange company holds the sale money; the loan covers the rest.", "Your CPA handles the tax side and we handle the financing. We've done one ourselves."] },
  { id: "second-home", m: [/thinking about a second home/], go: "buy",
    h: "Second homes have their own rules, and often better terms than a rental.",
    d: ["It needs to be a place you use yourself, not one you rent out full time.", "Mountain condos often need the right lender.", "You'll qualify carrying both housing payments."] },
  { id: "fix-flip", m: [/fix and flip loans/, /fix and flip/, /hard money/],
    h: "Fix and flip loans are short-term loans to buy, renovate and resell.",
    d: ["They can cover part of the purchase and the renovation budget.", "Lenders look at the deal and your experience more than your personal income.", "They cost more than a regular mortgage because the loan is short."] },
  { id: "refinance", m: [/^should i refinance\??$/], go: "refi",
    h: "Refinancing makes sense when the savings beat the costs.",
    d: ["Common reasons: lower the payment, change the term, drop mortgage insurance, or take cash out.", "We look at how long it takes to earn back the closing costs.", "If now isn't the time, we can keep an eye on rates for you."] },
  { id: "heloc-vs-cashout", m: [/heloc or cash-out/, /compared a heloc with a cash-out/, /heloc be better than a cash-out/], go: "equity",
    h: "It mostly comes down to the rate on your current mortgage.",
    d: ["A HELOC keeps your first mortgage and its rate, and you borrow only what you use.", "A cash-out refi replaces your mortgage with one new, larger loan.", "Your current rate and how much you owe help decide which one fits."] },
  // Website HELOC pages, "Have a HELOC offer?" button: chat first, paperwork later (our loan offer page can't read a HELOC offer)
  { id: "heloc-offer", m: [/^i have a heloc offer\. can you look it over\??$/], noCalc: true, soft: true,
    h: "Yes, we'd be glad to look it over.",
    d: ["HELOCs don't come with a Loan Estimate, so there's no form to upload. Look for these in your offer or HELOC disclosures.", "The rate: is it fixed or variable, and is it a starter rate that changes later?", "The costs: setup fees, a yearly fee, or a fee for closing the line early.", "The payment: is it interest only at first, and when does that end?"],
    q: "What rate does your offer show? Just type what you know. No paperwork needed." },
  { id: "renovation", m: [/finance repairs with my mortgage/, /renovate in one loan/], go: "buy",
    h: "Yes, you can roll repairs into your mortgage.",
    d: ["Renovation loans combine the purchase or refinance with the cost of repairs or upgrades in one loan.", "There are FHA, conventional and VA options.", "You'll need a contractor's bid, and the work is paid out as it's done."] },

  // ---- Calculator buttons (the question buttons under results, and "Let's chat about it") ----
  { id: "aff-fit", calc: true, m: [/what price range fits me/], go: "buy",
    h: "Your result is a solid starting point.",
    d: ["The price that fits depends most on income, monthly debts and the cash you have.", "The loan type matters too: FHA and VA can stretch further than conventional for some buyers.", "Down payment help can add to what you've saved."] },
  { id: "lower-payment", calc: true, m: [/lower the monthly payment/], go: "buy",
    h: "There are several ways to lower the payment.",
    d: ["A bigger down payment, or down payment help, means a smaller loan.", "A seller-paid rate buydown can lower the rate for the first years or for good.", "Mortgage insurance costs differ between loan types, so comparing them matters.", "Property taxes and HOA dues vary by area and add up."] },
  { id: "keep-or-sell", calc: true, m: [/keep it as a rental or sell/], go: "keep",
    h: "Keep or sell comes down to cash flow, equity and your next home.",
    d: ["Keeping it can build wealth if the rent covers the payment and upkeep.", "Selling frees up equity for your next down payment.", "Taxes matter, so ask your CPA about capital gains before deciding."] },
  { id: "rent-counted", calc: true, m: [/how do lenders count (that|the) rent/], go: "keep",
    h: "Lenders usually count most of the expected rent, not all of it.",
    d: ["A share is held back for vacancy and upkeep.", "A signed lease and the appraiser's rent estimate are the usual proof.", "Landlord experience can help, but it isn't always required."] },
  { id: "dscr-qualify", calc: true, m: [/would this qualify for a dscr/],
    h: "DSCR loans compare the rent with the full monthly payment.",
    d: ["Rent that covers the payment is the usual goal, and more cushion often means better pricing.", "Some programs go below that, often with more down or a slightly higher rate.", "Your result above shows where your numbers land."] },
  { id: "dscr-credit", calc: true, m: [/credit score and reserves do dscr/],
    h: "DSCR loans focus on the property, but credit and savings still count.",
    d: ["A higher score usually means better pricing and less down.", "Lenders want a few months of payments in savings after closing.", "Lower scores can still work with more down."] },
  { id: "dscr-less-down", calc: true, m: [/put less than .* down with a dscr/],
    h: "Sometimes, depending on your credit and the rent.",
    d: ["Most DSCR programs need more down than a home you live in.", "Strong credit and rent that easily covers the payment can open lower down options.", "Less down usually means a slightly higher rate."] },
  { id: "equity-amount", calc: true, m: [/how much equity could i borrow/, /how much cash could i take out of a/], go: "equity",
    h: "It depends on your home's value, what you owe and the loan type.",
    d: ["Lenders let you borrow up to a share of the value, minus what you owe.", "HELOCs and cash-out refis have different limits.", "Your credit score and the property type change the limit."] },
  { id: "heloc-speed", calc: true, m: [/how long does a heloc take/], go: "equity",
    h: "Both usually take a few weeks.",
    d: ["Either way you'll need a value check, title work and income documents.", "Having pay stubs, tax returns and statements ready speeds things up.", "On a home you live in, there's a short waiting period after signing before the money is released."] },
  { id: "buy-or-wait", calc: true, m: [/whether to buy now or wait/], go: "buy",
    h: "Waiting can mean a lower rate, but often a higher price.",
    d: ["If prices keep rising, waiting can cost more than a small rate drop saves.", "If rates fall after you buy, refinancing is an option, though it has costs.", "Your timeline and how sure you are about the area matter most."] },
  { id: "refi-later", calc: true, m: [/rates drop later, how does refinancing work/], go: "buy",
    h: "If rates drop later, a refinance can lower your payment.",
    d: ["A refinance replaces your loan, with closing costs a lot like buying.", "It's worth it when the monthly savings earn back the costs in a reasonable time.", "Rates are never guaranteed to fall, so buy a payment you're comfortable with today."] },
  { id: "preapproval", calc: true, m: [/what would i need to get pre-?approved/], go: "buy",
    h: "Getting pre-approved is the first step, and it's simpler than people think.",
    d: ["We look at income, debts, savings and credit.", "Have recent pay stubs, W-2s or tax returns, and bank statements handy.", "A pre-approval letter shows sellers you're ready."] },
  { id: "rent-or-buy", calc: true, m: [/is buying a good move for me/], go: "buy",
    h: "Buying usually wins the longer you stay.",
    d: ["Each payment builds equity instead of paying a landlord.", "Upfront costs mean buying works best if you'll stay a few years.", "Your result above shows the break-even for your numbers."] },
  { id: "cash-needed", calc: true, m: [/how much cash would i need to buy/], go: "buy",
    h: "You'll need cash for the down payment and closing costs, often less than people think.",
    d: ["Down payment help can cover some or all of the down payment.", "The seller can sometimes pay part of your closing costs.", "Gift money from family can be used too."] },
  { id: "consolidate", calc: true, m: [/rolling my debts into a refinance/], go: "debt",
    h: "Rolling debts into your mortgage can cut your monthly bills a lot.",
    d: ["You trade several high-rate payments for one lower-rate payment.", "It can mean paying that debt off over a longer time, so total interest matters.", "If your current mortgage rate is low, a HELOC may beat a cash-out refi."] },
  { id: "extra-or-invest", calc: true, m: [/pay extra each month or invest/],
    h: "It depends on your mortgage rate compared with what investing could earn.",
    d: ["Paying extra is a sure return equal to your mortgage rate.", "Investing may earn more over time, but it isn't guaranteed.", "Make sure you have emergency savings first."] },
  { id: "15-year", calc: true, m: [/would a 15-year loan save/],
    h: "A 15-year usually has a lower rate, but a higher required payment.",
    d: ["It saves the most interest if the payment is comfortable.", "Paying extra on a 30-year keeps a lower required payment for flexibility.", "Many people take the 30-year and pay extra when they can."] },
  { id: "recast", calc: true, m: [/recast the loan/],
    h: "Paying extra doesn't lower your payment by itself, but a recast can.",
    d: ["Extra payments shorten the loan; the monthly payment stays the same.", "A recast re-figures the payment after a large lump sum, usually for a small fee.", "Not every loan allows it (FHA and VA usually don't), so check with your loan servicer."] },
  { id: "arm-fit", calc: true, m: [/arm with a 30-year fixed/],
    h: "An ARM can make sense if you'll likely move or refinance before it adjusts.",
    d: ["You get a lower starting rate for the fixed period.", "After that the rate can go up or down, within set limits.", "If you plan to stay a long time, a fixed rate is the safer choice."] },
  { id: "arm-adjust", calc: true, m: [/arm rate changes and caps/],
    h: "After the fixed period, the rate follows a market index plus a set margin.",
    d: ["Caps limit how much it can change at the first adjustment, each one after, and over the life of the loan.", "It can go down as well as up.", "Your Loan Estimate shows the exact caps and the highest the rate could ever be."] },
  { id: "arm-refi", calc: true, m: [/refinance an arm before/],
    h: "Yes, many people refinance an ARM before it adjusts.",
    d: ["It works like any refinance, with similar closing costs.", "You'll need to qualify again at that time, so it isn't guaranteed.", "Plan for the payment it could adjust to, just in case."] },
  { id: "equity-later", calc: true, m: [/once i build equity/], go: "buy",
    h: "Equity gives you options down the road.",
    d: ["A HELOC or home equity loan lets you borrow against it and keep your mortgage.", "A cash-out refi replaces your loan with a larger one.", "Enough equity can also remove mortgage insurance."] },
  { id: "how-much-down", calc: true, m: [/how much should i put down/], go: "buy",
    h: "Put down enough to be comfortable, not necessarily everything.",
    d: ["More down lowers the payment and can remove mortgage insurance.", "Keeping savings for emergencies and repairs matters too.", "The down payment is often a lot less than people think, and help programs can cover some of it."] },
  { id: "dscr-or-conv", calc: true, m: [/dscr loan or a conventional/],
    h: "It usually comes down to how your income shows on paper.",
    d: ["Conventional often costs less if your tax returns show strong income.", "DSCR skips personal income and looks at the rent, which helps self-employed investors and those with several properties.", "DSCR usually costs a bit more, so we compare both."] },
  { id: "investor-down", calc: true, m: [/how much do i need down on an investment/],
    h: "Investment properties need more down than a home you live in.",
    d: ["How much depends on the loan type, number of units and your credit.", "DSCR loans often need a bit more than conventional.", "Lenders also like to see savings left over after closing."] },
  { id: "cash-or-finance", calc: true, m: [/better to pay cash or take a mortgage/], go: "buy",
    h: "Paying cash saves interest; financing keeps your money working.",
    d: ["Cash wins if the money would otherwise earn less than the mortgage rate.", "Financing keeps savings available for emergencies and investing.", "A cash offer can win the house, and you can still finance afterward."] },
  { id: "cash-then-finance", calc: true, m: [/buy with cash, can i take a mortgage/], go: "buy",
    h: "Yes, you can buy with cash and take a mortgage afterward.",
    d: ["It's called delayed financing, and it gets your cash back soon after you buy.", "You'll need records showing where the cash came from.", "It lets you win with a cash offer and still keep your savings."] },
  { id: "payment-if-financed", calc: true, m: [/what would my payment be on a/], go: "buy",
    h: "Your payment depends on the price, down payment, rate, taxes and insurance.",
    d: ["The calculator above shows an estimate with your numbers.", "Mortgage insurance may apply with a smaller down payment.", "Stephanie can give you an exact quote."] },
  { id: "which-offer", calc: true, m: [/comparing two loan offers/],
    h: "The better offer depends on how long you'll keep the loan.",
    d: ["Paying more upfront for a lower rate only pays off if you keep the loan long enough.", "Compare the Loan Estimates line by line, especially lender fees and points.", "Your result above shows the break-even."] },
  { id: "pay-points", calc: true, m: [/whether paying points for a lower rate is worth it/, /should i pay the points or keep the cash/, /why (paying )?points do(es)? or do(es)?n't make sense/],
    h: "Points make sense if you keep the loan past the break-even.",
    d: ["Points are paid upfront to lower your rate.", "Divide the cost by the monthly savings to see how long it takes to earn it back.", "If you might refinance or move soon, keeping the cash is usually better."] },
  { id: "points-refi-later", calc: true, m: [/refinance in a couple of years, does paying points/],
    h: "Usually not. Points only pay off if you keep the loan long enough.",
    d: ["If you refinance before the break-even, the rest of what you paid in points is lost.", "Keeping the cash, or a lower-cost option, is often better when you expect to refinance.", "The calculator above shows your break-even."] },
  { id: "points-or-down", calc: true, m: [/for points or for a bigger down payment/],
    h: "It depends on mortgage insurance and how long you'll keep the loan.",
    d: ["If more down removes or lowers mortgage insurance, that often wins.", "Points help more on a loan you'll keep a long time.", "The calculator above compares both with your numbers."] },
  { id: "look-at-offers", calc: true, m: [/could you look at them and tell me/],
    h: "Yes, we'd be glad to look at your offers.",
    d: ["Send us the Loan Estimates and we'll compare them line by line.", "We'll show you where the costs differ and what we could do.", "No hard credit check needed to look."] },
  { id: "lower-cash-to-close", calc: true, m: [/how much cash will i need to close/], go: "buy",
    h: "There are several ways to lower your cash to close.",
    d: ["Ask the seller to pay some of your closing costs.", "Down payment help can cover some or all of the down payment and costs.", "Gift money from family can be used.", "A lender credit can cover costs in exchange for a slightly higher rate."] },
  { id: "seller-costs", calc: true, m: [/can the seller pay some of my closing costs/], go: "buy",
    h: "Yes, sellers can often pay some of your closing costs.",
    d: ["It's negotiated in your offer, usually with your agent's help.", "Each loan type limits how much the seller can pay, based on the price and your down payment.", "Seller money can also pay for a rate buydown."] },
  { id: "buydown-worth", calc: true, m: [/temporary buydown on a .* worth it/], go: "buy",
    h: "A temporary buydown helps most in the first years, especially when the seller pays.",
    d: ["It lowers the payment for the first one to three years, then goes to the full rate.", "A permanent buydown lowers the rate for the life of the loan.", "If you might refinance soon, a temporary buydown often makes more sense."] },
  { id: "seller-buydown", calc: true, m: [/seller or builder pay for a temporary buydown/], go: "buy",
    h: "Yes, sellers and builders often pay for temporary buydowns.",
    d: ["It's negotiated in your offer.", "It counts toward the limit on what the seller can pay.", "On most loans you still qualify at the full rate."] },
  { id: "temp-or-perm", calc: true, m: [/temporary buydown or a permanently lower rate/], go: "buy",
    h: "It depends on how long you keep the loan.",
    d: ["Temporary: lower payments for the first years only.", "Permanent: a lower rate for the whole loan, paid upfront with points.", "The longer you keep the loan, the more a permanent buydown tends to win."] },
];
// "Let's chat about it" on a calculator with no set question: no card, just "what would you like to know?" (they type, the AI answers)
const CARD_ASK_NUMBERS = /^i used your .{1,60} calculator and have a question about my numbers/;

// The next-step buttons under every card, and what each one starts
const CARD_GO = {
  buy: { q: "Want a quick look at what could fit you? It's just a few taps.", chip: "See what fits me", path: "buy a home" },
  refi: { q: "Want to see if a refinance makes sense for you? It's just a few taps.", chip: "See if it makes sense", path: "refinance" },
  equity: { q: "Want a quick look at your equity options? It's just a few taps.", chip: "Check my equity", path: "tap my home's equity" },
  debt: { q: "Want a quick look at your options? It's just a few taps.", chip: "Check my options", path: "pay off debt" },
  keep: { q: "Want a quick look at keeping it versus selling? It's just a few taps.", chip: "Compare keep vs sell", path: "keep or sell my home" },
};
const CARD_STEPH = "Talk to Stephanie", CARD_ASK = "Ask a question", CARD_ASK_CALC = "Ask about my numbers";
const CARD_NO_GO_Q = "Want Stephanie to look at your situation? Or type your question below.";

// Region cards on the Colorado page (Website, David 2026-12-13): "We're looking at homes in Douglas County. What loan options fit?"
// gets a short card that asks what they want to do, then the quick questions for that choice (no program rundown, no AI call)
const REGION_Q = /^we're looking at homes (?:in|on) (?:the )?(.{2,40}?)\. what loan options fit\??$/;
const REGION_CHOICES = [
  { chip: "Buy my first home", path: "buy a home", say: "I'm buying my first home.", set: { first_time_buyer: 1, goal: "buy_first_home" } },
  { chip: "Move up or buy my next home", path: "buy a home", say: "I'm buying my next home.", set: { first_time_buyer: 0, buying_next: 1, goal: "buy_home" } },
  { chip: "Buy a second home or rental", path: "buy a home", say: "I'm buying a second home or a rental property.", set: { first_time_buyer: 0, goal: "buy_home" } },
  { chip: "Refinance or use my equity", path: "refinance", say: "I want to refinance or use my home's equity." },
  { chip: "Something else (type it)" },
];
const REGION_NAME = { "denver metro": "the Denver metro", "mountains": "the mountains", "western slope": "the Western Slope", "eastern plains": "the Eastern Plains" };
function regionCard(t) {
  const m = t.match(REGION_Q); if (!m) return null;
  const raw = m[1].trim(), key = raw.toLowerCase();
  const area = REGION_NAME[key] || raw.replace(/\b([a-z])([a-z]*)/g, (x, a, b) => /^(and|of|the)$/.test(x) ? x : a.toUpperCase() + b);
  return { id: "region", region: true, h: `Buying or refinancing in ${area}?`, d: ["Tell us a little about what you're looking to do, and we'll point you to the programs that fit."] };
}
const cardNorm = (q) => String(q || "").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
// The card for a button's question, or null (then the AI answers as before)
function cardFor(q) {
  const t = cardNorm(q);
  if (!t) return null;
  if (CARD_ASK_NUMBERS.test(t)) return { id: "ask-numbers" };
  const rc = regionCard(t); if (rc) return rc;
  return CARDS.find((c) => c.m.some((r) => r.test(t))) || null;
}
// The chat message for a card: the answer box, then the next-step question with its buttons
function cardMessage(c) {
  if (c.region) {
    const q = "What are you looking to do?";
    return { who: "a", text: q, msg: "", q, rec: { k: "Quick answer", headline: c.h, details: c.d.join("\n") }, quick: [...REGION_CHOICES.map((x) => x.chip), CARD_STEPH], card: c.id };
  }
  const g = c.go && CARD_GO[c.go];
  const q = c.q || (g ? g.q : CARD_NO_GO_Q);
  // No "Ask a question" chip: the typing box is right there (David 2026-12-12: "doesn't make sense"). Calculator cards keep "Ask about my numbers".
  const chips = [...(g ? [g.chip] : []), ...(c.soft ? [] : [CARD_STEPH]), ...(c.calc ? [CARD_ASK_CALC] : [])];
  return { who: "a", text: q, msg: "", q, rec: { k: "Quick answer", headline: c.h, details: c.d.map((x) => "• " + x).join("\n") }, quick: chips, card: c.id, ...(c.soft ? { soft: true } : {}) };
}
if (typeof module !== "undefined") module.exports = { REGION_CHOICES, CARDS, CARD_GO, CARD_STEPH, CARD_ASK, CARD_ASK_CALC, cardFor, cardMessage };
