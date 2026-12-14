# PROGRESS-HANDOFF: DYE CUT LAB (read this first, then AGENTS.md)

Written Wed Dec 2, 2026, in week 10 of 12. **This file replaces `HANDOFF.md`**, which stopped at mid week 8.
Everything below was true on that day. Before trusting any line, check `git log`, `git status` and the live
site (section 12). It contains **no keys, tokens or passwords**: settings are listed by NAME only.

`AGENTS.md` still applies: this is NOT the Next.js you know (Next 16.3). Read the relevant guide in
`node_modules/next/dist/docs/` before writing Next code.

---

## 0a. Update Mon Dec 14, 2026 (start of week 12, the final week): newest, read first

- **Live (merged, deployed):** PRs #1 to #6. Beyond section 0 below: a one-line WeChat message is emailed to the
  team with each factory alert (`sendStaffFactoryForwardEmail`, `buildWechatLine`), and DICI never guesses a price
  (`lib/priceRule.ts`, used by both prompts). 549 tests at that point.
- **Done Dec 14:** week 11 task log (Days 54 to 58) and invoice INV-2026-011 (dated Dec 14, 25 h). The factory
  portal now opens in **English** (`DEFAULT_PORTAL_LANG = "en"` in `lib/factoryI18n.ts`; the 中文 switch still works;
  uncommitted until the user says commit). Frank asked for English and for WeChat alerts; the week 10 invoice was paid.
- **Findings to fix or note:** (1) the admin Estimate panel matches the product type to a pricing product by exact
  name, so a combined type such as "POUCH + BOX" shows "no price list" (workaround: change the product type to a
  single product or add a price list row with that exact name). (2) The factory message thread still translates
  for the factory in Chinese regardless of the portal language (`lib/factoryThread.ts`, `app/factory/ThreadList.tsx`);
  Frank reads English, so this needs to follow the portal language. (3) Known edge: a 1-cent quote leaves a 0-cent
  balance.
- **The plan for the week:** Tue full test order, the AI clicking through each role with a test factory (NOT Frank's
  real account: his email is not ours), the user signing in and typing the $2.00 card, refund in Square; Wed fixes,
  one-page step-by-step guides for Gilbert and Frank, database review by the user, delete test projects DCL-00113 and
  DCL-00116 and their Storage folders; Thu Gilbert and Frank try their parts, beta report with the blueprint KPIs;
  Fri final handoff, post-beta plan (immediate estimate, combined products, language per factory, automatic WeChat,
  missing KPIs, reorder), task log Days 59 to 63, invoice INV-2026-012 (needs Gilbert's payment).
- **Client timing:** Gilbert told Frank he starts with his own clients in January 2027, so real customers are not
  expected before then; the beta opens to anyone only after the final test passes.
- **Confusing screens list:** `F:\DYECUTLAB-Work\Confusing-Screens-Week12.md` (the user fixes the bigger items).

---

## 0. Update Wed Dec 9, 2026 (week 11): read this before sections 9 to 11, which describe Dec 2

- **Live:** pull requests #1, #2 (Gilbert's Dec 4 answers: Accept quote, QC photo gate, estimated delivery date,
  estimates on) and #3 (designs capped at 3) are merged. Vercel deployed `b25fa34` to production. The 50 MB bucket
  cap, the accept-quote migration and the 35% margin data (four rows, 0.3500) are applied on the live database.
- **Gilbert's rules:** margin 35% per product (a share of the selling price); Accept quote before the deposit;
  QC photo before shipping; DYE CUT LAB marks orders delivered; reorder after the beta; **at most 3 designs**
  (`MAX_FLAVORS = 3` in `lib/chatUpdates.ts`, chat buttons 1 to 3, both DICI prompts say so).
- **Accounts:** Gilbert's email is an admin (he reviews orders at `/admin`). **Frank (TOP PACKING LTD)** is the
  partner factory: invited as a Factory account (his email is on his quote template; not repeated here) and he
  has signed in. He prefers WeChat; WeChat alerts are NOT built. Ask him his language and alert preference.
  The invite email is English; the factory portal has an English/Chinese switch.
- **Built Dec 9 (uncommitted until the user says commit):** factory email alerts (`lib/factoryAlert.ts`,
  `lib/factoryAlerts.ts`, `sendFactoryWorkEmail` in `lib/brevo.ts`): quote needed when the team moves a project to
  factory review, proof needed when the deposit is paid, ship allowed when the balance is paid; sent only to the
  assigned active factory's contact email; never from the factory's own moves; never blocks the change.
  Beta numbers page `/admin/beta` (`lib/betaStats.ts`: median hours to estimate, quote turnaround, quote to
  payment, team actions per order, from `project_activity`). 546 tests pass, tsc clean, 5 old lint warnings.
- **Still open:** full test order on live (checklist section E, user signs in and types the card), delete test
  projects DCL-00113 and DCL-00116 and their Storage folders, week 10 invoice payment (INV-2026-010) to confirm,
  Frank's language and alert preference, the factory contact email must be saved on his `factories` row for
  alerts to reach him, week 11 paperwork on Fri Dec 11 (task log Days 54 to 58, invoice INV-2026-011 dated Dec 14,
  week 12 outline), test database second Supabase project (postponed).

---

## 1. First message to paste into a new Claude

> You are continuing work on the DYE CUT LAB website in `G:\DYECUTLAB` (Next.js 16, Supabase, Tailwind v4).
> Read `PROGRESS-HANDOFF.md` first and follow it exactly: it holds the standing rules (never ask for or print
> secrets, never run SQL against the live database, commit only when I ask, I run git push, never sign in for
> me), what is built, what is proven, what is live, and what is left. Also read `AGENTS.md` (this Next.js has
> breaking changes; read `node_modules/next/dist/docs/` before writing Next code). Start by running the checks
> in section 12 and tell me in a few lines what state things are in and what you will do first. Keep replies
> short and ask only when my decision is truly needed.

If the new account has no memory of the old one, ask it to save section 4 as memory notes. A new account does
not inherit the old memory folder (`C:\Users\Administrator\.claude\projects\G--DYECUTLAB\memory\`).

---

## 2. Who and what

- **The user** is the solo developer. **The client is Gilbert** (Dye Cut Lab LLC). **The product is DYE CUT LAB with
  DICI**: custom packaging with a customer chat, quotes, a bilingual factory portal, and payments.
- **Repo:** `G:\DYECUTLAB`, GitHub `thermalwsc/dyecutlab-v2` (private). Next.js 16 (App Router, server actions,
  route handlers, `proxy.ts`), Supabase (Auth, Postgres, RLS, Storage), Tailwind v4, Node's built-in test runner.
- **Live:** https://www.dyecutlab.com (Vercel, deploys `main`).
- **12-week plan ends Fri Dec 18, 2026.** Source blueprint: `F:\DYECUTLAB-Work\DYE_CUT_LAB_DICI_Pitch_Blueprint.pdf`
  (22 pages; read it with PyMuPDF, see section 13).
- **Roles:** `customer`, `dcl_staff`, `dcl_admin`, `factory`. Test accounts: a customer (`ghianladislao1@gmail.com`,
  Google sign-in), an admin, and the "Test Factory" factory user.
- **Stages (11):** lead, development, quote_ready, factory_review, approved, payment, proof, production, qc,
  shipping, delivered (`app/admin/statuses.ts`). Customers see five steps: Brief, Quote, Proof, Production,
  Delivery (`lib/projectJourney.ts`).

### Week-by-week status

| Week | Dates | Focus | Status |
|---|---|---|---|
| 1 to 2 | Sep 25 to Oct 9 | Accounts, roles, RLS, Google sign-in, landing page, dashboard, factory portal | Done |
| 3 | Oct 12 to 16 | Project lifecycle, DICI chat fixes, activity history | Done |
| 4 | Oct 19 to 25 | Project page tracker, files, stage emails, migrations with checks | Done |
| 5 | Oct 26 to Nov 1 | Pricing tables, estimates, quote versions, PDF | Done |
| 6 | Nov 2 to 6 | Factory quoting, team approval, change notes, alerts | Done |
| 7 | Nov 9 to 13 | Bilingual layer (English and Chinese), translation guard, corrections | Done |
| 8 | Nov 16 to 20 | Payments with Square (sandbox, then a real $1.00 on the client's account) | Done |
| 9 | Nov 23 to 27 | Proofs, production updates, shipping and tracking, progress emails | Done, live |
| **10** | **Nov 30 to Dec 4** | **Testing and launch readiness** | **In progress: Mon to Thu done** |
| 11 | Dec 7 to 11 | Private beta: first real customers and the partner factory, beta dashboard | Not started |
| 12 | Dec 14 to 18 | Observe, fix, beta report, plan after beta | Not started |

`PLAN.md` was last updated Nov 13 (end of week 7). **It still needs weeks 8 to 10 written in.**

---

## 3. Standing rules (from the user: follow them exactly)

- **Secrets.** Keep the Supabase service role key server-only: never `NEXT_PUBLIC_`, never committed, never pasted
  in chat. Never ask for or print API keys, tokens or passwords. The user puts them only in `.env.local` and Vercel.
  To check a setting, print its NAME and LENGTH only (an `awk` over `.env.local`), never the value.
- **Database.** Do NOT run SQL against the live database. Give a migration file plus a rolled-back check file; the
  user pastes both into the Supabase SQL editor. Every new table follows the pattern in section 7.
- **Ask first** before deleting files, changing existing RLS policies, or anything irreversible.
- **Git.** Commit ONLY when the user asks. The user runs `git push` themselves. Never `git stash`. Never commit
  `supabase/maintenance/`. Commit messages avoid apostrophes and end with the attribution line the session gives.
  Write the message to a file and use `git commit -F file`.
- **Sign-ins.** Never sign in or enter credentials for the user. Say which role to sign in as (customer, factory,
  admin) and wait. Card details on Square's checkout are typed by the user; never enter card numbers.
- **Brevo:** do not click "Activate for SMTP keys" (IP blocking would break Supabase sending).
- **Client messages** (to Gilbert): short, plain, polite. The user sends them on WhatsApp themselves.
- **Invoices and task log:** one invoice per week, never rolled together. Task log entries are technical only
  (code, database, debugging), 5 h per working day.
- **Do not read or print** `F:\DYECUTLAB-Work\Demo\smtpkey.txt`. It holds a key in the shared work folder. Suggest the
  user move it out of that folder (or delete it once the key lives only in Brevo and `.env.local`).
- **Real money warning:** the main `.env.local` now points at Gilbert's PRODUCTION Square account and has
  `PAYMENTS_ENABLED=true`. A payment started from the LOCAL site is a REAL charge. Never press a pay button
  to test unless the user asks and a tiny test project is set up.

---

## 4. Memory notes, word for word

These were the notes in the old memory folder. Save them again in a new account.

### invoices-per-week
The developer invoices the client weekly, one separate invoice per week (agreed weekly payments).

- INV-2026-001 = week 1, Sept 25 – Oct 4, 2026, 30 h 35 min (PDF in F:\DYECUTLAB-Work\Invoice\).
- INV-2026-002 = week 2, Mon Oct 5 – Fri Oct 9, 2026, 25 h (5 days x 5 h), issued Oct 10.
- INV-2026-003 = week 3, Mon Oct 12 – Fri Oct 16, 2026, 25 h (5 days x 5 h), dated Oct 16.
- INV-2026-004 = week 4, Mon Oct 19 – Sun Oct 25, 2026, 25 h (Mon 5, Tue 5, Wed 5, Thu 5, Fri 3, Sun 2), dated Oct 26.
- INV-2026-005 = week 5, Mon Oct 26 – Sun Nov 1, 2026, 25 h (Mon 5, Tue 5, Wed 5, Thu 5, Fri 3, Sun 2), dated Nov 1.
- INV-2026-006 = week 6, Mon Nov 2 – Fri Nov 6, 2026, 25 h (5 days x 5 h), dated Nov 9.
- INV-2026-007 = week 7, Mon Nov 9 – Fri Nov 13, 2026, 25 h (5 days x 5 h), dated Nov 16.
- INV-2026-008 = week 8, Mon Nov 16 – Fri Nov 20, 2026, 25 h (5 days x 5 h), dated Nov 23 (HTML and PDF made Nov 20).
- INV-2026-009 = week 9, Mon Nov 23 – Fri Nov 27, 2026, 25 h (5 days x 5 h), dated Nov 30 (HTML and PDF made Nov 28).
- Week 10 starts Mon Nov 30 and gets INV-2026-010.

**Why:** the user corrected me when I offered to fold the new days into the existing invoice.

**How to apply:** when asked for an invoice, include only that week's days with its own number and total. Do not roll hours into an earlier invoice. Copy the latest invoice-00N.html (hours only, no rate) and print to PDF with headless Edge (`msedge --headless=new --no-pdf-header-footer --user-data-dir=<temp> --print-to-pdf=...`; do not taskkill Edge). Add the same days to the task log (technical entries only) so the two match. Related: task-log-technical-only.

### task-log-technical-only
The task log (F:\DYECUTLAB-Work\TaskLogHTML\index.html) lists only database configuration, database schema and workflow debugging, and code changes.

**Why:** the user rejected entries about 12-week plan updates, design proposals, task-log tweaks and feedback rows.

**How to apply:** one section per work day, newest first, each day's task times summing exactly to the day's hours. The 12-week plan (F:\DYECUTLAB-Work\12-Week-Plan\index.html) keeps its own hours table, which excludes Fri Sept 25 (the invoice includes it). Both are published on Netlify and must be redeployed after edits. Related: invoices-per-week.

### payments-square-terms
Gilbert (the client) chose **Square**, not Stripe, for customer payments (week 8, started Nov 16, 2026). Terms: **50% deposit** when the quote is approved (project moves to Proof once it clears), the other **50% before shipping**. Amounts come from the verified quote total, shipping excluded; deposit = half rounded up, balance = the rest.

**Why:** the client set up square.com himself and answered "50% deposit" in chat. The plan, PLAN.md and the plan page were changed from Stripe to Square.

**How to apply:**
- Build and test in the Square **sandbox of the developer's own account**; the developer never asks the client for his login. Live needs the client's verified Square account and his live credentials (application id, access token, location id), which go only into `.env.local` and Vercel, never into chat or the repo.
- Customers see no Pay button until `PAYMENTS_ENABLED=true` and Square is configured on that server.
- Open risk: payment providers can restrict cannabis-adjacent businesses; the client's Square account may need approval for online payments.
- Shipping gate is built (Nov 19): the factory cannot mark a project shipped until the balance is paid, only while PAYMENTS_ENABLED=true. The user has not objected.
- Sandbox finished Nov 20. Go-live checklist: F:\DYECUTLAB-Work\Go-Live-Checklist-Payments.md. Gilbert said his account is verified (Nov 17); a form for his Square details was made (Square-Setup-Form-for-Gilbert.docx).

*Update since:* Gilbert's production Square details were set up, a real $1.00 deposit was paid on his account
(Nov 22) and everything worked. `PAYMENTS_ENABLED=true` is now set on Vercel, so payments are LIVE for customers.

### phase2-spec-pack-answers
Gilbert answered the four phase 2 (MRCH-style visual spec pack) questions on Thu Nov 19, 2026:
1. Products: all (boxes, pouches, bags, labels).
2. Dielines: he can provide them from Pacdora.com (format not stated yet).
3. The customer fills in the spec.
4. The factory confirms each point (not only a final sign-off).

**Why:** needed to scope and estimate phase 2, which the user sends after Dec 18. Phase 2 is NEW scope, not in the blueprint.
**How to apply:** do not build phase 2 during the 12-week plan; use these answers when sizing it. Still open: dieline file format.

---

## 5. What is built (do not rebuild)

All of this is live on https://www.dyecutlab.com except the one commit noted in section 9.

| Area | What it does | Key files |
|---|---|---|
| Accounts and roles | Sign-in (email and Google, account picker always shown), four roles, role guards, disabled accounts | `lib/auth/roles.ts`, `lib/auth/guard.ts`, `lib/auth/viewer.ts`, `proxy.ts`, `app/signin`, `lib/supabase/*` |
| DICI chat and intake | AI chat that remembers the conversation, project summary, intake questions | `app/app/page.tsx`, `app/api/baba`, `app/api/projects/[projectId]/baba`, `lib/intake*.ts`, `lib/chat*.ts` |
| Customer project page | Tracker (icons per step), files, messages, activity, quote and estimate (hidden, see section 11), cards for Payment, Proof, Production, Shipping | `app/project/[projectId]/page.tsx` (large client page), `PaymentCard.tsx`, `ProofCard.tsx`, `ProductionCard.tsx`, `ShippingCard.tsx` |
| Customer dashboard | Project cards and progress bar | `app/account/` |
| Team workspace | Requests, projects, factories, pricing, accounts (admin only), per-project panels for payments, proofs, production, shipping | `app/admin/**` (`PaymentsPanel.tsx`, `ProductionPanel.tsx`) |
| Quoting | Pricing tables (team only), estimate engine, quote versions (`kind` estimate or verified), factory quotes, team approval, PDF | `lib/estimate*.ts`, `lib/quoteVersions.ts`, `lib/factoryQuote.ts`, `lib/verifiedQuote.ts`, `lib/quotePdf.ts`, `app/admin/pricing` |
| Factory portal | Projects needing action, brief, files, quote form, change notes, messages, proofs, production updates, shipping; English and Chinese (Chinese default, switch via cookie) | `app/factory/**`, `lib/factoryWork.ts`, `lib/factoryI18n.ts`, `lib/portalLang.ts` |
| Bilingual layer | Messages translated both ways with a number guard, original always viewable, corrections log | `lib/translationGuard.ts`, `translationPrompt.ts`, `factoryThread*.ts`, `translationCorrection*.ts` |
| Payments (Square) | 50% deposit then 50% balance, checkout link, signed notification, receipts, shipping gate | `lib/payments.ts`, `squareClient.ts`, `squarePayments.ts`, `squareWebhook.ts`, `squareNotify.ts`, `paymentContext.ts`, `paymentStartServer.ts`, `app/api/square/webhook`, `app/api/projects/[projectId]/payments` |
| Proofs | Factory uploads, a new proof replaces the waiting one, customer approves or asks for changes, approval moves the order to production | `lib/proofs.ts`, `app/factory/proofActions.ts`, `app/api/projects/[projectId]/proofs`, DB function `decide_proof` |
| Production updates | Steps (materials, printing, finishing, assembly, packing, qc) with photos; qc needs a photo | `lib/productionUpdates.ts`, `app/factory/productionActions.ts`, `app/api/projects/[projectId]/production` |
| Shipping | Carrier and tracking number with a safe https link, only once shipped | `lib/shipping.ts`, `app/factory/shippingActions.ts`, `app/api/projects/[projectId]/shipping` |
| Emails | Stage change, payment receipt and team alert, proof ready, production step, shipped with tracking, proof answered (team) | `lib/brevo.ts`, `lib/*Email.ts`, `lib/progressAlerts.ts`, `lib/paymentAlerts.ts`, `lib/customerAlerts.ts` |
| Safety nets | Role and route scans, money scans, exhaustive payment rules, lifecycle tests | `tests/securityScan.test.ts`, `authRoles.test.ts`, `paymentScan.test.ts`, `paymentRules.test.ts`, `lifecycle.test.ts` |

Site switches in `lib/siteFlags.ts`: `ESTIMATES_IN_APP=false` (on purpose), `PROOFS_IN_APP=true` (fixed in commit `29c4402`).

---

## 6. Environment and accounts (names only)

Settings live in **`G:\DYECUTLAB\.env.local`** (gitignored; a copy sits in the worktree) and in **Vercel, Production
only**. Nothing in a Claude account holds them, so changing Claude account changes none of this. Template: `.env.example`.

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`OPENAI_API_KEY`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `BREVO_LIST_ID`, `SENDBLUE_API_KEY_ID`,
`SENDBLUE_API_KEY_SECRET`, `SENDBLUE_FROM_NUMBER`, `STAFF_NOTIFY_PHONE`, `STAFF_NOTIFY_EMAIL`, `SQUARE_ENVIRONMENT`
(`production` now), `SQUARE_ACCESS_TOKEN`, `SQUARE_LOCATION_ID`, `SQUARE_WEBHOOK_SIGNATURE_KEY`,
`SQUARE_WEBHOOK_URL` (`https://www.dyecutlab.com/api/square/webhook`), `PAYMENTS_ENABLED` (`true` locally and on Vercel).

| Service | Notes |
|---|---|
| Supabase | One project holds everything (all data is still test data). Apply migrations by pasting in the SQL editor. A second project for tests is prepared in code (week 10 Wed) but the user has not created it yet: see `supabase/test-database/README.md`. |
| Vercel | Deploys `main`. Env changes need a **redeploy** to take effect. |
| Square | Gilbert's live account (production). Webhook subscription points at the live URL with `payment.created` and `payment.updated`. Never ask Gilbert for a login. |
| Brevo | Sends all emails. Works on the live site (confirmed Nov 28). |
| Sendblue | Text messages are declined (`INBOUND_ONLY_PLAN`), so team alerts arrive by email only until the plan changes. Harmless, never blocks a step. |
| OpenAI | DICI chat and translation. Monthly spending cap is set. |
| Netlify | Hosts the plan page and the task log. The user deploys them by hand (drag and drop). |
| GitHub | `thermalwsc/dyecutlab-v2`. The `gh` command is NOT installed; pull requests are opened in the browser. |

### To move to a new Claude account
1. Clone nothing new: the code is in the repo; settings stay in `.env.local` and the vendors above.
2. In the new account, open `G:\DYECUTLAB`, paste the message from section 1.
3. Ask it to save section 4 as memory notes.
4. Sign in to Claude's browser tools again as needed (sessions are per browser).
5. Nothing needs re-creating in Supabase, Vercel, Square or Brevo.

---

## 7. Database

Migrations are in `supabase/migrations/` (23 files). All are **applied to the live database**. Each table-creating
migration from week 5 on has a matching rolled-back check in `supabase/tests/` (17 checks). A check ends in a
deliberate error whose message is the report, so a red "... REPORT (nothing was saved)" box with all PASS lines is
the expected result.

| Migration | Adds |
|---|---|
| 20260925000000, 20260925010000 | subscribers, quote requests (public forms) |
| 20260928120000 | accounts and roles (`is_dcl_team()`, `my_factory_id()`) |
| 20260929000000 | locks the project tables with RLS and the private `project-files` bucket |
| 20261001000000, 20261001010000 | team workspace reads and CRUD |
| 20261006000000, 20261008000000, 20261012000000 | request ownership, usage limits, file rules |
| 20261015000000, 20261015010000, 20261015020000 | activity history, stage guard (only team or server moves a stage), team alert |
| 20261026000000 | pricing tables (7, team only) |
| 20261028000000, 20261104000000 | quote versions and kinds |
| 20261102000000 | factory quotes |
| 20261105000000 | factory change notes |
| 20261109000000, 20261113000000 | factory messages, translation corrections |
| 20261116000000 | payments, payment events, `record_payment_event()` |
| 20261123000000 | proofs, `decide_proof()` |
| 20261125000000 | production updates |
| 20261126000000 | shipments |

**Pattern for every new table:** RLS on; "team only" through `is_dcl_team()`; factory through `my_factory_id()`;
owner policies; column-level grants so a poster cannot choose the factory, author or time; rows never edited
(trigger) and deleted only by cascade; functions only the server may call are `revoke`d from public and granted to
`service_role`; a rolled-back SQL check in `supabase/tests/`.

Storage: private bucket `project-files`, paths start with the project number (`DCL-00116/proofs/...`,
`DCL-00116/production/...`). Deleting a project removes its rows but NOT its files; remove the folders in
Supabase Storage by hand.

Margin rules table is **EMPTY on purpose**: until Gilbert gives real margins the team cannot approve a factory
quote ("No margin rule covers this product and quantity"). For tests a temporary rule was added and deleted
again. Never leave one in the live database.

---

## 8. Payments, in one place

- Terms: 50% deposit when the quote is approved (project moves to Proof when it clears), the other 50% before
  shipping. Deposit is half rounded up, balance the rest, in whole US cents, from the verified quote total.
- The browser sends only "deposit" or "balance". The server works out the amount; the database re-checks it.
- The customer sees the Payment card only when `PAYMENTS_ENABLED=true` and Square is configured.
- The factory's "Mark as shipped" is refused until the balance is paid, and refused if the payments cannot be read.
- Square's notification address checks the signature first (`handleSquareNotification`).
- Proven live: a real $1.00 deposit, receipt and both emails, the failed-payment notice, pay-twice refused, the
  shipping refusal on the live site.
- **Pending:** Gilbert should refund the $1.00 test payment in his Square Dashboard.

---

## 9. Current state on Wed Dec 2, 2026

**Git**
- Worktree: `G:\DYECUTLAB\.claude\worktrees\strange-heyrovsky-f0ac9b`, branch `claude/strange-heyrovsky-f0ac9b`.
- `origin/main` = `32cade5` (merge of pull request #1: weeks 8 and 9 work, commit `fe6d199`, plus the user's
  `5e453e8` "added handoff md and supabase/maintenance"). **Live runs this.**
- **Not pushed:** commit `29c4402` (security tests, hardening of `safeInternalPath`, `PROOFS_IN_APP=true`).
- **Uncommitted:** the Wednesday work (error alerts and the test database tooling, listed in the Wed row of section 10).
- **Plan:** the user wants ONE push for all of it. When they say commit, commit the rest, then they run
  `git push -u origin claude/strange-heyrovsky-f0ac9b`, then open a pull request in the browser:
  `https://github.com/thermalwsc/dyecutlab-v2/compare/main...claude/strange-heyrovsky-f0ac9b?expand=1`
  (click "Create pull request" twice: first opens the form, second submits). Merging deploys to the live site.
- Until that merge, customers at the Proof stage still read the old "we sent it by text" wording.

**Checks:** `npm test` 536 passing, `npx tsc --noEmit` clean, `npx eslint`
5 old warnings (`app/app/page.tsx`, `app/project/[projectId]/page.tsx`).

**Live test data to delete after week 10's full test order** (admin only: project page, Delete):
- **DCL-00113**: shipped, fully paid ($500 + $500), UPS then DHL tracking.
- **DCL-00116**: in QC, $1.00 balance due, three proofs, production updates including "Live site check".
- Then remove the Storage folders `DCL-00116/proofs` and `DCL-00116/production`.

**Local running:** `.claude/launch.json` has `next-dev` (port 3000). The first request after a restart can show a
500 until Next has compiled; reload. Local uses the production Square settings (section 3 warning).

---

## 10. Week 10, day by day

| Day | Task | Status |
|---|---|---|
| Mon Nov 30 | Automated tests for sign-in and data security | **Done.** `authRoles.test.ts` (10), `securityScan.test.ts` (16). Found and fixed a weakness: `safeInternalPath` accepted `/` + tab + `/evil.com`. |
| Tue Dec 1 | Automated tests for stages and payments | **Done.** `lifecycle.test.ts` (12), `paymentRules.test.ts` (10), `paymentScan.test.ts` (11); added `proofsOpen()`. Four deliberate breaks were all caught. Known edge: a 1-cent quote has a 0-cent balance. |
| Wed Dec 2 | A separate test database; error monitoring | **Done in code, two parts need the user.** *Error alerts (no new account):* an unexpected server error emails the team address through Brevo; the same error at most once an hour, at most 10 an hour, routine noise ignored (redirects, aborted requests, Sendblue refusals), no headers, cookies, bodies or customer details in the email. Files: `lib/errorAlert.ts` (pure, `tests/errorAlert.test.ts`, 12 tests), `lib/errorReport.ts`, `sendStaffErrorEmail` in `lib/brevo.ts`, root `instrumentation.ts` (`onRequestError`), plus explicit reports in the Square notification, start-payment and proof-answer routes. Only sends from a deployed site (`NODE_ENV=production`); off with `ERROR_ALERTS=false` or `APP_ENV=test`; `ERROR_ALERTS=true` forces it in local dev. Proven on a local server with a deliberately failing route and a fake Brevo key: the chain reached Brevo (rejected by the fake key, so nothing was sent). A real email has not been seen yet. *Test database:* `npm run dev:test` (port 3001) reads only `.env.test.local` and refuses to start if anything could reach the real database, Square, Brevo or Sendblue (`lib/testDatabase.ts`, `scripts/env-run.mjs`, `tests/testDatabase.test.ts`, 11 tests); settings only in `.env.local` are blanked; orange TEST SITE bar when `APP_ENV=test`. `npm run db:build` joins the baseline and all migrations into `supabase/test-database/all-in-one.generated.sql` (ignored by git); `npm run seed:test` makes four `@example.test` accounts, a test factory and a margin. **Six legacy tables are in no migration**, so the user must run the read-only `supabase/test-database/export-legacy-baseline.sql` on the live database and save the cell as `baseline.sql`. **The replay on a fresh database is NOT proven** (no Postgres here, live DB off limits); expect to add a missing column or two to `baseline.sql` on the first run. User steps are in `supabase/test-database/README.md`. |
| Thu Dec 3 | Security review | **Done in code; one migration for the user to paste.** Reviewed row security on all tables (all on, no open policies), every API route and server action, secrets, storage, headers. Findings fixed: (1) storage bucket had no file size cap, so an owner could upload past the route limits directly: migration `20261203000000_bucket_size_limit.sql` caps one file at 50 MB (**user must paste it; not live yet**); (2) PATCH `/api/projects/[projectId]` copied any value into the database and revealed database hints in an error: now `lib/projectFields.ts` accepts only short text, no hints (the route has no screen using it today); (3) no browser safety headers: added nosniff, frame deny, referrer policy, permissions policy in `next.config.ts` (verified on a local server); no CSP yet (needs a careful pass over Square checkout and Google sign-in). Four new scan tests in `securityScan.test.ts` plus `projectFields.test.ts`. Noted, not changed: customers can still edit spec fields after approval (a business rule for Gilbert); rate limiting is per server instance, not shared. |
| Fri Dec 4 | Full test order; release checklist; paperwork | **Paperwork done, test order and release still to do.** Done: task log Days 49 to 53 (255 h 35 min, 53 days, backup `index.2026-12-04.backup.html`), invoice INV-2026-010 (html and pdf, dated Mon Dec 7, to send), plan page week 10 at 60% (overall 80%), `PLAN.md` brought up to date, `F:\DYECUTLAB-Work\Release-Checklist-Beta.md` with the full test order steps and the week 11 outline. Still to do: push and merge, paste the bucket-limit migration and (after Gilbert's answer) the margin data, run the full test order with the user signing in, redeploy the plan page and task log to Netlify. Commits on the branch: 71494d9 is the latest code; the Friday paperwork changes to `PLAN.md` and this file may be uncommitted. |

**Friday paperwork recipe** (scripts were temporary, redo them):
- *Task log* `F:\DYECUTLAB-Work\TaskLogHTML\index.html`: insert new `<section aria-labelledby="dayNN-heading">` blocks
  above the newest day, newest first, task times summing to 5 h; update the header facts (date range, total hours,
  work days: currently Sept 25 to Nov 27, 230 h 35 min, 48 days). Make a `.backup.html` first.
- *Plan page* `F:\DYECUTLAB-Work\12-Week-Plan\index.html`: week rows use `mk-d` / `mk-p` / `mk-n` markers and a status
  cell; weeks 8 and 9 are Done. Backup first.
- *Invoice:* copy `invoice-009.html` to `invoice-010.html`, change number, date, period and the five rows (hours
  only), then print to PDF with headless Edge (`"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
  --headless=new --no-pdf-header-footer --user-data-dir=<temp> --print-to-pdf=<out.pdf> file:///...`).
- Both the plan page and the task log are deployed by the user to Netlify. Update `PLAN.md` too.

---

## 11. Open items and what other people owe us

**Postponed by the user (Dec 3): the separate test database.** Not needed for weeks 10 to 12; do it before risky
changes or before real beta customers if wanted. The code is ready; the setup is in `supabase/test-database/README.md`.
Order: create a second Supabase project; run the read-only `export-legacy-baseline.sql` on the live SQL Editor and save
the cell as `baseline.sql` (the user's rule is that Claude never runs SQL on live, so ask first or let the user do it);
`npm run db:build`; paste the generated SQL into the TEST project; fill `.env.test.local` (the user types keys and
`TEST_SEED_PASSWORD`); `npm run seed:test`; `npm run dev:test`. The replay is unproven, so expect to add a column or two to `baseline.sql`.

**Still to paste on live:** `supabase/migrations/20261203000000_bucket_size_limit.sql` (50 MB cap on the storage bucket).

**ANSWERED by Gilbert on Fri Dec 4, 2026** (Q1 to Q7; the numbered list below is the original question list, kept for reference). Invoice 009: he says he sent payment (confirm it arrived).
- Margin **35% per product**. Partner factory: **Frank, TOP PACKING LTD, WeChat** (no email given).
- Instant estimate: **yes, estimate only**, clearly marked (turn `ESTIMATES_IN_APP` on).
- Customer presses **Accept quote first, then pays the 50% deposit** (Accept button to build).
- QC photo **required** before the factory can mark shipped (make it a rule).
- **We mark delivered ourselves**; factory also gives an **estimated delivery date** (to build).
- Reorder: **after the beta**. Q8 ($1.00 refund) and any answers past Q7 were not seen: ask.
- **BUILT on Dec 4 (uncommitted at the time of writing; Gilbert confirmed the $1.00 refund was done):** QC photo gate (`qcPhotoMissing` in `lib/productionUpdates.ts`, enforced in `app/factory/actions.ts`); `ESTIMATES_IN_APP=true` (the team still chooses which version to show); Accept quote (`lib/quoteAcceptance.ts`, `app/api/projects/[projectId]/accept-quote/route.ts`, `nextPayment(...quoteAccepted)` hides the deposit until accepted, Accept button in `PaymentCard.tsx`); estimated delivery date (`lib/deliveryDate.ts`, `app/factory/deliveryActions.ts`, a form on the factory project page, shown on the customer's ShippingCard). Delivered is still marked by DCL by hand. Tests: `gilbertRules`, `quoteAcceptance`, `deliveryDate` (536 passing). **Two things the user must paste into the live SQL Editor:** `supabase/migrations/20261204000000_accept_quote_and_delivery_date.sql` (then run `supabase/tests/accept_quote_checks.sql`, expected red REPORT with all PASS; it was never run, no Postgres here) and `supabase/data/20261204_margin_35_per_product.sql` (35% margin rows per product). **Ask Gilbert:** is 35% a share of the selling price (engine: cost/(1-0.35), 1.00 sells for 1.54) or 35% added on top (1.35)? Until the migration is applied the Accept step is skipped and the delivery date is not saved. Not built: WeChat notifications for the factory, Frank's email.
- Old week 11 build list (now done except WeChat): per-product 35% margin rows, Accept quote step, QC photo gate, estimated delivery date, estimates on. Details in the memory note `gilbert-answers-dec4`.

**Original question list** (sent Mon Nov 30):
1. **Margin %** to add on top of factory prices (one number, or per product or quantity). **Blocks real quotes.**
2. **Partner factory:** name, contact person, email, and email or WeChat for notifications. **Blocks real orders.**
3. Show customers an instant estimate (clearly labelled) before the factory confirms? (`ESTIMATES_IN_APP`.)
4. An "Accept quote" button before paying, or is paying the deposit enough?
5. Must the factory upload a QC photo before it can mark an order shipped? (Today it is optional.)
6. Delivery: mark delivered ourselves or customer confirms? Factory estimated delivery date?
7. Reorder: one-tap reorder needed for the beta, or later?
8. Refund the $1.00 test payment.
- Also still open from before: a US cell number for `STAFF_NOTIFY_PHONE`; the dieline format for phase 2.

**Waiting on the user:** send invoice INV-2026-009 (dated Nov 30) if not yet sent; redeploy the plan page and
task log to Netlify; push and merge (section 9); delete test projects and Storage folders; create the test
Supabase project and follow `supabase/test-database/README.md` (Wed; no monitoring account is needed, alerts are email); move `smtpkey.txt` out of the shared folder.

**Blueprint match (checked Dec 1 against the 22-page blueprint).** The core loop and the beta scope on blueprint
page 13 are built. Gaps, most important first:
1. Margin rules empty (cannot approve real quotes).
2. Estimates and the visible official quote are hidden in the app; the customer can pay without seeing a quote
   page (`ESTIMATES_IN_APP=false`).
3. No explicit customer "Accept quote" step (paying acts as acceptance).
4. New notes skip translation: proof notes, customer comments, production and shipping notes, and the project
   brief's free text are shown untranslated to the other side.
5. Factories receive no notifications at all (new project, proof answered, balance paid).
6. No partner factory yet.
7. Reorder (journey step 14) is only a "start a similar project" link.
8. No estimated delivery date or shipment timeline; delivered is marked by hand.
9. Factory dashboard is simpler than the mockup (no counts, no Financials, no per-project history).
10. Beta KPIs: dashboard is week 11; "human minutes per order" is not captured.
- Intentionally not built (blueprint "do not build yet"): RFQs and bids, tenant layer, white label.
- **Phase 2** (MRCH-style visual spec pack with callouts, factory confirmation, sign-off) is NEW scope, not in
  the blueprint; the user will send a scope and hours estimate after Dec 18 (rough guess 3 to 4 weeks).
- Risk to keep in mind: payment providers can restrict cannabis-adjacent businesses.

---

## 12. Check the state in five minutes

```bash
cd /g/DYECUTLAB/.claude/worktrees/strange-heyrovsky-f0ac9b      # or the main folder, G:\DYECUTLAB
git log --oneline -5 && git status --short && git branch --show-current
git fetch origin && git log --oneline -3 origin/main
npm test 2>&1 | grep -E "^# (tests|pass|fail)"                   # expect 536 pass, 0 fail
npx tsc --noEmit; echo tsc=$?                                    # expect 0
curl -s -o /dev/null -w "live shipping route: HTTP %{http_code}\n" https://www.dyecutlab.com/api/projects/DCL-00113/shipping   # 401 = new code is live
# settings: NAMES and LENGTHS only, never values
awk -F= '/^(SQUARE_[A-Z_]+|PAYMENTS_ENABLED)=/ { n=$1; v=substr($0,length(n)+2); if (n=="SQUARE_ENVIRONMENT"||n=="PAYMENTS_ENABLED") print n" = "v; else print n" length="length(v) }' /g/DYECUTLAB/.env.local
```

Then ask the user to sign in as the role you need and test in the browser (sections 3 and 13).

---

## 13. Tooling quirks that cost time

- **Windows.** Git Bash paths are `/g/DYECUTLAB/...`; PowerShell paths are `G:\DYECUTLAB\...`. CRLF warnings on commit are harmless.
- **Heredocs with apostrophes break.** Use the Write tool (or a Python file) for any text with quotes; use `git commit -F file`.
- **Python:** use `python -I` and write results to a UTF-8 file, then Read it (CJK output breaks the console).
  PyMuPDF is installed (`import pymupdf`) for reading PDFs; `pdftoppm` and `pandoc` are NOT installed; Python's
  `imageio_ffmpeg` carries an ffmpeg binary (used to build the demo videos).
- **Browsers.** The built-in Browser pane and Claude in Chrome (the user's Brave) have SEPARATE sessions and
  localhost versus dyecutlab.com sessions are separate too. Sign-ins are lost after a server restart or a new
  day; ask the user to sign in again. Claude in Chrome's tab group resets between days.
- **Forms in the pane** sometimes do not submit by click: use `form.requestSubmit()` through the JavaScript tool.
  Controlled inputs need the native value setter plus an `input` event. Screenshots are limited in width.
- **File inputs** cannot be filled by clicking: build a `File` in the page and assign it with `DataTransfer`.
- **Dev server:** first request can 500 until compiled; Next hot reload can interrupt a form mid-upload.
- **Square sandbox checkout:** Next, then Test Payment. For a cancelled-payment test, send a signed
  notification yourself (key read from `.env.local`, never printed).
- **Supabase SQL editor** always shows the report as an error box; that is the intended result.
- **Pull requests:** `gh` is not installed. Open them in the browser with the compare link in section 9.
- **Writing limits:** an edit session started in the worktree cannot edit the main checkout; changes reach main by push and pull request.
- **Quoting a test failure:** read the `error:` line of `node --test`; scan tests pin guards across the whole codebase, so a new public route, table or page must be added to their lists on purpose.

---

## 14. Work files outside the repo, in `F:\DYECUTLAB-Work\`

| Path | What |
|---|---|
| `12-Week-Plan\index.html` | Plan page (client-facing, Netlify). Backups `index.*.backup.html`. |
| `TaskLogHTML\index.html` | Task log (client-facing, Netlify). Days 1 to 48 done. |
| `Invoice\` | `invoice-00N.html` and `DYECUTLAB-Invoice-INV-2026-00N.pdf`, N = 001 to 009 |
| `Go-Live-Checklist-Payments.md` | Go-live steps for payments (step 0: deploy the code) |
| `Square-Setup-Form-for-Gilbert.docx` | The form Gilbert fills in for his Square details (a returned copy holds live keys: delete after use) |
| `Demo\` | `dcl-factory-portal-demo.mp4`, `dcl-progress-demo.mp4`, `dcl-where-we-are-nov10.mp4`; also a secret file (section 3) |
| `DYE_CUT_LAB_DICI_Pitch_Blueprint.pdf` | The blueprint (22 pages; pages 5, 8, 10, 16, 17 are picture-only mockups) |
