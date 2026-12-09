-- Life-event answers for the website chat (David 2026-12-09).
-- One card per life event (divorce, 1031 exchange, inheriting a home, trusts, ...). Staff edit them on life-events.html;
-- the website chat (draft-reader) reads the active cards with the service role and picks up edits within about 10 minutes.
-- The row with slug 'handoff' holds the closing line used on every topic (in its facts column).
-- Nothing private here: general information only, never client data.
create table if not exists public.life_events (
  slug text primary key,
  title text not null,
  sort_order int not null default 100,
  active boolean not null default true,
  facts text not null default '',
  personal_line text not null default '',
  helpers text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.life_events enable row level security;
drop policy if exists "staff read life events" on public.life_events;
create policy "staff read life events" on public.life_events for select to authenticated using (public.is_staff());
drop policy if exists "staff edit life events" on public.life_events;
create policy "staff edit life events" on public.life_events for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.life_events to authenticated;
grant all on public.life_events to service_role;

-- Starting cards (from David's edits of the draft doc, 2026-12-09). "on conflict do nothing" never overwrites staff edits.
insert into public.life_events (slug, title, sort_order, facts, personal_line, helpers) values
('handoff', 'Closing line used on every topic', 0,
$t$This is general information, not tax or legal advice. Your CPA, attorney or a 1031 exchange company handles that part. Stephanie is happy to walk through how the loan side fits your situation.$t$, '', ''),

('divorce', 'Divorce and the house', 10,
$t$- Taking a name off the deed (a quitclaim) does NOT take that person off the mortgage. Both people stay responsible for the loan until it is refinanced, paid off, or the lender releases one of them.
- Common paths: one spouse keeps the house and refinances into their own name (often paying the other spouse their share of the equity), or the house is sold and the money is split.
- Sometimes the spouse keeping the house can keep the current loan, and its rate, by taking it over (an assumption) with the current loan servicer and having the other spouse released. Whether that's possible depends on the loan and the servicer; the servicer usually requires the final divorce decree and checks that the person keeping the loan qualifies on their own.
- If the timing isn't right because of the market, the decree can spell out when the home will be sold or refinanced down the line.
- An equity buyout written into the divorce decree can often be done as a regular refinance rather than a cash-out refinance, which can mean better terms.
- Alimony or child support received can count as income to qualify, but only if they want it counted; nobody has to share it. Lenders usually want proof it has been received for several months and that it will continue for at least 3 more years.
- Support someone pays counts as a monthly debt.
- The timing and what the decree says matter a lot, so it helps to talk with a loan officer early, ideally before the divorce is filed.$t$,
$t$David and Stephanie have both been through a divorce themselves, so they know how stressful the house part can be.$t$,
$t$Divorce attorney or mediator (the decree, who gets what), CPA (taxes on a sale).$t$),

('1031', '1031 exchanges', 20,
$t$- What it is: a 1031 exchange (named for Section 1031 of the tax code) lets an investor sell an investment or business property and buy another one while putting off (deferring) capital gains tax. It defers the tax; it doesn't erase it.
- Like-kind property: since 2018 only real estate qualifies. Almost any investment or business real estate in the US counts as like-kind to any other: a rental house for an apartment building, land, a commercial building, or a vacation home used as a rental. A primary home, a fix-and-flip, and property outside the US don't qualify.
- Requirements: the same taxpayer that sells has to buy; the sale money goes to a qualified intermediary (an independent 1031 exchange company), never to the seller; both properties must be held for investment or business.
- Deadlines: 45 days after the sale to name the replacement options in writing, and 180 days to close on the new one (or the tax return due date, if sooner). No extensions except for declared disasters.
- Ways to name replacement options: up to 3 properties of any value; or any number as long as their total value is no more than 200% of what was sold; or more than that only if at least 95% of what was named is actually bought.
- Boot: anything received that isn't like-kind property is taxable "boot." Cash boot = cash taken out. Mortgage boot = the new loan is smaller than the one paid off and no extra cash makes up the difference. To defer all of the tax: buy equal or greater value, put in all the cash, and replace the loan amount.
- Types: delayed (sell first, buy later; the most common), simultaneous (same day), reverse (buy first, sell later; more complex and costly), and improvement or build-to-suit (exchange money used to improve the new property).
- Steps: talk to a CPA, line up the exchange company before the sale closes, put exchange language in the sale contract, close the sale with the money going to the exchange company, name options within 45 days, close the purchase within 180 days.
- Disqualified parties: the money has to go through an independent 1031 exchange company. The seller's own agent, attorney, CPA or employee within the past 2 years, or close relatives, can't hold it.
- Agent's role: spot the 1031 early, add the exchange clause to the contract, and keep the timeline moving. Agents and loan officers aren't tax advisors.
- A home that was once a primary residence: if a rental was lived in earlier, or a home later became a rental, a 1031 can sometimes be combined with the home-sale exclusion (Section 121). The split depends on how long it was lived in and rented, so a CPA (working with the 1031 exchange company) runs that math.
- Trickier cases: related-party sales, partnerships splitting up, vacation homes, and moving into the new property later all have extra rules.
- How the mortgage fits: the 180-day clock doesn't wait, so getting pre-approved on the replacement property early is important. Investment loans, including ones based on the property's rent (DSCR), are common, and the loan size matters for avoiding mortgage boot.$t$,
$t$David and Stephanie have done 1031 exchanges themselves, so they know how tight those deadlines feel, and they can help guide you.$t$,
$t$A qualified intermediary (1031 exchange company) and a CPA, alongside the real estate agent, escrow or title officer, the lender (if financing) and a real estate attorney, who handle the transaction, timing and legal details.$t$),

('inherit', 'Inheriting a home', 30,
$t$- A mortgage doesn't go away when the owner passes. It stays with the house.
- Federal law (the Garn-St Germain Act) generally lets a spouse or relative who inherits the home keep the existing loan and move in without the lender calling the loan due. The servicer has to work with them as a "successor in interest."
- Heirs can keep the loan, refinance it, or sell the house.
- If several heirs inherit and one wants to keep the house, a refinance can be used to buy out the others. Some loan programs allow this sooner after inheriting than a normal cash-out refinance would.
- Inherited homes often get a "stepped-up" tax basis, which can lower the tax if the home is sold. A CPA should confirm this.
- If the estate is still in probate, the home usually can't be refinanced or sold until the court or the trust gives the heir authority.$t$,
$t$David and Stephanie have helped many families through this and have been through it personally, so they know it comes at a hard time, and they're here to help.$t$,
$t$Estate or probate attorney, CPA.$t$),

('trust', 'Buying or refinancing in a trust', 40,
$t$- Many people hold their home in a revocable living trust. Mainstream loan programs generally allow a loan on a home held in a revocable living trust, as long as the trust meets certain rules.
- The person who created the trust usually signs as both the borrower and the trustee, and the title company reviews the trust paperwork.
- Sometimes the title company asks to move the home out of the trust for closing and back into it right after. That is normal and doesn't break the trust.
- Irrevocable trusts are much harder to lend on. Fewer options exist, and the details depend on the trust.
- Heirs who inherit through a trust can often refinance or sell faster than through probate, once the successor trustee has authority.$t$,
$t$David and Stephanie's own home is in a trust, so they've been through the paperwork, and they've helped clients buy and refinance in their trusts.$t$,
$t$Estate planning attorney.$t$),

('family-buy', 'Buying with a family member', 50,
$t$- Family members can buy together, with both on the loan. Each person's income, debts and credit are looked at, and the lender usually goes by the lower middle credit score.
- A parent or relative who won't live in the home can sometimes co-sign as a non-occupant co-borrower to help the buyer qualify. Rules for this vary by loan type.
- Everyone on the loan is fully responsible for the whole payment, and it shows on each person's credit.
- How the title is held (who owns what share, and what happens if one person passes or wants out) is worth setting up with an attorney, ideally with a written agreement between the owners.$t$,
'', $t$Real estate attorney (title and co-ownership agreement), CPA.$t$),

('gift', 'Gift money from family', 60,
$t$- Most home loans allow a gift from a family member for the down payment and closing costs. Some also allow gifts from others, like a fiance or domestic partner.
- The giver signs a short gift letter saying it's a true gift, not a loan that has to be paid back.
- The lender needs to see the money move: a copy of the check or transfer, and the deposit into the buyer's account. It's easiest when the money is deposited well before applying, or sent straight to the title company at closing.
- Gifts usually can't be used for an investment property, and some loans require the buyer to put in some of their own money too.
- Gift tax questions (the yearly gift limit and filing) go to a CPA; most family gifts for a home never actually owe gift tax, but a filing may be needed.$t$,
'', $t$CPA (gift tax filing).$t$),

('downsize', 'Retirement and downsizing', 70,
$t$- Retirement income counts to qualify: Social Security, pensions, annuities and regular retirement account withdrawals, as long as they're expected to continue.
- Some programs can also count savings and investments as income (asset-based qualifying), which helps retirees with lots of savings but little monthly income.
- Common ways to handle buy-before-you-sell: buy with cash and then take out a loan afterward, use a short-term bridge loan, or tap the current home's equity first.
- Selling a long-time home can come with a big tax exclusion on the gain for a primary residence (up to $250,000 single or $500,000 married filing jointly, if the ownership and use rules are met). A CPA should confirm.
- Age is never a reason a loan can be turned down, and a 30-year loan is available at any age.
- For buyers 62 and older, a reverse mortgage for purchase is another option, only if they bring it up.$t$,
'', $t$CPA or financial advisor (taxes and retirement withdrawals), estate planning attorney.$t$),

('spouse-passed', 'After a spouse passes away', 80,
$t$- A surviving spouse can keep the existing loan; federal law (the Garn-St Germain Act) stops the lender from calling it due just because ownership passed to them. The servicer must treat them as a "successor in interest" and share loan information.
- Nothing has to be refinanced right away. Keeping the payments current is the main thing while other matters are sorted out.
- If a refinance or new purchase comes later, survivor income like Social Security survivor benefits, pension survivor benefits and annuity income can count to qualify.
- Life insurance money can be used for a down payment or to pay down the loan.
- The home may get a "stepped-up" tax basis on the late spouse's share, which can lower taxes on a later sale. A CPA should confirm.
- Title may need to be updated (a death certificate recorded, or a trust or probate step) before a sale or refinance.$t$,
'', $t$Estate or probate attorney, CPA, financial advisor.$t$),

('relocate-rental', 'Moving and keeping the old home as a rental', 90,
$t$- Many people keep their current home as a rental when they move. The new home has to be one they'll really live in to get primary home terms.
- Lenders can count expected rent from the old home to help qualify, usually with a signed lease and the first rent or deposit received. Usually most of the rent counts, not all of it, to allow for vacancies and upkeep.
- The old home's full payment (mortgage, taxes, insurance, HOA) still counts as a debt, offset by the rent that counts.
- Some loans want extra savings set aside (reserves) when someone will own more than one home.
- Selling the old home later: the tax-free exclusion for a primary home generally needs 2 of the last 5 years lived in, so the timing of a sale matters. A 1031 exchange only works once it's truly an investment property. A CPA should run this.$t$,
'', $t$CPA, property manager, real estate agent.$t$)
on conflict (slug) do nothing;

notify pgrst, 'reload schema';
-- Check: select slug, title, active, length(facts) from public.life_events order by sort_order;
