# DYE CUT LAB (DCL) — System plan and progress

Custom packaging made simple. A customer describes an idea, DCL turns it into a factory-ready specification, a verified quote, payment, proof, production and delivery. This file is the engineering view of the 12-week plan the client sees (`F:\DYECUTLAB-Work\12-Week-Plan\index.html`). The task log is `F:\DYECUTLAB-Work\TaskLogHTML\index.html`.

Last updated: Mon, Dec 14, 2026 (start of week 12, the final week). Weeks 8 to 11 are written in below; the day-by-day detail is in `PROGRESS-HANDOFF.md`.

---

## 1. The system in one page

**Stack.** Next.js 16 (App Router, `proxy.ts`, server actions, route handlers), Supabase (Auth, Postgres with row-level security, Storage), Tailwind v4, OpenAI Responses API, Sendblue (texting), Netlify/Vercel hosting.

> This is not the Next.js you know: read `node_modules/next/dist/docs/` before changing framework-level code (see `AGENTS.md`).

**Who uses it (roles in `profiles.role`).**

| Role | Sees | Pages |
|---|---|---|
| `customer` | Only their own requests and projects | `/account`, `/project/[id]`, `/app` (start a project) |
| `dcl_staff`, `dcl_admin` | Everything | `/admin`, `/admin/projects/[id]`, any project page |
| `factory` | Only projects assigned to their factory | `/factory`, `/factory/projects/[number]` |

**Main data (Postgres, all with RLS).** `profiles`, `factories`, `clients`, `projects` (UUID ids, `project_number` such as DCL-00060), `project_messages`, `project_files`, `project_file_analyses` (File Intelligence for images), `project_file_preflights` (PDF checks), `quote_requests`, `usage_daily` (AI and upload counters), and the quoting engine's pricing tables `pricing_products`, `pricing_product_tiers`, `pricing_finishes`, `pricing_tooling`, `pricing_freight`, `pricing_margins`, `pricing_lead_times` (team only, start empty; migration 20261026000000, check in `supabase/tests/pricing_tables_checks.sql`); and `quote_versions` (customer-safe half, shown to the owner only after the team shows a version) with `quote_version_details` (private half, team only), saved through `save_quote_version()`, never edited or deleted (migration 20261028000000); and `factory_quotes` (a factory's quote for a project and the team's decision: submitted, approved, rejected or superseded, versioned per project, total worked out by the database, readable only by the sending factory and the team; migration 20261102000000); quote versions have a `kind` (estimate or verified) and a verified one is traced to the factory quote it came from (migration 20261104000000). A factory records each change it makes (kind, what changed, why) in `factory_change_notes`, never edited or deleted (migration 20261105000000), and the team gets an email when a factory sends a quote. Approving a factory quote saves a verified quote (the factory's price plus our margin, shipping added last) hidden from the customer until the team shows it, and moves a project in Factory review to Approved.

**Access rules.** Helper functions `is_dcl_team()`, `my_factory_id()`, `can_access_project()`, `can_access_project_number()`, `can_edit_project_files()`. Factories can read but never change or delete customers' files. The service-role key is used only on the server after the session and role are checked.

**Chat.** Two chats share one AI persona, DICI:
1. **Intake chat** (`/app`, `/api/baba`): the customer says what they want, DICI asks follow-ups, a project is created after the first reply, the conversation and an optional reference image are saved to it.
2. **Project chat** (`/project/[id]`, `/api/projects/[id]/baba`): DICI answers from the project brief and stored file results, remembers the last 10 messages, and may change a short list of brief fields. Every AI value is checked before it is saved (`lib/chatUpdates.ts`).

**Production rule.** 1 unit = 128 finished pieces; bulk orders are multiples of 100, so the whole order rounds up to the next 100 (5 units = 700, 10 units = 1,300), and with flavors each flavor is also a multiple of 100. Confirmed by the client; one shared calculation in `lib/production.ts`.

**Safety rules built in.** No raw database, AI or server error reaches the browser (`tests/apiErrors.test.ts` scans every route). Per-minute and per-day limits on AI and upload requests. Upload type, size and per-project count limits (`lib/uploadRules.ts`).

---

## 2. Finished so far

### Foundation (weeks 1–2, 50 h, complete)
- Sign-up and sign-in: email and password, Google; branded sign-in pages; disabled profiles are treated as signed out.
- Three account types and route protection; project pages open only for the owner and staff.
- Database rules so data is locked to the right account and role; secure file storage; SQL test suites (`supabase/tests/`, 20 file and storage checks pass).
- Dashboards: customer "My projects", team workspace (requests, projects, factories), factory portal (assigned projects, brief, files, status moves production, QC, shipping).
- Landing page rebuilt for mobile (parallax, world map, real DCL logo, icons, link preview image), Privacy and Terms pages, texting number switched to Sendblue.
- Limits on AI and upload requests.

### Week 3 so far (project lifecycle and chat fixes)
- Cross-account checks with two customers and a factory, through the pages and directly through the API.
- Database fix found by the tests: factories could rename or delete customer files; now only the owner or team can (migration `20261012000000`).
- Project chat hardening: safe errors, safe fields, AI values checked, customer message saved only after the reply succeeds.
- Conversation memory (last 10 messages, 500 characters each, 3,000 in total).
- PDFs: DICI now reads the stored preflight instead of claiming a PDF was not analyzed; replies are short, plain, never offer actions DICI cannot do.
- Failed chat messages show a plain reason (limit, signed out, offline) and give the typed text back.
- Message history loads in pages (newest 50, earlier on request).
- Intake chat saves its conversation to the project and uploads the reference image for real, with clear upload errors.
- Project page redesigned: header with picture, tabs, chat beside the project on wide screens, phone and tablet layouts, "Ask DICI" button on small screens.
- The start-your-project chat now sees the recent conversation and asks short plain questions; reopening it from the project view reloads the saved conversation instead of re-sending the opening message.
- One shared quantity rule (`lib/production.ts`), confirmed by the client, used by both chats and both AI prompts.
- Project activity history: a `project_activity` table written by database triggers (created and every stage change, with who and when), read by the owner, the team and the assigned factory, never writable through the app. Activity tab on the project page, backed by a read-only route. 22 SQL checks pass.
- Stage guard: only the team and the server can change a project's stage, and a customer can only create a project at the first stages. 11 SQL checks pass.
- Customers see plain stage names (Request received, Being made, and so on); the team keeps the exact names.
- "Start your project" now opens the DICI chat at `/app` everywhere (`START_PROJECT_HREF`); the old `/start` form redirects to it and its files are kept. A visitor who is not signed in is sent to sign-in first, with a message written for people starting a project.
- Team alert: when a customer's chat creates a project, the team gets one email and one text (once per project, claimed in the database). Confirmed working by email.
- The AI is called DICI on every customer-facing screen (the stored message role and route names keep the old internal name).
- Wording and rules: "designs or flavors" for what the code calls flavors (chosen by the client); a bare count such as "100 boxes" makes DICI ask whether it means pieces or units; pieces convert to units with a tested rule.
- The `/app` start screen, contact step and chat are redesigned in the site's lime and black style; "View project" opens the real project page.
- Customers see plain stage names; the customer wording for estimate and proof stages says "sent by text" until those views exist (two switches in `lib/siteFlags.ts`).
- AI and upload limits re-tuned from real usage (about $0.001 per request): chat 80 per account and 300 per site per day, image analysis 20 and 100, uploads 50 and 400. A test keeps a full day at the ceiling near a tenth of the $25 monthly cap.
- Automated tests: 121 passing (`npm test`).

### Verified vs still to confirm
Confirmed with a signed-in session: message paging, PNG upload and `.exe` refusal, the AI's quantity answers, saved conversation on the team side, the offline send message, the project page at phone, tablet and desktop sizes, and the team alert email. Moved to week 4 testing (needs a team and a factory sign-in): a team stage change appears in the Activity tab, and the factory's status button still works and is named "by the factory" after the guard.

---

## 3. Week-by-week plan and status

Weeks are 25 h each, 300 h in total. Percentages are the share of a task that is built.

| Week | Focus | Status |
|---|---|---|
| 1 | Authentication and accounts | Done |
| 2 | Security and data foundation (including the three dashboards, moved up) | Done |
| 3 | Project lifecycle and DICI chat fixes | Done |
| 4 | Customer workspace | Done (invoice INV-2026-004) |
| 5 | Quoting engine | Done (tried on sample prices; real prices wait for the client's table) |
| 6 | Factory portal and admin | Done (partner factory TOP PACKING LTD is set up and has signed in) |
| 7 | Bilingual layer (English and Chinese) | Done (tried live with realistic factory wording) |
| 8 | Payments (Square) | Done, live (50% deposit then 50% before shipping, Square production) |
| 9 | Proofs, production and shipping | Done, live |
| 10 | Testing and launch readiness | Done except the full test order, which moved to week 12 |
| 11 | Private beta launch | Built and live; real customers wait for the final test (the client starts with his own clients in January 2027) |
| 12 | Observe, improve and plan next | In progress (full test run, fixes, step-by-step guides, beta report, post-beta plan, final handoff) |

Overall about 90% of the plan (the rest is week 12).

### Week 3 detail

| Task | Status | When |
|---|---|---|
| Final cross-account checks and factory file permissions | Done | Mon |
| Fix the chat bugs (audit, safe errors, value checks, memory, PDF results, error handling, paging) | Done and tested | Mon–Tue |
| Save every conversation to its project (intake chat, reference image) | Done and tested | Wed |
| Every stage change recorded in an activity history (with a guard so only the team and server can move a stage) | Done and SQL-tested | Thu |
| Real project stages: Lead, Development, Quote Ready, Factory Review, Approved, Payment, Proof, Production, QC, Shipping, Delivered | Done (plain customer names, one consistency test across the team, factory and customer lists) | Thu–Fri, 3 h |
| Switch "Start your project" from the temporary `/start` form to the AI chat (`START_PROJECT_HREF` in `lib/contact.ts`) and retire the form | Done (`/start` redirects; its files are kept) | Fri, 2 h |
| Limits on AI and upload requests: tune the numbers (the monthly cap is set) | Done, tuned from real usage | Fri, 0.5 h |

### Week 4 detail
Project page with a live progress tracker, files and messages (done: stage dates from the Activity history, a files grid with thumbnails and downloads, the latest chat message on the project and on each dashboard card); DICI app restyled to the lime and black brand (done, including the account emails sent from DYE CUT LAB through Brevo); email updates when a project changes stage (done); version-controlled database setup (done: every change is a migration file with a rolled-back check); hand-test the stage history and the factory's status button (done); archive the test projects (done Oct 24: 58 hidden with the client's OK, nothing deleted); a final live run on the live site as a brand-new customer before the early beta (done Oct 25: passed). Week 4 is complete (25 h, invoice INV-2026-004); the early intake beta opens Oct 26.

### Weeks 5–12 (summary)
- **5 Quoting engine (done):** estimate from the project's quantity, finishes and tooling (shipping is added last, outside the instant estimate, with our margin); always labeled as an estimate; numbered quote versions per project that the team shows to the customer; a Pricing screen for the team; a one-page estimate PDF. The customer estimate card is behind `ESTIMATES_IN_APP` (off) until the client's real prices are entered.
- **6 Factory portal and admin (built and tried end to end with a test factory account on the live system):** the factory sends a quote from its portal; the team reviews it, approves or rejects with a reason, and approving saves a verified quote (the factory's price plus our margin, shipping added last) hidden from the customer until the team shows it; the factory records what it changed and why, never edited or deleted; the team gets an email when a quote arrives. Still open: the real test with a partner factory, which needs one from the client.
- **7 Bilingual layer (done):** a private team and factory thread where the team writes English and the factory reads Chinese, and the other way round, translated by AI; every number is checked after translation and a change shows a warning with the original beside it; the original is always one tap away; the factory portal has an English and Chinese switch (it opens in English since Dec 14, because the partner factory asked for English); every translation can be corrected and the corrections are kept (before, after, kind, note) to improve future translations. Not planned: a Chinese speaker to verify translations (the number check and the correction log stand in for it).
- **8 Payments (Square):** the client chose Square instead of Stripe. Secure checkout on an approved quote with the client's chosen terms: a 50% deposit first (the project moves to Proof once it clears) and the other 50% before shipping. Receipts and payment history, built in Square's sandbox first (no real money). Live payments need the client's verified Square account and his live credentials (application ID, access token, location ID, kept out of chat and the repository). The checkout is built so the payment provider can be swapped later.
- **9 Proofs, production and shipping (done, live):** the factory uploads a proof and the customer approves or asks for changes; production steps and a quality-check photo; shipping details with a tracking link; emails to the customer at each step and to the team when a proof is answered. One shared rule decides when proofs are open (`proofsOpen`).
- **10 Testing and launch readiness (mostly done, Dec 4):** 536 automated tests (sign-in, roles, data security, stages, payments, each rule proved by breaking it); the team is emailed when the live site hits an unexpected error (once an hour per error, nothing private in it); a separate test site (`npm run dev:test`) that refuses to start if it could reach the live database, payments or messages, with scripts to build and seed a second database (the second Supabase project is not created yet, postponed); a security review with three fixes (a file size cap on the private bucket, cleaned project updates, browser safety headers); and Gilbert's Dec 4 answers built (quality-check photo before shipping, Accept quote before the deposit, factory estimated delivery date, estimates on). **Still to do:** the full test order with the test factory, the release to the live site (push and merge), and pasting the new migrations and the 35% margin data into the live database.
- **11 Private beta (built and live, Dec 7 to 11):** the Dec 4 work released to the live site (the 35% margin per product, Accept quote, quality-check photo, estimated delivery date); designs capped at 3 (Gilbert, Dec 8); the partner factory (Frank, TOP PACKING LTD) invited and signed in, Gilbert's email made admin; factory email alerts (quote needed, deposit paid so make the proof, balance paid so ship), plus a one-line message emailed to the team to paste into WeChat because Frank prefers WeChat (automatic WeChat is not built); a team-only beta numbers page (`/admin/beta`: median time to estimate, quote turnaround, quote to payment, team actions per order); and a rule that DICI never guesses a price. 549 tests. Reorder waits until after the beta (Gilbert, Dec 4).
- **12 Observe and plan next (Dec 14 to 18):** Mon: paperwork, plan update, factory portal opens in English, confusing-screens list. Tue: full test order run through all roles with a test factory (the user signs in and types the $2.00 card; the AI clicks through). Wed: fixes, and one-page step-by-step guides for Gilbert and Frank; the database reviewed for errors; test projects DCL-00113 and DCL-00116 deleted. Thu: Gilbert and Frank try their parts; beta report with the blueprint KPIs and its gaps. Fri: final handoff, post-beta plan, task log, last test and live-site checks, final invoice INV-2026-012.

### Planned for after beta
From the Dec 16 full test run: a confirm step before the customer approves a proof; a warning when the team moves a project to Proof with no deposit paid; dates shown in the viewer's time zone; a rule for approving a quote on an empty brief; a confirmation message after the factory moves a project to quality check; a way to remove test projects (the app only archives a project that has messages or files). Real payment, shipping and delivered were not tested in the Dec 16 run.

The immediate estimate in the chat (DICI prepares the inputs, the price tables work out the number, labelled as an estimate, as the blueprint says); pricing for combined products such as POUCH + BOX; a language setting per factory; automatic WeChat alerts to the factory; the remaining blueprint KPIs (first message to factory-ready project, payment to production start, translation corrections, factory response time, on-time delivery, satisfaction, reorder rate); reorder; multiple factories with RFQs, bids and comparison; white label for factories, brokers and distributors; automated artwork correction and factory scoring; other product categories.

---

## 4. Open items

**Developer**
- Early intake beta (Oct 26): invite the first users once Gilbert names them; add the real US number as `STAFF_NOTIFY_PHONE` in Vercel when he has one.
- Before the live site uses the team alert: set the real `STAFF_NOTIFY_EMAIL` and `STAFF_NOTIFY_PHONE` in Vercel, remove the temporary test values from `.env.local`, and ask Gilbert to text the business line once so the text alert can be tried from a US number. Run migration 20261105000000 (factory change notes) on the live Supabase project, then its check `supabase/tests/factory_change_notes_checks.sql` (the pricing tables, quote versions, factory quotes and quote version kind migrations and checks are already run).
- To be confirmed with the client: keep or remove the "Text us" option now that the chat works.
- Revoke the old OpenAI key ending DGcA; Apple Developer enrollment; redeploy the plan and task log to Netlify; `git push` so Vercel gets the latest commits.

**Client (Gilbert)**
- **Answered Dec 4, 2026:** margin 35% per product (to confirm: a share of the selling price or added on top of the cost); partner factory Frank at TOP PACKING LTD, WeChat; show an estimate, clearly marked; customer presses Accept quote then pays the 50% deposit; quality-check photo required before shipping; DYE CUT LAB marks orders delivered and the factory gives an estimated delivery date; reorder after the beta; the week 9 invoice was paid and the $1.00 test payment refunded.
- Done: how units become pieces, confirmed by Gilbert on Oct 15. One unit is 128 pieces and bulk orders are multiples of 100, so the whole order rounds up to the next 100 (5 units = 700, 10 units = 1,300), and each flavor is also a multiple of 100. It lives in `lib/production.ts`, used by both chats and both AI prompts, with tests.
- Done: the OpenAI monthly cap ($25, alert at $15) and a payment method are set.
- Client decisions for the quoting engine (Oct 29): shipping is added last and is left out of the instant estimate ("freight not included"), and when it is added it carries our margin like everything else. The engine already works this way.
- To confirm against the blueprint (v0.3, `F:\DYECUTLAB-Work\DYE_CUT_LAB_DICI_Pitch_Blueprint.pdf`): (1) **Reorder** (journey step 14) is not planned; today delivered projects only get a "Start a similar project" link. (2) The blueprint puts the English and Chinese layer in weeks 1–2; this plan schedules it in week 7. The blueprint's factory change notes (page 9: what a factory changed, and why) are already in week 6, and its beta measurements (page 19) are in the week 11 beta dashboard.
- By week 5: factory pricing data and margin rules. By week 6: a partner factory contact. By week 8: the client's verified Square account; building starts in the sandbox without it. By week 10: the first beta customers.

---

## 5. Working rules

- Keep the service-role key server-only: never prefix it `NEXT_PUBLIC_`, never commit it, never paste it in chat or `.env.example`. API keys go only in `.env.local` and Vercel environment variables.
- Do not run SQL against the live database from tooling: write a migration or test file in `supabase/` and run it in the Supabase SQL editor.
- Ask before deleting files, changing existing RLS policies or doing anything irreversible.
- Commit only when asked; the developer runs `git push`.
- Rate-limiter semantics: the function from `createRateLimiter(...)` returns **true when the caller is over the limit**.
- Task log entries are technical only (database, workflow debugging, code changes). Plan updates, design proposals and drafting messages do not go in the log.
- One invoice per week (week 3 is INV-2026-003); never roll hours across weeks.
- Run `npm test` and `npx tsc --noEmit -p .` before committing.

## 6. Where things live

| Area | Location |
|---|---|
| Customer dashboard, project cards | `app/account/` |
| Project page and chat | `app/project/[projectId]/page.tsx` |
| Intake chat (start a project) | `app/app/page.tsx`, `app/api/baba/route.ts` |
| Project chat API | `app/api/projects/[projectId]/baba/route.ts` |
| Messages, files, preflight, analyze APIs | `app/api/projects/[projectId]/...` |
| Team workspace | `app/admin/` |
| Factory portal | `app/factory/`, `lib/factoryWork.ts` |
| Landing page | `app/updates/` |
| Chat rules (memory, value checks, errors, paging, intake saving) | `lib/chatHistory.ts`, `lib/chatUpdates.ts`, `lib/chatErrors.ts`, `lib/chatPaging.ts`, `lib/intakeMessages.ts`, `lib/chatProject.ts` |
| Limits and upload rules | `lib/usageLimits.ts`, `lib/uploadRules.ts` |
| Supabase clients and route helpers | `lib/supabase/` |
| Migrations and SQL tests | `supabase/migrations/`, `supabase/tests/` |
| Automated tests | `tests/` |
