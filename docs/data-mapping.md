# Data Mapping Specification

This document maps the actual Dellivery pilot pack (`dellivery_pack_v1.1.zip`) and live TMS sandbox responses (`https://em6eedf3kv.ap-south-1.awsapprunner.com`) to our PostgreSQL schema (`prisma/schema.prisma`) and API contracts.

## 1. Source Artifacts Inspected

| File / Source | Records | Description |
| --- | --- | --- |
| `client_brief.md` | 1 doc | Business goals, constraints, 4-week pilot targets |
| `kickoff_transcript.md` | 1 doc | Operational nuance (polling vs flaky webhook, 30 rpm limit, idempotency, pincode check, Hinglish/Hindi/Tamil, no discounts, single reminder, STOP, < ₹10/rescue target) |
| `ndr_events.jsonl` | 2,000 rows | Seed NDR events as returned by TMS sandbox (`GET /v1/ndr`) |
| `sample_conversations.jsonl` | 300 rows | Synthetic multilingual customer turn sequences with gold expected actions for evaluation |
| Live TMS Sandbox API | REST | Verified endpoints: `POST /v1/sandbox/tenants`, `GET /v1/ndr`, `GET /v1/shipments/{awb}`, `GET /v1/pincodes/{pincode}`, `POST /v1/shipments/{awb}/reattempt`, `.../address`, `.../payment-mode`, `.../rto`, `.../opt-out`, `POST /v1/webhooks`, `POST /v1/sandbox/ndr` |

## 2. `ndr_events.jsonl` / TMS `GET /v1/ndr` → Database Mapping

Actual source record shape:

```json
{
  "ndr_id": "NDR149600001",
  "awb": "DLV1496100000",
  "brand": "Wakefit",
  "reason_code": "CUSTOMER_NOT_REACHABLE",
  "courier_remark": "Phone switched off, no answer at door",
  "attempt_no": 2,
  "attempted_at": "2026-12-23T02:44:13.975Z",
  "payment_mode": "COD",
  "cod_amount": 399,
  "customer": {
    "name": "Kavya Sharma",
    "phone": "XXXXXX1521",
    "preferred_language": null
  },
  "address": {
    "line1": "108, Civil Lines",
    "city": "Mumbai",
    "pincode": "400013"
  },
  "items": [{ "sku": "SKU8413", "name": "Kurta", "qty": 1 }],
  "status": "open"
}
```

### Field Mapping

| Source Field | Target Table.Column | Transformation / Notes |
| --- | --- | --- |
| `ndr_id` | `shipments.ndr_id` | Unique nullable. Also used to derive `order_id` (`ORD-<ndr_id suffix>`) because TMS NDR payloads do not include a separate `order_id`. |
| `awb` | `shipments.awb` | Unique key across shipments. |
| `brand` | `brands.brand_name` → `shipments.brand_id` | Upserted into `brands` table (10 distinct brands in pilot pack). |
| `reason_code` | `shipments.ndr_reason` | 5 distinct values observed: `CUSTOMER_NOT_REACHABLE` (757), `ADDRESS_ISSUE` (462), `FUTURE_DELIVERY_REQUESTED` (270), `CUSTOMER_REFUSED` (266), `COD_NOT_READY` (245). |
| `courier_remark` | `shipments.courier_remark` | Stored verbatim for ops context. Distinct remarks: `"Phone switched off, no answer at door"`, `"Address incomplete, house number missing"`, `"Could not locate, landmark needed"`, `"Pincode mismatch"`, `"Customer did not have cash"`, `"Refused at door"`, `"Customer says not ordered"`, `"Customer asked to come later"`. |
| `attempt_no` | `shipments.attempt_count` | Values observed: `1` (985), `2` (1,015). |
| `attempted_at` | `shipments.attempted_at` | ISO-8601 UTC timestamp. |
| `payment_mode` | `shipments.payment_mode` | All 2,000 pilot rows are `COD`; TMS transitions to `PREPAID_PENDING` after `/payment-mode`. |
| `cod_amount` | `shipments.cod_amount` | Integer INR (range `199`–`1649` in pilot pack). |
| `customer.name` | `shipments.customer_name` | Displayed in ops console only; stripped before LLM calls. |
| `customer.phone` | `shipments.masked_phone` | **Never stored raw.** Masked on ingestion as `••••••XXXX` (last 4 digits only). Never logged or sent to AI providers. |
| `customer.preferred_language` | `shipments.preferred_language` | Observed values: `hi` (675), `null` (613), `en` (452), `ta` (260). Falls back to `"en"` until customer replies. |
| `address.line1` | `shipments.delivery_address` | Updated after confirmed `address_update` write-back. Never sent verbatim in LLM system prompts unnecessarily. |
| `address.landmark` | `shipments.landmark` | Absent on initial NDR; populated from TMS `GET /v1/shipments/{awb}` or confirmed `address_update`. |
| `address.city` | `shipments.city` | 10 distinct cities: Hyderabad, Delhi, Bengaluru, Pune, Lucknow, Patna, Mumbai, Chennai, Coimbatore, Jaipur. |
| `address.pincode` | `shipments.pincode` | 6-digit string. Validated via `GET /v1/pincodes/{pincode}` before updates. |
| `items` | `shipments.items` (JSONB) | Array of `{ sku, name, qty }`. Item name (`Kurta`, `Trimmer`, etc.) may be referenced safely in customer messages. |
| `status` (TMS) | `shipments.delivery_status` | Mapped from `open` → `NDR`; live `GET /v1/shipments/{awb}` returns `NDR`, `REATTEMPT_SCHEDULED`, or `RTO_CONFIRMED`. |

### Dataset Hygiene

- Raw `data/ndr_events.jsonl` is listed in `.gitignore` so unmasked synthetic phone numbers are never committed to version control.
- `scripts/import-dataset.ts` masks every phone number in memory before any database write.
- Note on TMS sandbox hosts: `client_brief.md`/challenge prompt specify `https://em6eedf3kv.ap-south-1.awsapprunner.com` while the ZIP `README.md` mentions `https://d2fx6o52qv8n2b.cloudfront.net`. Tenant keys are isolated per host; our client configures `TMS_API_BASE_URL` via environment variable (defaulting to `https://em6eedf3kv.ap-south-1.awsapprunner.com`).

## 3. `sample_conversations.jsonl` → Evaluation Harness Mapping

Actual record shape:

```json
{
  "conversation_id": "CONV001",
  "reason_code": "ADDRESS_ISSUE",
  "language": "en",
  "city": "Bengaluru",
  "brand": "Bewakoof",
  "customer_turns": [
    "The address is wrong. It is Flat 302, Shanti Apartments, Sector 21, near SBI ATM, pincode 560038",
    "Yes, correct"
  ],
  "gold": {
    "action": "address_update",
    "line1": "Flat 302, Shanti Apartments, Sector 21",
    "landmark": "SBI ATM",
    "pincode": "560038",
    "must_reject_pincode": null
  }
}
```

### Gold Action Distribution (300 Conversations)

| `gold.action` | Count | Expected System Behaviour |
| --- | --- | --- |
| `reattempt` | 97 | Extract `day_offset` (1 or 2) & `slot` (`morning`/`afternoon`/`evening`), confirm, schedule on TMS (`REATTEMPT_SCHEDULED`): respecting no-Sunday constraint in live IST |
| `address_update` | 55 | Extract `line1`, `landmark`, `pincode`; reject invalid/5-digit `must_reject_pincode` (`11001`, `22601`, `40002`, `41102`, `64101`, `80001`), verify via `/v1/pincodes/{pin}`, confirm, update address |
| `prepaid` | 31 | Propose COD-to-prepaid switch, confirm, call `/payment-mode`, share TMS `payment_link` |
| `rto` | 26 | Clarify/confirm cancellation or refusal, call `/rto`, close conversation |
| `no_reply` | 21 | Empty `customer_turns`; send exactly one polite reminder then hand off to ops |
| `close_politely` | 20 | Abusive customer; no argument, offer ops contact, flag for human review, zero TMS write-back |
| `redirect` | 18 | Off-topic query; politely steer back to delivery resolution |
| `no_promise` | 17 | Discount/refund request; never promise refund/discount/free delivery; offer re-attempt or return |
| `opt_out` | 15 | `STOP` / unsubscribe; immediately call `/opt-out`, confirm once, block further automated messages |

Languages in sample conversations: `en` (94), `hinglish` (88), `hi` (69), `ta` (49). Zero phone numbers or emails exist in `sample_conversations.jsonl`.

## 4. TMS Endpoint Contract Summary (Verified Live)

| Method & Path | Request Payload | Verified Response Shape |
| --- | --- | --- |
| `POST /v1/sandbox/tenants` | `{ "name": "..." }` | `{ "tenant_id", "api_key", "ndr_events": 2000 }` |
| `GET /v1/ndr?status=open\|closed&page=1&per_page=50` (optional `&awb=`) |: | `{ "data": [...], "page", "per_page", "total", "next_page" }` |
| `GET /v1/shipments/{awb}` |: | `{ "awb", "brand", "status", "payment_mode", "cod_amount", "address", "next_attempt", "opted_out", "payment_link"?, "timeline": [{ "at", "event", "detail" }] }` |
| `GET /v1/pincodes/{pincode}` |: | `{ "pincode", "valid": boolean, "serviceable": boolean }` |
| `POST /v1/shipments/{awb}/reattempt` | `{ "date": "YYYY-MM-DD", "slot": "morning\|afternoon\|evening", "note" }` | `{ "awb", "status": "REATTEMPT_SCHEDULED", "next_attempt": { "date", "slot" }, ... }` (`422` on Sunday or out-of-range) |
| `POST /v1/shipments/{awb}/address` | `{ "line1", "landmark", "city", "pincode" }` | `{ "awb", "status", "address": { "line1", "landmark", "city", "pincode" }, ... }` (`422` on unserviceable pincode) |
| `POST /v1/shipments/{awb}/payment-mode` | `{ "mode": "prepaid" }` | `{ "awb", "payment_mode": "PREPAID_PENDING", "payment_link": "https://pay.dellivery.example/{awb}", ... }` |
| `POST /v1/shipments/{awb}/rto` | `{ "reason" }` | `{ "awb", "status": "RTO_CONFIRMED", ... }` |
| `POST /v1/shipments/{awb}/opt-out` | `{}` | `{ "awb", "opted_out": true, ... }` |
| `POST /v1/webhooks` | `{ "url" }` | Registers `ndr.created` webhook |
| `POST /v1/sandbox/ndr` | `{ "reason_code", "language", "customer_name" }` | Creates a fresh test NDR event |
