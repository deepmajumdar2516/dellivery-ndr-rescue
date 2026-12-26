-- Dellivery NDR Rescue — Supabase PostgreSQL Schema Migration
-- Matches prisma/schema.prisma exactly. Safe to run in Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS "brands" (
  "id" TEXT PRIMARY KEY,
  "brand_name" TEXT NOT NULL UNIQUE,
  "preferred_tone" TEXT NOT NULL DEFAULT 'polite_concise',
  "supported_languages" TEXT[] NOT NULL DEFAULT ARRAY['en', 'hi', 'hinglish', 'ta']::TEXT[],
  "allowed_actions" TEXT[] NOT NULL DEFAULT ARRAY['reattempt', 'address_update', 'prepaid', 'rto']::TEXT[],
  "reminder_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "reminder_delay_minutes" INTEGER NOT NULL DEFAULT 30,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "shipments" (
  "id" TEXT PRIMARY KEY,
  "awb" TEXT NOT NULL UNIQUE,
  "ndr_id" TEXT UNIQUE,
  "order_id" TEXT NOT NULL,
  "customer_name" TEXT NOT NULL,
  "masked_phone" TEXT NOT NULL,
  "delivery_address" TEXT NOT NULL,
  "landmark" TEXT,
  "pincode" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "brand_id" TEXT NOT NULL REFERENCES "brands"("id") ON DELETE RESTRICT,
  "ndr_reason" TEXT NOT NULL,
  "courier_remark" TEXT,
  "delivery_status" TEXT NOT NULL DEFAULT 'NDR',
  "attempt_count" INTEGER NOT NULL DEFAULT 1,
  "payment_mode" TEXT NOT NULL DEFAULT 'COD',
  "cod_amount" INTEGER NOT NULL DEFAULT 0,
  "payment_link" TEXT,
  "preferred_language" TEXT,
  "items" JSONB,
  "source" TEXT NOT NULL DEFAULT 'tms_sync',
  "attempted_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "shipments_brand_id_idx" ON "shipments"("brand_id");
CREATE INDEX IF NOT EXISTS "shipments_ndr_reason_idx" ON "shipments"("ndr_reason");
CREATE INDEX IF NOT EXISTS "shipments_delivery_status_idx" ON "shipments"("delivery_status");
CREATE INDEX IF NOT EXISTS "shipments_created_at_idx" ON "shipments"("created_at");
CREATE INDEX IF NOT EXISTS "shipments_order_id_idx" ON "shipments"("order_id");
CREATE INDEX IF NOT EXISTS "shipments_source_idx" ON "shipments"("source");

CREATE TABLE IF NOT EXISTS "conversations" (
  "id" TEXT PRIMARY KEY,
  "shipment_id" TEXT NOT NULL REFERENCES "shipments"("id") ON DELETE CASCADE,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "detected_language" TEXT NOT NULL DEFAULT 'en',
  "current_intent" TEXT,
  "current_step" TEXT NOT NULL DEFAULT 'awaiting_customer_reply',
  "pending_action" JSONB,
  "reminder_sent" BOOLEAN NOT NULL DEFAULT FALSE,
  "reminder_sent_at" TIMESTAMPTZ,
  "opted_out" BOOLEAN NOT NULL DEFAULT FALSE,
  "opted_out_at" TIMESTAMPTZ,
  "human_takeover" BOOLEAN NOT NULL DEFAULT FALSE,
  "takeover_by" TEXT,
  "abuse_strikes" INTEGER NOT NULL DEFAULT 0,
  "encrypted_tms_key" TEXT,
  "total_input_tokens" INTEGER NOT NULL DEFAULT 0,
  "total_output_tokens" INTEGER NOT NULL DEFAULT 0,
  "estimated_cost_inr" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "last_message_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "resolved_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "conversations_shipment_id_idx" ON "conversations"("shipment_id");
CREATE INDEX IF NOT EXISTS "conversations_status_idx" ON "conversations"("status");
CREATE INDEX IF NOT EXISTS "conversations_opted_out_idx" ON "conversations"("opted_out");
CREATE INDEX IF NOT EXISTS "conversations_reminder_sent_status_idx" ON "conversations"("reminder_sent", "status");
CREATE INDEX IF NOT EXISTS "conversations_last_message_at_idx" ON "conversations"("last_message_at");

CREATE TABLE IF NOT EXISTS "messages" (
  "id" TEXT PRIMARY KEY,
  "conversation_id" TEXT NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
  "sender" TEXT NOT NULL,
  "message_text" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "intent" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

CREATE TABLE IF NOT EXISTS "shipment_events" (
  "id" TEXT PRIMARY KEY,
  "shipment_id" TEXT NOT NULL REFERENCES "shipments"("id") ON DELETE CASCADE,
  "event_type" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "shipment_events_shipment_id_created_at_idx" ON "shipment_events"("shipment_id", "created_at");
CREATE INDEX IF NOT EXISTS "shipment_events_event_type_idx" ON "shipment_events"("event_type");

CREATE TABLE IF NOT EXISTS "recovery_actions" (
  "id" TEXT PRIMARY KEY,
  "shipment_id" TEXT NOT NULL REFERENCES "shipments"("id") ON DELETE CASCADE,
  "conversation_id" TEXT REFERENCES "conversations"("id") ON DELETE SET NULL,
  "action_type" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "tms_response" JSONB,
  "error_message" TEXT,
  "reconciled_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "recovery_actions_shipment_id_action_type_idx" ON "recovery_actions"("shipment_id", "action_type");
CREATE INDEX IF NOT EXISTS "recovery_actions_status_idx" ON "recovery_actions"("status");

CREATE TABLE IF NOT EXISTS "customer_outcomes" (
  "id" TEXT PRIMARY KEY,
  "shipment_id" TEXT NOT NULL REFERENCES "shipments"("id") ON DELETE CASCADE,
  "conversation_id" TEXT REFERENCES "conversations"("id") ON DELETE SET NULL,
  "outcome_type" TEXT NOT NULL,
  "new_delivery_slot" TEXT,
  "new_delivery_date" TEXT,
  "corrected_address" TEXT,
  "corrected_pincode" TEXT,
  "pincode_serviceable" BOOLEAN,
  "landmark" TEXT,
  "prepaid_requested" BOOLEAN NOT NULL DEFAULT FALSE,
  "payment_link" TEXT,
  "confirmation_status" TEXT NOT NULL DEFAULT 'pending',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "customer_outcomes_shipment_id_idx" ON "customer_outcomes"("shipment_id");
CREATE INDEX IF NOT EXISTS "customer_outcomes_outcome_type_idx" ON "customer_outcomes"("outcome_type");

CREATE TABLE IF NOT EXISTS "evaluation_runs" (
  "id" TEXT PRIMARY KEY,
  "mode" TEXT NOT NULL,
  "total_cases" INTEGER NOT NULL,
  "passed_cases" INTEGER NOT NULL,
  "failed_cases" INTEGER NOT NULL,
  "outcome_accuracy" DOUBLE PRECISION NOT NULL,
  "language_accuracy" DOUBLE PRECISION NOT NULL,
  "estimated_cost_inr" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "results" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "evaluation_runs_created_at_idx" ON "evaluation_runs"("created_at");

CREATE TABLE IF NOT EXISTS "tms_sync_state" (
  "id" TEXT PRIMARY KEY DEFAULT 'default',
  "last_page" INTEGER NOT NULL DEFAULT 0,
  "total_synced" INTEGER NOT NULL DEFAULT 0,
  "last_synced_at" TIMESTAMPTZ,
  "status" TEXT NOT NULL DEFAULT 'idle',
  "error_message" TEXT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security on all public tables so PostgREST Data API cannot expose records publicly.
-- Backend server connects directly as the privileged postgres role via Prisma (bypassrls).
ALTER TABLE "brands" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shipments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shipment_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recovery_actions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "customer_outcomes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evaluation_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tms_sync_state" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "brands", "shipments", "conversations", "messages", "shipment_events", "recovery_actions", "customer_outcomes", "evaluation_runs", "tms_sync_state" FROM anon, authenticated;
