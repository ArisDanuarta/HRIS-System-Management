-- CreateEnum
CREATE TYPE "core"."EmailOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "core"."EmailSendCategory" AS ENUM ('BROADCAST', 'TRANSACTIONAL', 'AUTH_CRITICAL');

-- CreateTable
CREATE TABLE "core"."email_outbox" (
    "id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "expected_status" TEXT,
    "guard_meta" JSONB,
    "recipient_user_id" TEXT,
    "recipient_email" TEXT NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "template_key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "core"."EmailOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "next_retry_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "last_error" TEXT,
    "skip_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "core"."email_send_logs" (
    "id" TEXT NOT NULL,
    "category" "core"."EmailSendCategory" NOT NULL,
    "source" TEXT NOT NULL,
    "recipient_email" TEXT NOT NULL,
    "reference_id" TEXT,
    "simulated" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_send_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "email_outbox_dedupe_key_key" ON "core"."email_outbox"("dedupe_key");

-- CreateIndex
CREATE INDEX "email_outbox_status_next_retry_at_idx" ON "core"."email_outbox"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "email_outbox_status_locked_at_idx" ON "core"."email_outbox"("status", "locked_at");

-- CreateIndex
CREATE INDEX "email_outbox_entity_type_entity_id_idx" ON "core"."email_outbox"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "email_send_logs_sent_at_idx" ON "core"."email_send_logs"("sent_at");

-- CreateIndex
CREATE INDEX "email_send_logs_category_sent_at_idx" ON "core"."email_send_logs"("category", "sent_at");

-- CreateIndex
CREATE INDEX "email_send_logs_simulated_sent_at_idx" ON "core"."email_send_logs"("simulated", "sent_at");
