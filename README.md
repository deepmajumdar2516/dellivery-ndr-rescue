# Dellivery NDR Rescue

AI-powered multilingual Non-Delivery Report (NDR) recovery platform built for the Dellivery FDE challenge. Connects to Dellivery's TMS sandbox, rescues failed Cash-on-Delivery (COD) orders across **English, Hindi, Hinglish, and Tamil**, enforces explicit confirmation and idempotent write-backs, and gives operations teams full visibility and human takeover control.

## Problem Statement

~18% of D2C COD shipments fail on the first delivery attempt. Dellivery's Gurugram NDR desk calls customers manually from spreadsheets, reaching ~35% before couriers trigger Return-to-Origin (RTO). Each RTO costs brands **₹150–₹200** in two-way freight.

## Solution

- **Automated Multilingual Recovery Chat (`/chat/[conversationId]`):** WhatsApp-inspired mobile-first interface supporting English, Hindi (Devanagari), Hinglish (Roman Hindi), and Tamil (native script).
- **Hybrid AI + Deterministic Safety Engine:** Uses Gemini (`gemini-2.5-flash`, configurable) with strict Zod output validation and PII masking, seamlessly falling back to a multilingual deterministic NLU engine when no LLM key is configured.
- **Idempotent & Reconciled TMS Integration:** Centralized 28 req/min rate limiter, max 3 retries with exponential backoff + jitter, `Idempotency-Key` headers, pre-write action journaling, and read-back reconciliation on uncertain/lost write responses.
- **Operations Console (`/dashboard`):** Live PostgreSQL KPIs, shipment search/filters/pagination, full event audit timeline, human takeover (pause AI, manual reply, internal notes, resume), Recharts analytics, brand settings, and a 300-conversation evaluation harness.
- **Mandatory Evaluation API:** Synchronous `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages` endpoints gated by `ENABLE_EVAL_API=true`.

## Architecture

```mermaid
flowchart LR
  TMS["Dellivery TMS Sandbox\n(30 rpm, flaky 5xx)"] -->|Poll + Webhook| API["Next.js App Router API"]
  Eval["Automated Evaluator"] -->|POST /api/eval/*| API
  Customer["Customer Chat UI\n/chat/[id]"] --> API
  Ops["Ops Console\n/dashboard/*"] --> API
  API --> Engine["Conversation Engine\n(PII Mask + Zod + Guards)"]
  Engine --> AI["Gemini API\n(optional) / Deterministic NLU"]
  Engine --> Recon["Idempotent Write Journal\n& Reconciliation"]
  Recon -->|Idempotency-Key| TMS
  API --> DB[("Supabase PostgreSQL\n(Prisma ORM)")]
```

## Key Features

- **4 Languages:** English, Hindi, Hinglish, and Tamil native scripts.
- **Confirmation Gate:** Never schedules re-attempts, updates addresses, switches COD→prepaid, or marks RTO without explicit customer confirmation.
- **Live Constraint Enforcement:** IST date window (today to +3 days, excluding Sundays), 6-digit pincode format check, and live `GET /v1/pincodes/{pincode}` serviceability validation.
- **Hard Guardrails:** Instant `STOP` opt-out (calls TMS opt-out & halts all outreach), polite zero-argument abuse closure flagged for human review, zero discount/refund/free-delivery promises, off-topic redirect, and strictly **one** follow-up reminder.
- **PII Masking:** Phone numbers masked on ingestion (`••••••XXXX`), emails/phones/IDs/tokens scrubbed before LLM prompts and structured logs. Per-conversation eval TMS keys encrypted at rest with AES-256-GCM.
- **Brand Controls:** Per-brand tone, supported languages, allowed recovery actions, and reminder settings.

## Tech Stack

- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Radix/shadcn-style UI, Lucide React, Recharts
- **Backend:** Next.js Route Handlers (Node runtime), modular services, Zod validation
- **Database:** Supabase PostgreSQL + Prisma ORM (`prisma/schema.prisma` & `supabase/migrations/0001_init.sql`)
- **AI:** Configurable Gemini REST API + deterministic multilingual fallback
- **Testing:** Vitest (unit, TMS idempotency, evaluation API contract, and 300-case eval suite)
- **Deployment:** Vercel + Supabase

## Local Setup

```bash
npm install
cp .env.example .env.local
# Set DATABASE_URL, DIRECT_URL (Supabase PostgreSQL), optional GEMINI_API_KEY, TMS_API_KEY

npx prisma generate
npx prisma db push          # or apply supabase/migrations/0001_init.sql in Supabase
npm run db:seed             # seeds 10 pilot brand configurations
npm run import:dataset      # imports & phone-masks data/ndr_events.jsonl (not committed)
npm run dev
```

## Environment Variables

See [.env.example](.env.example) for the complete list (`DATABASE_URL`, `DIRECT_URL`, `AI_PROVIDER`, `GEMINI_API_KEY`, `TMS_API_BASE_URL`, `TMS_API_KEY`, `ENABLE_EVAL_API`, `KEY_ENCRYPTION_SECRET`, `CRON_SECRET`, `DASHBOARD_ACCESS_CODE`, `NEXT_PUBLIC_APP_URL`, `REMINDER_DELAY_MINUTES`).

## Testing & Evaluation

```bash
npm run typecheck           # TypeScript strict check
npm run lint                # ESLint
npm test                    # Unit, TMS idempotency, API contract & 300-case eval tests
npm run eval:run            # Terminal evaluation summary on 300 sample conversations
npm run build               # Prisma generate + Next.js production build
```

## Documentation

- [Discovery Brief](docs/discovery.md): Users, process, targets, scope, non-scope, risks (≤ 2 pages)
- [Architecture](ARCHITECTURE.md): Request lifecycle, state machine, idempotency, PII masking
- [Data Mapping](docs/data-mapping.md): Pilot pack & live TMS field mapping
- [API Reference](docs/api.md): Evaluation, chat, ops, cron, and webhook routes
- [Testing Guide](docs/testing.md): Test coverage & live sandbox verification
- [Deployment Guide](docs/deployment.md): Step-by-step Supabase + Vercel setup

## Known Limitations

- Vercel Hobby plans allow only daily built-in crons (`vercel.json`); trigger `/api/reminders/process` and `/api/sync/tms` every 10–15 minutes via an external scheduler (e.g., GitHub Actions cron or Upstash QStash) with `Authorization: Bearer <CRON_SECRET>`.
- Outbound automated voice calls are intentionally out of scope for the pilot core.
- Live cost-per-rescued-shipment metrics are **estimates** calculated from recorded LLM token counts and configured INR-per-1M-token rates (not provider invoices).
- Pilot `data/ndr_events.jsonl` is gitignored so synthetic phone numbers are never committed to version control.
