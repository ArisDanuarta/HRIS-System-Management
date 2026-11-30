-- CreateEnum
CREATE TYPE "hris"."TimesheetSource" AS ENUM ('SPREADSHEET', 'ENTRY');

-- CreateEnum
CREATE TYPE "hris"."TimesheetAttachmentType" AS ENUM ('FILE', 'IMAGE', 'LINK');

-- CreateEnum
CREATE TYPE "hris"."TimesheetEventAction" AS ENUM ('SUBMITTED', 'REVIEW_STARTED', 'APPROVED', 'REVISION_REQUESTED', 'REJECTED', 'RESUBMITTED', 'WITHDRAWN', 'HR_ADJUSTED');

-- AlterEnum
ALTER TYPE "hris"."ReviewerStatus" ADD VALUE 'REVISION_REQUESTED';

-- AlterEnum
ALTER TYPE "hris"."TimesheetStatus" ADD VALUE 'WITHDRAWN';

-- AlterTable: payslips
ALTER TABLE "hris"."payslips" ADD COLUMN     "hours_adjusted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hours_adjustment_note" TEXT,
ADD COLUMN     "original_total_hours" DECIMAL(8,2),
ADD COLUMN     "timesheet_submission_id" TEXT;

-- AlterTable: timesheet_reviewers (backfill reviewed_at -> action_at sebelum drop)
UPDATE "hris"."timesheet_reviewers"
SET "action_at" = COALESCE("action_at", "reviewed_at")
WHERE "reviewed_at" IS NOT NULL;

ALTER TABLE "hris"."timesheet_reviewers" DROP COLUMN "reviewed_at";

-- AlterTable: timesheet_submissions (backfill pengajuan lama menjadi SPREADSHEET)
ALTER TABLE "hris"."timesheet_submissions" ADD COLUMN     "period_end" DATE,
ADD COLUMN     "period_start" DATE,
ADD COLUMN     "revision_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "source" "hris"."TimesheetSource" NOT NULL DEFAULT 'ENTRY',
ADD COLUMN     "total_minutes" INTEGER,
ALTER COLUMN "spreadsheet_url" DROP NOT NULL;

UPDATE "hris"."timesheet_submissions"
SET "source" = 'SPREADSHEET';

-- CreateTable: timesheet_entries
CREATE TABLE "hris"."timesheet_entries" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "work_date" DATE NOT NULL,
    "start_minute" INTEGER,
    "end_minute" INTEGER,
    "duration_minutes" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "project_tag" TEXT,
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "late_reason" TEXT,
    "submission_id" TEXT,
    "client_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "timesheet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable: timesheet_entry_attachments
CREATE TABLE "hris"."timesheet_entry_attachments" (
    "id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "type" "hris"."TimesheetAttachmentType" NOT NULL,
    "storage_key" TEXT,
    "url" TEXT,
    "file_name" TEXT,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "sha256" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timesheet_entry_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable: timesheet_review_events
CREATE TABLE "hris"."timesheet_review_events" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" "hris"."TimesheetEventAction" NOT NULL,
    "notes" TEXT,
    "day_notes" JSONB,
    "meta" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timesheet_review_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "timesheet_entries_employee_id_work_date_idx" ON "hris"."timesheet_entries"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "timesheet_entries_submission_id_idx" ON "hris"."timesheet_entries"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "timesheet_entries_employee_id_client_id_key" ON "hris"."timesheet_entries"("employee_id", "client_id");

-- CreateIndex
CREATE INDEX "timesheet_entry_attachments_entry_id_idx" ON "hris"."timesheet_entry_attachments"("entry_id");

-- CreateIndex
CREATE INDEX "timesheet_review_events_submission_id_created_at_idx" ON "hris"."timesheet_review_events"("submission_id", "created_at");

-- Partial Unique Index: Satu pengajuan aktif per pegawai per periode payroll (khusus source ENTRY)
CREATE UNIQUE INDEX "timesheet_submissions_one_active_per_period"
ON "hris"."timesheet_submissions" ("employee_id", "period_year", "period_month")
WHERE "source" = 'ENTRY'
  AND "status" IN ('PENDING', 'IN_REVIEW', 'REVISION_REQUESTED', 'APPROVED');

-- Check Constraints: Validasi dasar durasi & rentang menit entri
ALTER TABLE "hris"."timesheet_entries"
  ADD CONSTRAINT "timesheet_entries_duration_chk"
  CHECK ("duration_minutes" > 0 AND "duration_minutes" <= 1440);

ALTER TABLE "hris"."timesheet_entries"
  ADD CONSTRAINT "timesheet_entries_range_chk"
  CHECK (
    ("start_minute" IS NULL AND "end_minute" IS NULL)
    OR ("start_minute" >= 0 AND "end_minute" <= 1440 AND "end_minute" > "start_minute"
        AND "duration_minutes" = "end_minute" - "start_minute")
  );

-- AddForeignKey
ALTER TABLE "hris"."payslips" ADD CONSTRAINT "payslips_timesheet_submission_id_fkey" FOREIGN KEY ("timesheet_submission_id") REFERENCES "hris"."timesheet_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."timesheet_entries" ADD CONSTRAINT "timesheet_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hris"."employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."timesheet_entries" ADD CONSTRAINT "timesheet_entries_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "hris"."timesheet_submissions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."timesheet_entry_attachments" ADD CONSTRAINT "timesheet_entry_attachments_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "hris"."timesheet_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."timesheet_review_events" ADD CONSTRAINT "timesheet_review_events_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "hris"."timesheet_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
