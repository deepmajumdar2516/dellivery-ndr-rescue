# API Reference

## Mandatory Automated Evaluation Endpoints

Enabled when `ENABLE_EVAL_API=true`.

### `POST /api/eval/conversations`
Creates an NDR recovery conversation from a live TMS lookup using the caller's API key.

Request:
```json
{ "awb": "SHIPMENT_AWB", "tms_api_key": "CUSTOMER_TMS_KEY" }
```
Response (`200`):
```json
{
  "conversation_id": "conv_...",
  "messages": [{ "text": "Initial customer-facing message" }]
}
```

### `POST /api/eval/conversations/{id}/messages`
Processes a customer turn synchronously (including confirmation, TMS write-back, and reconciliation).

Request:
```json
{ "text": "Tomorrow morning works" }
```
Response (`200`):
```json
{ "messages": [{ "text": "AI response" }] }
```

## Customer Chat Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/conversations/{id}` | Load non-internal conversation transcript & shipment context |
| `POST /api/conversations/{id}/messages` | Submit customer reply from `/chat/[conversationId]` |
| `POST /api/conversations/start` | Initiate (or reuse) an AI recovery chat for `{ shipmentId }` |

## Operations & Analytics Endpoints

| Method & Path | Description |
| --- | --- |
| `GET /api/shipments?filter=&search=&page=&pageSize=` | Paginated shipment list (`all\|pending\|contacted\|resolved\|rescued\|rto_confirmed\|human_required`) |
| `GET /api/shipments/{id}` | Full shipment detail, events timeline, recovery actions, outcomes, transcript (incl. internal notes) |
| `GET /api/conversations?status=&search=` | Conversation queue list |
| `POST /api/conversations/{id}/takeover` | `{ action: "takeover" \| "resume" \| "manual_resolve", operatorName, note? }` |
| `POST /api/conversations/{id}/agent-message` | `{ text, internal, operatorName }` (manual reply or internal note; blocks outbound if opted out) |
| `GET /api/analytics` | Live DB KPIs, failure reasons, language mix, daily trends, brand breakdown, estimated cost/rescue |
| `GET /api/brands` | List brand settings |
| `PATCH /api/brands/{id}` | Update tone, supported languages, allowed actions, reminder settings |
| `GET /api/evaluations` | List saved evaluation runs |
| `POST /api/evaluations/run` | Execute 300-case eval harness (`{ mode: "deterministic" \| "auto" \| "gemini", limit? }`) |

## Cron, Sync & Webhook Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET/POST /api/reminders/process` | `Bearer CRON_SECRET` (if set) | Sends strictly one reminder per silent eligible conversation |
| `GET/POST /api/sync/tms?pages=2` | `Bearer CRON_SECRET` (if set) | Incremental paginated poll of open TMS NDR events |
| `GET /api/sync/status` |: | Current TMS cursor sync status |
| `POST /api/webhooks/tms` | Optional `x-tms-signature` HMAC | Handles `ndr.created` webhook events |
| `GET /api/health` |: | Database, TMS, AI provider, and Eval API readiness |
