# Loan comparison tool – That Mortgage Couple

Side-by-side mortgage comparisons for That Mortgage Couple, powered by Xpert Home Lending, Inc. (Company NMLS #2179191).

| File | What it is |
| --- | --- |
| `index.html` | Public calculator. Nothing is saved. Can also be pasted into a LenderHomePage custom-code page. |
| `workspace.html` | Loan officer workspace: sign in, save a client with several calculator tabs, turn on a private read-only client link (`workspace.html?c=<token>`, or `&t=<tab id>` to open one tab). |
| `calcs.js` | The hub's calculators beyond the loan comparison: cost of waiting (purchase and refinance), rent vs buy, affordability, debt consolidation (with blended rate), extra payments, ARM vs fixed, equity & appreciation (with bid over asking), investment property. Also the FHFA state home price figures. |
| `ask.html` | Staff-only preview of the borrower-facing website assistant ("Ask That Mortgage Couple"). Uses the draft-reader function's customer mode. Nothing is saved; phone numbers and emails stay in the browser. Test conversations: `tests/customer-round2.js`. |
| `workspace.html?tool=all&embed=1` | Public calculators for the website (no sign-in, nothing saved). `tool=` one of `all`, `compare`, `cow`, `rvb`, `aff`, `debt`, `amort`, `arm`, `equity`, `invest`, `cash`. `embed=1` hides the logo bar and reports the page height to the website frame. |
| `calcs-site.js` + `embed.js` | New-website calculators, **previews until Xpert compliance signs off**: `workspace.html?tool=keep` (keep and rent, or sell), `tool=dscr` (will the rent cover the payment), `tool=heloc` (HELOC or cash-out refinance), `tool=buydown` (temporary buydown), and `tool=aff&site=new` (affordability, new-site version). Built-in advertising rules: "Example only" box with the assumptions, an APR beside every new-loan rate, the person types their own rate. "Talk this through with us" opens the website's `/ask/?q=...&send=1` (or our chat outside the website). Not in `tool=all` or the staff workspace until approved. `embed.js` resizes the website's iframes (for sites that block inline scripts). |
| `chat.html` | Public website assistant ("Ask That Mortgage Couple") with the "Have Stephanie reach out" form (consent box, unticked). Stays closed until the function secret `PUBLIC_CHAT_ON` is `true`. Limits are function secrets (see the top of `publicTurn` in `draft-reader`). Turnstile site key goes in `TURNSTILE_SITE_KEY` in the page. |
| `leads.html` | Staff only: website leads from the chat form, with the consent wording and time on record. |
| `supabase/008_lead_conversation.sql` | Adds a copy of the chat to each website lead. |
| `supabase/007_public_chat.sql` | Tables for the public chat's limits and website leads. Run once in the SQL editor. |
| `preapproval.html` | Pre-approval letter desk (staff sign-in): approved borrowers with their limits, fills `preapproval-template.pdf` (the Xpert4 letter), blocks letters over the approved price, loan or LTV, logs every letter. Property address stays TBD on purpose. The logo in the letter's top left is a copy of `logo-color.png` from the hosted logo pack (updated 2026-12-05); when the logo changes, swap that image in the template. |
| `supabase/001_schema.sql` | Database tables and row-level security rules (already applied to the Supabase project). |
| `supabase/002_fee_templates.sql` | Shared closing-cost (fee) templates, with the starting templates copied from the team's existing ones. |
| `supabase/005_preapproval.sql` | Tables for the pre-approval letter desk (staff only). Run once in the SQL editor. |
| `supabase/006_preapproval_surefire.sql` + `supabase/functions/surefire-preapproval` | Surefire's outbound webhook sends pre-approved borrowers to the letter desk. They arrive as "Confirm limits" and can't get a letter until staff confirm. Deploy with `--no-verify-jwt` and set the `SUREFIRE_WEBHOOK_TOKEN` secret. |
| `view-tracker.js` + `supabase/011_view_alerts.sql` | View alerts: while a client has their private link on screen, the page counts time per section and tab and notes printing, copying and phone taps (draft-reader `view` mode). A database timer calls `view_flush` every 5 minutes, which emails Stephanie one summary per visit after the client leaves (max one per client per hour; staff browsers and Present live don't count). Staff see "Viewed …" in Saved clients and a Client views list in Client file. Secrets: `VIEW_EMAIL_TO` (optional), `VIEW_ALERTS_ON=false` to stop the emails. Add `&notrack=1` to a client link to look without sending an alert. |
| `supabase/012_arive_sync.sql` + `supabase/functions/arive-calculators` | Arive to Saved clients. The Arive status Zap posts one loan per Loan Status change (header `x-webhook-token` = secret `ARIVE_WEBHOOK_TOKEN`; deploy with Verify JWT off). Matches on the Arive loan GUID (`arive_guid`); the first time, links a hand-made client with the same name or TMC code instead of duplicating. Clients Arive made are refreshed only until staff save a change; after that only the "From Arive" box updates. Funded, Adverse, withdrawn, denied or cancelled archives the client (kept, hidden, client link off); Saved clients has Show archived, Restore, Archive, last-name sort and a "Possible duplicate" chip. No borrower email, phone, address or birthday is stored. Optional secret `ARIVE_DEFAULT_OWNER_EMAIL`; otherwise new clients belong to the loan officer whose email matches, else Stephanie. Tests: `ARIVE_TEST=1 deno test --allow-env tests/arive-calculators.test.ts`. |
| `birthdays.html` + `birthdays.js` + `supabase/functions/surefire-birthdays` | Staff page: upload an Arive report CSV (Primary Borrower Birthday / Co-Borrower Birthday hold the full date of birth; Arive's Zapier app sends only month and day) and put the real birthdays into Surefire. The CSV is read in the browser and nothing is stored. The function (Verify JWT off, staff check inside) passes each ticked person to a Zapier catch hook (secret `ZAPIER_BIRTHDAY_HOOK`) whose Zap runs Surefire Create Contact with email, name and Birthday only (no product, so no deal). Tests: `node tests/birthdays.test.js`. |
| `supabase/003_hub_tabs.sql` | Client link returns only the tabs marked "Borrower sees this tab". Run once in the SQL editor. |

## How it works

- Hosted free on GitHub Pages from the `main` branch.
- Saved comparisons live in Supabase (project `tmc-loan-compare`). The key in `workspace.html` is the **publishable** key, which is designed to be public; row-level security decides what each person can see.
- Only invited staff can sign in (open sign-ups are off). A new loan officer needs an invite in Supabase → Authentication → Users, then a row in the `staff` table.
- Clients never sign in. They only see a comparison while its sharing switch is on, and never see the client email or private notes.

## Branding

Colors are the CSS variables at the top of each page's `:root`. Company name, NMLS numbers, phone and address are in the `BRAND` object in the script.
