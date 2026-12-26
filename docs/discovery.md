# Dellivery NDR Rescue: Discovery Brief

**Prepared for:** Ritu Malhotra (Head of Last-Mile Operations), Fatima (NDR Desk Lead), Karan (TMS Engineering)  
**Pilot Duration:** 4 weeks across pilot D2C brands (`Wakefit`, `Plum`, `boAt`, `Bewakoof`, `Mamaearth`, `Snitch`, `Sugar Cosmetics`, `The Souled Store`, `Bombay Shaving Co`, `Lenskart Lite`)

## 1. Users

- **Dellivery Operations Team:** Monitors live NDR queues, rescue rates, RTO trends, cost per rescued shipment, and TMS sync health.
- **Support Agents (40-person Gurugram NDR Desk):** Reviews conversations, handles escalations (abuse, non-responsive after 1 reminder, uncertain TMS writes), takes over chats manually, and adds internal notes.
- **Delivery Customers:** Receives mobile-first WhatsApp-style messages in English, Hindi (Devanagari), Hinglish (Roman script), or Tamil (native script) to reschedule, fix addresses, switch COD to prepaid, refuse/RTO, or opt out (`STOP`).
- **D2C Brand Operations Teams:** Configures brand tone, allowed recovery actions, supported languages, and reminder policy while protecting brand commitments (zero unauthorized discounts or refund promises).

## 2. Today's Process

1. First-attempt COD delivery fails (~18% of COD shipments) and generates an NDR event in the TMS.
2. The 40-person desk works through a spreadsheet, manually dialing customers.
3. Contact rate is ~35%, often after the courier has already initiated return-to-origin (RTO).
4. Agents manually re-enter outcomes into the TMS; retried writes without idempotency have caused duplicate re-attempts and courier penalties.
5. Each RTO costs the brand ₹150–₹200 in two-way freight, driving brand churn.

## 3. Success Metrics & 4-Week Pilot Targets

All numbers below marked **Target** are pilot goals from the client brief and kickoff call: not achieved results.

| Metric | Current Baseline | 4-Week Pilot Target |
| --- | --- | --- |
| NDR Contact Rate (within 30 min) | ~35% (manual phone) | ≥ 90% automated outreach (Target) |
| Customer Response Rate | Unmeasured (manual spreadsheet) | ≥ 55% reply rate (Target) |
| Rescue / Recovery Rate | ~35% reachable before RTO | ≥ 60% of engaged NDRs rescued (Target) |
| First Re-attempt Success Rate | Baseline < 60% | > 70% (Target: Client Brief) |
| Pilot Brand RTO Rate | 31% | < 24% (Target: Client Brief) |
| Median Time to Resolve | Often > 24 hours | < 2 hours (Target: Client Brief) |
| AI Cost per Rescued Shipment | N/A | < ₹10 / rescued shipment (Target: Kickoff) |

## 4. Scope

- Polled, paginated ingestion from the Dellivery TMS sandbox (with webhook receiver as a supplementary trigger, since webhooks occasionally drop events).
- Multilingual automated chat across English, Hindi, Hinglish, and Tamil with deterministic fallback when an LLM is unavailable.
- Guided recovery flows: delivery rescheduling (today to +3 days IST, excluding Sundays; `morning` / `afternoon` / `evening`), address & landmark correction with live pincode serviceability validation, COD-to-prepaid payment link switching, refusal/RTO confirmation, and `STOP` opt-out.
- Explicit customer confirmation before any TMS write-back; idempotent writes (`Idempotency-Key`) with read-back reconciliation on uncertain responses.
- Single polite reminder for silent customers before handing off to ops.
- Full operations console with live DB metrics, shipment event timeline, human takeover, brand rules, and a 300-case evaluation harness.
- Mandatory synchronous evaluation endpoints (`/api/eval/conversations` and `/api/eval/conversations/{id}/messages`).

## 5. Non-Scope

- Executing physical parcel delivery or courier app route dispatch.
- Issuing or promising refunds, discounts, credits, or free delivery.
- Modifying payment gateways beyond the TMS `POST /v1/shipments/{awb}/payment-mode` endpoint.
- Outbound automated voice calls (deferred until after pilot core succeeds).
- Integrating external courier/carrier APIs not present in the TMS sandbox.

## 6. Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Incorrect AI interpretation / hallucinated action | Wrong slot or premature RTO | Zod schema validation, deterministic fast-guards (STOP, abuse, discount), mandatory confirmation turn before any TMS write. |
| Invalid or unserviceable corrected address | Failed re-attempt | Enforce 6-digit format, call `GET /v1/pincodes/{pincode}` before confirming, and explicitly reject unserviceable pincodes. |
| Duplicate TMS updates / lost write responses | Courier penalized for double-run | Deterministic `Idempotency-Key` header, pre-write `recovery_actions` journal, and `GET /v1/shipments/{awb}` reconciliation before retry. |
| Customer PII leakage to third-party LLM logs | Legal/compliance breach | Mask phone numbers, emails, and identifiers before LLM calls; store only `masked_phone` in DB; redact secrets from logs. |
| TMS API flakiness (500s, 429 @ 30 req/min) | Dropped or stalled updates | Centralized rate limiter (28 req/min), max 3 retries with exponential backoff + jitter, timeout + reconciliation. |
| Language detection errors or abusive replies | Poor CX, brand harm | Unicode script detection + Roman Hinglish lexicon + LLM fallback; zero-argument polite de-escalation and ops flag for abuse. |
| Unresponsive customers / spam risk | Customer complaints | Strictly one reminder (`reminder_sent`), immediate hard stop on `STOP`, zero automated replies during human takeover. |
| Unauthorized brand promises | Brand penalty invoices | Hard policy block in both prompt and post-generation guard preventing discount/refund/free-delivery promises. |
