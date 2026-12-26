# System Architecture: Dellivery NDR Rescue

## 1. High-Level Layers

| Layer | Directory | Responsibility |
| --- | --- | --- |
| Presentation | `src/app/`, `src/components/` | Ops Console (`/dashboard/*`), Customer Chat (`/chat/[conversationId]`), Pilot Access (`/`) |
| API Handlers | `src/app/api/` | Zod validation, auth/cron checks, synchronous orchestration |
| Domain Services | `src/services/conversation/`, `src/services/ai/`, `src/services/reminders/`, `src/services/analytics/`, `src/services/evaluation/` | State machine, multilingual NLU, policy guards, reminders, KPIs, 300-case eval harness |
| Privacy & Security | `src/services/privacy/`, `src/lib/utils/crypto.ts`, `src/lib/auth/` | Phone/email/ID/secret masking, AES-256-GCM eval TMS key encryption, SHA-256 idempotency keys |
| External TMS | `src/services/tms/` | Sliding-window rate limiter, exponential backoff retry, pagination, idempotent write journal, reconciliation |
| Persistence | `src/lib/database/`, `prisma/schema.prisma`, `supabase/migrations/` | Repository abstraction over Prisma + Supabase PostgreSQL |

## 2. Conversation State Machine

```mermaid
stateDiagram-v2
  [*] --> pending: NDR ingested
  pending --> active: Initial outreach sent
  active --> collecting_slot: CUSTOMER_NOT_REACHABLE / FUTURE_DELIVERY_REQUESTED
  active --> collecting_address: ADDRESS_ISSUE
  active --> collecting_pincode: Invalid or unserviceable pincode
  collecting_address --> collecting_pincode: Missing or bad pincode
  collecting_pincode --> awaiting_confirmation: Valid & serviceable pincode
  collecting_slot --> awaiting_confirmation: Valid IST non-Sunday date + slot
  active --> awaiting_confirmation: Prepaid or Refusal/RTO request
  awaiting_confirmation --> resolved: Confirmed -> TMS write succeeded
  awaiting_confirmation --> rto_confirmed: Confirmed RTO -> TMS succeeded
  awaiting_confirmation --> human_required: TMS failed / uncertain / brand disabled
  awaiting_confirmation --> active: Customer denied / changed details
  active --> opted_out: STOP -> TMS opt-out
  active --> closed_abusive: Abuse detected -> ops flagged (no write-back)
  active --> human_required: Operator takeover
```

## 3. Request Lifecycle (Evaluation Endpoint 2)

1. `POST /api/eval/conversations/{id}/messages` validates `{ text }` via Zod and checks `ENABLE_EVAL_API=true`.
2. Loads conversation + shipment + brand from PostgreSQL.
3. Decrypts per-conversation `encryptedTmsKey` in memory (never exposed or logged).
4. Checks `optedOut` (hard silent stop) and `humanTakeover` (stores message, pauses AI).
5. Runs `analyzeCustomerMessage`: deterministic safety fast-guards run first; if `GEMINI_API_KEY` is configured and mode allows it, masks PII (`maskPiiForLlm`), calls Gemini REST JSON output, and validates strictly with `extractedTurnSchema`. Falls back transparently to deterministic multilingual NLU on failure.
6. Validates business rules: IST non-Sunday date range (`today..+3`), 6-digit pincode regex, live `GET /v1/pincodes/{pincode}`, and brand `allowedActions`.
7. If awaiting confirmation and confirmed, executes TMS write-back synchronously via `executeIdempotentTmsWrite`.
8. Updates shipment, `customer_outcomes`, `messages`, `shipment_events`, and conversation token/cost estimates.
9. Returns `{ messages: [{ text }] }` only after all DB updates and TMS reconciliation complete.

## 4. Idempotency & Failure Reconciliation

Every TMS write (`reattempt`, `address_update`, `prepaid`, `rto`, `opt_out`) goes through `executeIdempotentTmsWrite`:

1. Computes deterministic `Idempotency-Key` = `ndr-<action>-<sha256(awb + action + canonicalPayload)>`.
2. Inserts a `recovery_actions` journal row (`status = "pending"`) **before** any HTTP write.
3. If the key already exists with `status = "succeeded"`, returns the cached result immediately without calling TMS.
4. For `reattempt`, additionally checks whether the shipment already has a succeeded `reattempt` action for the exact same `date` + `slot` (even if the note differs).
5. On timeout, network error, or HTTP 5xx, marks the row `uncertain` and calls `GET /v1/shipments/{awb}` to reconcile:
   - If live TMS state already reflects the outcome → marks `succeeded` (`reconciledAt` set) and **never retries the write**.
   - If live TMS state confirms the write did NOT land → retries with the exact same `Idempotency-Key` (max 3 attempts).
   - If the reconciliation read itself fails → leaves `status = "uncertain"`, halts retries, and escalates to human ops.
6. On HTTP 4xx validation errors (e.g., 422 unserviceable pincode or Sunday date), marks `failed` immediately with zero retries.

## 5. Privacy & Safety Controls

- **Ingestion:** `ingestNdrEvent` masks `customer.phone` to `••••••XXXX`; raw phone numbers are never persisted.
- **LLM Boundary:** `maskPiiForLlm` strips 10+ digit phone numbers, emails, Aadhaar/PAN patterns, and API tokens before sending prompts to Gemini (while preserving 6-digit Indian pincodes).
- **Logging:** `logger` runs `sanitizeForLog` recursively on every context object, redacting keys matching `phone`, `mobile`, `email`, `token`, `api_key`, `secret`, `password`, `authorization`, `encrypted`, and `address`.
- **Policy Guard:** `enforceOutboundSafety` blocks unauthorized promises (discounts, refunds, free delivery) before any outbound message is persisted or sent.
- **Honest Failure Handling:** If TMS returns failed or uncertain, the assistant explicitly informs the customer that ops will complete it: never claiming success.
