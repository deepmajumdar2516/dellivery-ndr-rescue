# Final Engineering Audit

Audit updated: December 26, 2026 (18:33 IST)
Active production deployment: `dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz` (`READY`, `nodeVersion: 22.x`, `region: bom1`, `deploymentProtection: []`)
Active production URL: `https://dellivery-ndr-rescue-sooty.vercel.app`

## Overall status

- **PARTIAL** (All technical requirements M1 through M6, Steps 1 through 10, sub-daily `pg_cron` scheduling, and desktop/tablet/mobile browser QA are **PASS** on the live production URL backed by Supabase PostgreSQL. External launch prerequisites including custom domain, DNS, custom-domain SSL, `www`/apex redirect, Privacy Policy / Terms and Conditions legal entity details, and legal review remain explicitly **INCOMPLETE**. Overall launch recommendation: **NOT READY**.)

## Mandatory requirements

| Requirement | Status | Evidence | Remaining issues |
| --- | --- | --- | --- |
| M1 Discovery | PASS | `docs/discovery.md` exists, under 2 pages, covers Users, Today's Process, Success Metrics (targets labeled), Scope, Non-Scope, Risks. `docs/data-mapping.md` maps actual pilot pack and live TMS schemas. | None. |
| M2 TMS integration | PASS | `src/services/tms/` implements Bearer auth, pagination, centralized 28 req/min limiter, `Retry-After` cooldown, max 3 retries with exponential backoff + jitter, timeout abort, HTTP 500/429 handling, and `executeIdempotentTmsWrite` reconciliation. Verified by 8 Vitest tests and live production tests against `https://em6eedf3kv.ap-south-1.awsapprunner.com`. | None. |
| M3 Conversation agent | PASS | Supports English, Hindi (Devanagari), Hinglish, and Tamil across all 5 pilot NDR reasons plus generic `OTHER`. `npm run eval:run` and live `/dashboard/evaluations` button both scored **300/300 (100% outcome, 100% language)** in deterministic mode. Verified Sunday rejection, 5-digit and unserviceable pincode rejection, incomplete address assembly, confirmation gate, refusal/RTO, abuse closure, and `STOP` opt-out. | Optional `GEMINI_API_KEY` not configured; production runs deterministic fallback. |
| M4 Write-back and timeline | PASS | Confirmed writes persist to `recovery_actions` (`Idempotency-Key`), `customer_outcomes`, `shipments`, and chronological `shipment_events`. Verified live on Vercel production with throwaway evaluator tenant `tf3b2d39f` (`recoveryActionRowsInPostgres: 1` on repeated confirmation). | None. |
| M5 Operations console | PASS | All dashboard routes return HTTP `200` on production URL. Live PostgreSQL backs `/api/analytics` and `/api/shipments` (`overlap=0`, search by AWB/Order ID/customer verified, `eval_api` excluded from operational KPIs). Browser QA passed across `1440x900`, `768x1024`, and `390x844` after fixing Recharts animation paint delay. | None. |
| M6 Safety | PASS | All 2,050 operational shipments in Supabase have `unmasked_phones=0` (`••••••XXXX`). `maskPiiForLlm` and `sanitizeForLog` scrub PII/secrets before LLM calls and logs. `STOP` halts automated and manual outbound replies. `enforceOutboundSafety` blocks discount/refund promises. Per-conversation eval TMS keys encrypted with AES-256-GCM. | Supabase security advisor reports 0 errors/0 warnings (9 expected `INFO` `rls_enabled_no_policy` notices on backend-only Prisma tables with `anon`/`authenticated` revoked; see [remediation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)). |

## Automated test results

Executed via `npm test` (`vitest run`) after final Recharts instant-render fix (`isAnimationActive={false}`):

- **Total tests:** 27
- **Passed:** 27
- **Failed:** 0
- **Skipped:** 0
- `npm run typecheck`: Passed (0 errors)
- `npm run lint`: Passed (`No ESLint warnings or errors`)
- `npm run build` (`next@15.5.12` via local build and Vercel production build `dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz`): Passed

## Production Verification Log (Steps 7 through 10)

### Step 7A: Health Check
- **Status:** PASS
- **Timestamp:** 2026-12-26T13:02:13Z (re-verified on `dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz`)
- **URL / Endpoint:** `GET https://dellivery-ndr-rescue-sooty.vercel.app/api/health`
- **Input category:** None
- **Expected:** HTTP `200`, `ok: true`, `database: "connected"`, no memory fallback.
- **Actual:** HTTP `200`, `{"ok":true,"database":"connected","tmsConfigured":true,"aiProvider":"deterministic_fallback","evalApiEnabled":true,"timestamp":"2026-12-26T13:02:13.155Z"}`.
- **PostgreSQL evidence:** `ALLOW_MEMORY_STORE` is absent in Vercel env; Prisma queries Supabase `sfvolqjnlhbflalbjbqu` directly.
- **Remaining defects:** None.

### Step 7B: Analytics
- **Status:** PASS
- **Timestamp:** 2026-12-26T12:43:18Z (and confirmed visually on `dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz` at 13:02Z)
- **URL / Endpoint:** `GET https://dellivery-ndr-rescue-sooty.vercel.app/api/analytics`
- **Input category:** Default operational scope (`scope=operational`)
- **Expected:** Live PostgreSQL counts, `eval_api` excluded, `null` for insufficient-data percentages.
- **Actual:** HTTP `200`, `totalNdr: 2050` (`liveTms: 50`, `pilotDataset: 2000`, `webhook: 0`, `evaluationTest: 0`), `rescuePercentage: null` (rendered as `"Insufficient data"`), `avgResolutionTimeMinutes: null` (rendered as `"Not yet available"`). During QA with 1 temp `eval_api` record present, UI displayed `Evaluation test records: 1 (excluded above)` and kept operational `Total NDR Shipments` at `2,050`.
- **Remaining defects:** None.

### Step 7C: Shipments Listing, Pagination, Filters, Search
- **Status:** PASS (after pagination tie-breaker fix)
- **Timestamp:** 2026-12-26T12:49:58Z (API) and 2026-12-26T12:59Z (browser UI)
- **URL / Endpoint:** `GET /api/shipments?source=pilot_import&filter=pending&page=1|2&pageSize=10`, `?search=DLVSAMPLE100001`, `?search=ORD-SAMPLE00002`, `?search=Kavya`, `?source=tms_sync&pageSize=5`
- **Defect caught and fixed:** Earlier run returned `pageOverlap: true` because `orderBy: { updatedAt: "desc" }` lacked a unique tie-breaker on batch-imported rows. Fixed with `orderBy: [{ updatedAt: "desc" }, { id: "asc" }]` in `prisma-repository.ts` and `memory-repository.ts`.
- **Actual after fix:** `p1Total=2000, p1Count=10, p2Count=10, overlap=0`; live search AWB `1 (DLVSAMPLE100001, 3.78s)`, Order ID `1 (ORD-SAMPLE00002)`, Customer `149 (Kavya Krishnan)`; `tms_sync` total `50`. Confirmed in browser UI including empty state for `source=eval_api` (`0` rows left).
- **Remaining defects:** Note: search intentionally covers AWB, Order ID, customer name, and city (not brand name).

### Step 7D and 7E: Public Evaluation API Endpoints
- **Status:** PASS
- **Timestamp:** 2026-12-26T12:43–12:47Z
- **URL / Endpoints:** `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages`
- **Input category:** Synthetic throwaway sandbox NDRs on evaluator tenant `tf3b2d39f` (zero real customer shipments modified)
- **Actual:**
  - `POST /api/eval/conversations`: HTTP `200`, keys `["conversation_id", "messages"]`.
  - Address + landmark + pincode (`41102` -> `110001` -> `560038` -> confirm): rejected invalid 5-digit and live unserviceable pincodes, confirmed and persisted `ADDRESS_UPDATED`.
  - Delivery slot (Saturday `2026-12-26`): rejected Sunday `2026-12-27`, scheduled `2026-12-28` (`morning`). Repeated `"Yes, correct"` kept `recoveryActionRowsInPostgres: 1`.
  - Prepaid confirmation (Hinglish): confirmed, TMS returned `PREPAID_PENDING` with `payment_link`, echoed in reply.
  - Refusal / RTO: confirmed, TMS updated to `RTO_CONFIRMED`.
  - `STOP` opt-out: TMS updated to `opted_out: true`; subsequent message returned empty `messages` array.
  - Invalid TMS key: HTTP `401`, `ok: false` (never fake success).
- **PostgreSQL evidence:** All 5 eval shipments persisted under `source='eval_api'`, excluded from operational analytics (`excludedEvaluationRecords: 5`), then cleaned up (`evalLeftover: 0`).
- **Remaining defects:** None.

### Step 8: Live TMS Integration
- **Status:** PASS
- **Timestamp:** 2026-12-26T12:43–12:47Z
- **TMS host:** `https://em6eedf3kv.ap-south-1.awsapprunner.com` (throwaway tenant `tf3b2d39f` for writes; dedicated rotated tenant `t265c1b87` for polling)
- **Actual TMS read-back evidence:**
  - Address: `{ pin: "560038", landmark: "SBI ATM", timeline: ["DELIVERY_FAILED", "ADDRESS_UPDATED"] }`
  - Reattempt: `{ status: "REATTEMPT_SCHEDULED", nextAttempt: { date: "2026-12-28", slot: "morning" } }`, `recoveryActionRowsInPostgres: 1`
  - Prepaid: `{ mode: "PREPAID_PENDING", hasLink: true, echoedInReply: true }`
  - RTO: `{ status: "RTO_CONFIRMED" }`
  - Opt-out: `{ optedOut: true, blockedAfterStop: true }`
  - Invalid key: HTTP `401`, no fake success.
- **Remaining defects:** None.

### Step 9: Sub-Daily Polling and Reminder Scheduling (Task 1)
- **Status:** PASS
- **Scheduler used:** **Supabase `pg_cron` (1.6.4) + `pg_net` (0.20.4) + Supabase Vault (0.3.2)** on project `sfvolqjnlhbflalbjbqu` (`ap-south-1`). This replaces the daily-only Vercel Hobby cron limit. `vercel.json` remains configured for daily fallback (`0 4 * * *`, `30 4 * * *`), and `.github/workflows/scheduled-jobs.yml` is provided solely as an optional `workflow_dispatch` backup. Reference migration saved at `supabase/migrations/0002_pg_cron_scheduler.sql` (no secrets committed).
- **Secret storage:** Production base URL (`dellivery_app_url`) and `CRON_SECRET` (`dellivery_cron_secret`) are encrypted inside Supabase Vault and read dynamically inside SQL at execution time. Neither value appears in repository files, workflow logs, or command output.
- **Active `cron.job` schedule:**
  - `jobid: 1` | `dellivery-tms-sync` | `*/10 * * * *` (every 10 minutes) | `active: true` | `POST /api/sync/tms?pages=1` (`timeout_milliseconds: 55000`)
  - `jobid: 2` | `dellivery-reminders` | `*/15 * * * *` (every 15 minutes) | `active: true` | `POST /api/reminders/process` (`timeout_milliseconds: 30000`)
- **Temporary verification jobs (created to validate before the top-of-hour tick, then unscheduled):**
  - `jobid: 3` (`dellivery-verify-sync-once`, `* * * * *`) ran at `2026-12-26 12:54:00Z` (`runid: 2`, `status: succeeded`, `net._http_response id: 1`, HTTP `200`, `fetched: 50, created: 0, skippedOrUpdated: 50, status: "idle"`) and `12:55:00Z` (`runid: 4`, `status: succeeded`, `net._http_response id: 4`, HTTP `200`, `fetched: 50, created: 0, skippedOrUpdated: 50`). Unscheduled cleanly (`unscheduled: true`).
  - `jobid: 4` (`dellivery-verify-rem-once`, `* * * * *`) ran at `2026-12-26 12:54:00Z` (`runid: 1`, `status: succeeded`, `net._http_response id: 2`, HTTP `200`, `checked: 0, sent: 0`) and `12:55:00Z` (`runid: 3`, `status: succeeded`, `net._http_response id: 3`, HTTP `200`, `checked: 0, sent: 0`). Unscheduled cleanly (`unscheduled: true`).
- **Actual production `*/10` and `*/15` scheduled execution evidence:**
  - `2026-12-26 13:00:00.069Z` | `dellivery-tms-sync` (`jobid: 1`, `runid: 6`): `status: succeeded` -> `net._http_response id: 6`: HTTP `200`, `timed_out: false`, `error_msg: null`, `{"fetched":50,"created":0,"skippedOrUpdated":50,"page":1,"hasMore":true,"syncState":{"id":"default","lastPage":1,"totalSynced":50,"lastSyncedAt":"2026-12-26T13:00:08.162Z","status":"idle","errorMessage":null}}`.
  - `2026-12-26 13:00:00.069Z` | `dellivery-reminders` (`jobid: 2`, `runid: 5`): `status: succeeded` -> `net._http_response id: 5`: HTTP `200`, `timed_out: false`, `error_msg: null`, `{"checked":0,"sent":0,"conversationIds":[]}`.
- **Auth, deduplication, and reminder safety evidence:**
  - Unauthorized `POST /api/sync/tms`: HTTP `401`.
  - Unauthorized `POST /api/reminders/process`: HTTP `401`.
  - Earlier poll 1 (`12:47Z`) ingested 14 new + 36 existing (`totalSynced: 50`); poll 2 and all 3 `pg_cron` sync ticks created `0` duplicates. Final Supabase counts at `13:00:05Z`: `brands: 10`, `pilot_import: 2000`, `tms_sync: 50`, `eval_api: 0`, `unmasked_phones: 0`, `ndr_events: 2050` (`zeroDupShipments: true`, `zeroDupEvents: true`).
  - Fresh silent conversation (5 min old): `0` reminders sent (delay respected).
  - Opted-out silent conversation (60 min old): `0` reminders sent (`STOP` respected).
  - Due active silent conversation (45 min old): pass 1 HTTP `200` `{ checked: 1, sent: 1 }`; pass 2 HTTP `200` `{ checked: 0, sent: 0 }` (sent strictly once).
- **Remaining defects:** None.

### Step 10: Desktop, Tablet, and Mobile Browser QA (Task 2)
- **Status:** PASS (after fixing Recharts delayed/invisible chart paint and redeploying)
- **Timestamp:** 2026-12-26T12:55–13:02Z
- **Production URL tested:** `https://dellivery-ndr-rescue-sooty.vercel.app`
- **Tooling note:** Chrome remote debugging (`C:\Users\asus\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) was unavailable, so QA executed via `playwright-core` (installed strictly in a scratch directory, zero repo dependency changes) launching the installed system `chrome.exe` with an ephemeral headless profile.
- **Viewports tested:** Desktop `1440 x 900`, Tablet `768 x 1024`, Mobile `390 x 844`.
- **Defect caught and fixed:** During visual inspection of `desktop_dashboard_settled.png` and `desktop_analytics.png`, Recharts `<Bar>`, `<Area>`, and `<Pie>` shapes remained unpainted on desktop even after `2.5s` due to default JS entry animations (only the tablet overview bars finished painting in time). Added `isAnimationActive={false}` to all `<Bar>`, `<Area>`, and `<Pie>` elements in `src/app/dashboard/page.tsx` and `src/app/dashboard/analytics/page.tsx`, and switched Analytics Failure Reasons to a horizontal bar layout so all 5 failure reason labels display without auto-skipping `Delivery Refused`. Re-ran `typecheck` (0 errors), `lint` (0 warnings), `npm test` (27/27 passed), redeployed to `dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz`, and visually re-verified all charts on desktop and mobile.
- **Functional and responsive checks verified:**
  - Landing page (`/`): Title `Dellivery NDR Rescue | Operations Platform`, 4 `<link rel*="icon">` tags, `/favicon.ico` (`200`), `/icon.svg` (`200`), `/apple-icon.png` (`200`), footer links to `/privacy-policy` and `/terms-and-conditions`, live DB/NLU/TMS/Eval status indicators, `Open Operations Dashboard` button navigates cleanly.
  - Overview (`/dashboard`): `2,050` live NDR count, provenance bar (`Live TMS: 50`, `Pilot dataset records: 2000`, `Evaluation test records: 0`), honest `"Insufficient data"` and `"Not yet available"` cards, Failure Reasons (5 horizontal bars) and Language Distribution (4 vertical bars) painted crisply immediately on load.
  - Shipments (`/dashboard/shipments`): Table loaded, AWB search (`DLVSAMPLE100001` -> `1 matching shipments`, `3.78s`), Order ID search (`ORD-SAMPLE00002`), filter tabs (`Pending`, `All Shipments`), pagination (`Next` -> `Page 2 of`), empty state (`source=eval_api` -> `"No shipments match the selected filter and source scope."`). Note: initial QA run used a `1500ms` fixed wait before search finished; re-test with explicit selector wait confirmed search works cleanly.
  - Shipment detail and human takeover (`/dashboard/shipments/[id]`): Using 1 temporary `eval_api` shipment (cleaned after QA, `evalLeftover: 0`), verified masked phone (`••••••4321`), `Take Over` button, `Send Manual Reply` (`Hello from QA ops agent`), `Save Internal Note` (`SECRET_INTERNAL_QA_NOTE`), `Resume Automation`, and chronological `shipment_events` timeline (`HUMAN TAKEOVER INITIATED`, `MANUAL AGENT REPLY`, `INTERNAL NOTE ADDED`).
  - Customer chat (`/chat/[id]`): Verified manual agent reply visible, internal note strictly hidden (`internalLeaked: false`), live customer reply `"Deliver day after tomorrow morning"` skipped Sunday `2026-12-27` and proposed `"Mon, 28 Dec, 2026 (Morning)"` with confirmation gate, `STOP` button opted out and disabled text input (`chatInputDisabled: true`).
  - Error state (`/chat/nonexistent-id-qa`): Rendered `"Conversation Unavailable"` cleanly. (The single logged `404` console/network entry was strictly this intentional nonexistent-ID check.)
  - Analytics (`/dashboard/analytics`): Area chart (`3` areas: NDR Events, Rescued, RTO), Language donut chart (`4` sectors: `hi`, `unknown`, `en`, `ta`), Failure Reasons horizontal bars (`5` bars, all labels visible), Brand Breakdown table, Cost Note (`₹0.00`).
  - Evaluations (`/dashboard/evaluations`): Clicked `Run Evaluation`, persisted 1 real `evaluation_runs` record in PostgreSQL, rendered `100%` outcome accuracy, `100%` language accuracy, `300 / 0`, `₹0.00`.
  - Brand settings (`/dashboard/brands`): All 10 brand cards and `Save` buttons rendered cleanly.
  - Legal pages (`/privacy-policy`, `/terms-and-conditions`): Both accessible without login, `[TO BE COMPLETED: ...]` placeholders visibly retained.
  - Mobile drawer (`390 x 844`): Hamburger `Open navigation` and `Close navigation` toggled cleanly.
  - Overflow, em dashes, console/page/network errors: `overflowIssues: []` across every tested route at `1440x900`, `768x1024`, and `390x844` (`scrollWidth === clientWidth`); `hasEmDash: false` on every page; `pageErrors: []`; `consoleErrors: []` and `networkFailures: []` on the post-deploy recheck (only the intentional `/api/conversations/nonexistent-id-qa` `404` occurred during the error-state test).
- **Remaining defects:** None.

## Incomplete Mandatory Launch Items (External / User Details Required)

- **Custom domain and DNS configuration:** INCOMPLETE (pending user domain).
- **SSL and `www`/apex redirect for the custom domain:** INCOMPLETE (depends on custom domain setup).
- **Privacy Policy company/legal details (`/privacy-policy`):** INCOMPLETE (`[TO BE COMPLETED: ...]` placeholders preserved verbatim; no invented entity details).
- **Terms and Conditions company/legal details (`/terms-and-conditions`):** INCOMPLETE (`[TO BE COMPLETED: ...]` placeholders preserved verbatim).
- **Legal review:** INCOMPLETE (draft legal pages require qualified legal counsel review prior to commercial launch).

## Final recommendation

- **NOT READY**

Reasons: Every technical challenge requirement and verification gate is now **PASS** on `https://dellivery-ndr-rescue-sooty.vercel.app` (`dpl_C2zrKACirg1d9vX3RXj39eSqy7Qz`), including Supabase PostgreSQL persistence (2,000 pilot + 50 live TMS synced shipments, 0 unmasked phones, 0 leftover `eval_api` records), both public Evaluation API endpoints, live TMS read/write integration, idempotency, sub-daily `pg_cron` scheduling (`*/10` sync, `*/15` reminders, verified live at `13:00:00Z`), single-reminder and `STOP` enforcement, and desktop/tablet/mobile browser QA. Overall launch status remains **NOT READY** strictly until the external custom domain, DNS, custom-domain SSL, `www`/apex redirect, Privacy Policy / Terms and Conditions legal entity details, and legal counsel review are completed.
