# Deployment Guide (Supabase + Vercel)

## 1. Supabase PostgreSQL Setup

1. Create a Supabase project in `ap-south-1` (Mumbai: lowest latency to the TMS sandbox).
2. Copy both connection strings from **Project Settings → Database → Connection string**:
   - **Transaction Pooler (port 6543):** set as `DATABASE_URL` (append `?pgbouncer=true&connection_limit=1`).
   - **Direct Connection (port 5432):** set as `DIRECT_URL`.
3. Apply the schema using either:
   - Prisma: `npx prisma db push` (or `npx prisma migrate deploy`), OR
   - Supabase SQL Editor: run [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql).
4. Seed brands and import the pilot dataset (masks phone numbers before DB write):
   ```bash
   npm run db:seed
   npm run import:dataset
   ```

## 2. Create a TMS Sandbox Tenant Key (Optional for Ops Polling)

```bash
curl -X POST https://em6eedf3kv.ap-south-1.awsapprunner.com/v1/sandbox/tenants \
  -H "Content-Type: application/json" \
  -d '{"name":"dellivery-ndr-rescue-prod"}'
```

Save the returned `api_key` into `TMS_API_KEY`. (Note: the Evaluation API always uses the caller-supplied `tms_api_key`.)

## 3. Vercel Deployment

1. Push the repository to GitHub (confirm `data/ndr_events.jsonl` and `.env*` are gitignored).
2. Import the repository into Vercel (Framework Preset: **Next.js**).
3. Configure Production Environment Variables:
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `AI_PROVIDER=auto`
   - `GEMINI_API_KEY=<your-gemini-key>` (optional: deterministic fallback works without it)
   - `GEMINI_MODEL=gemini-2.5-flash`
   - `TMS_API_BASE_URL=https://em6eedf3kv.ap-south-1.awsapprunner.com`
   - `TMS_API_KEY=<tenant-key>`
   - `ENABLE_EVAL_API=true`
   - `KEY_ENCRYPTION_SECRET=<random-32-byte-hex>`
   - `CRON_SECRET=<random-secret>`
   - `NEXT_PUBLIC_APP_URL=https://<your-project>.vercel.app`
4. Deploy and check `GET https://<your-project>.vercel.app/api/health`.

## 4. Frequent Cron Scheduling (Optional on Hobby Plan)

`vercel.json` configures daily fallback crons compatible with Vercel Hobby. For 10–15 minute reminder and TMS polling in production, schedule an external HTTP cron (e.g. GitHub Actions, cron-job.org, or Upstash QStash) calling:

- `POST /api/reminders/process` with `Authorization: Bearer <CRON_SECRET>` every 15 min
- `POST /api/sync/tms?pages=2` with `Authorization: Bearer <CRON_SECRET>` every 10 min

## 5. Post-Deploy Verification Checklist

1. `GET /api/health` returns `{ ok: true, database: "connected", evalApiEnabled: true }`.
2. `/dashboard` shows live shipment KPIs and charts.
3. `/dashboard/shipments` filters, searches, paginates, and opens `/dashboard/shipments/[id]`.
4. `/chat/[conversationId]` completes a multi-turn conversation with confirmation and updates the DB timeline.
5. Test both live evaluation endpoints on the public URL against a fresh NDR created via `POST /v1/sandbox/ndr`.
