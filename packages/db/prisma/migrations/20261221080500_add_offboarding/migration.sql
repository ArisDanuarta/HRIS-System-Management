-- CreateEnum
CREATE TYPE "hris"."OffboardingStatus" AS ENUM ('PENDING_MANAGER', 'PENDING_HR', 'IN_PROGRESS', 'PENDING_APPROVAL', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "hris"."OffboardingType" AS ENUM ('RESIGNATION', 'CONTRACT_END', 'RETIREMENT');

-- CreateEnum
CREATE TYPE "hris"."OffboardingTemplate" AS ENUM ('EMPLOYEE', 'CONSULTANT');

-- CreateEnum
CREATE TYPE "hris"."ApprovalMode" AS ENUM ('DELEGATED', 'HR_DIRECT');

-- CreateEnum
CREATE TYPE "hris"."ExitReason" AS ENUM ('A1_CAREER', 'A2_INCOME', 'B1_MANAGER', 'B2_JOB_TYPE', 'B3_POLICY', 'B4_LEADERSHIP', 'B5_ROTATION', 'B6_ENVIRONMENT', 'C1_EDUCATION', 'C2_FAMILY', 'C3_HEALTH', 'C4_HOMETOWN', 'C5_DISTANCE', 'D1_CONTRACT_END', 'D2_RETIREMENT');

-- CreateEnum
CREATE TYPE "hris"."HandoverStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'VERIFIED', 'REVISION');

-- CreateEnum
CREATE TYPE "hris"."ClearanceStatus" AS ENUM ('PENDING', 'DONE', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "hris"."ClearanceSource" AS ENUM ('ASSET', 'CREDENTIAL', 'ACCOUNT', 'MANUAL');

-- CreateEnum
CREATE TYPE "hris"."ClearanceResponsible" AS ENUM ('HR', 'IT');

-- CreateTable
CREATE TABLE "hris"."offboarding_cases" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "type" "hris"."OffboardingType" NOT NULL DEFAULT 'RESIGNATION',
    "template" "hris"."OffboardingTemplate" NOT NULL DEFAULT 'EMPLOYEE',
    "status" "hris"."OffboardingStatus" NOT NULL DEFAULT 'PENDING_MANAGER',
    "approver_manager_id" TEXT,
    "manager_skipped" BOOLEAN NOT NULL DEFAULT false,
    "manager_objection_note" TEXT,
    "approval_mode" "hris"."ApprovalMode",
    "final_approver_id" TEXT,
    "final_approved_by_id" TEXT,
    "final_approved_at" TIMESTAMPTZ(6),
    "final_approval_note" TEXT,
    "final_approval_notify_employee_id" TEXT,
    "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requested_last_date" DATE NOT NULL,
    "reason_note" TEXT NOT NULL,
    "has_service_bond" BOOLEAN NOT NULL DEFAULT false,
    "notice_waived_by_id" TEXT,
    "notice_waived_at" TIMESTAMPTZ(6),
    "notice_waiver_reason" TEXT,
    "feedback_learning" TEXT,
    "feedback_improvement" TEXT,
    "feedback_skipped_reason" TEXT,
    "feedback_skipped_by_id" TEXT,
    "feedback_skipped_at" TIMESTAMPTZ(6),
    "interview_skipped_reason" TEXT,
    "interview_skipped_by_id" TEXT,
    "interview_skipped_at" TIMESTAMPTZ(6),
    "handover_skipped_reason" TEXT,
    "handover_skipped_by_id" TEXT,
    "handover_skipped_at" TIMESTAMPTZ(6),
    "manager_decided_by_id" TEXT,
    "manager_decided_at" TIMESTAMPTZ(6),
    "hr_decided_by_id" TEXT,
    "hr_decided_at" TIMESTAMPTZ(6),
    "exit_applied_at" TIMESTAMPTZ(6),
    "attention_notified_at" TIMESTAMPTZ(6),
    "completed_by_id" TEXT,
    "completed_at" TIMESTAMPTZ(6),
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "offboarding_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."offboarding_handover_items" (
    "id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "project_leader" TEXT,
    "job_desc" TEXT NOT NULL,
    "output_detail" TEXT,
    "output_location" TEXT,
    "follow_up" TEXT,
    "receiver_id" TEXT,
    "status" "hris"."HandoverStatus" NOT NULL DEFAULT 'DRAFT',
    "review_note" TEXT,
    "verified_by_id" TEXT,
    "verified_at" TIMESTAMPTZ(6),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "offboarding_handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."offboarding_clearance_items" (
    "id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "source" "hris"."ClearanceSource" NOT NULL DEFAULT 'MANUAL',
    "responsible" "hris"."ClearanceResponsible" NOT NULL DEFAULT 'HR',
    "ref_id" TEXT,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "status" "hris"."ClearanceStatus" NOT NULL DEFAULT 'PENDING',
    "done_by_id" TEXT,
    "done_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "offboarding_clearance_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."offboarding_exit_interviews" (
    "id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "reason" "hris"."ExitReason",
    "explanation" TEXT,
    "suggestions" TEXT,
    "submitted_at" TIMESTAMPTZ(6),
    "scheduled_at" TIMESTAMPTZ(6),
    "interviewer_id" TEXT,
    "interviewer_note" TEXT,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "offboarding_exit_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."offboarding_documents" (
    "id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "sha256" TEXT,
    "uploaded_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offboarding_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."offboarding_events" (
    "id" TEXT NOT NULL,
    "case_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "from_status" "hris"."OffboardingStatus",
    "to_status" "hris"."OffboardingStatus",
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offboarding_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "offboarding_cases_employee_id_idx" ON "hris"."offboarding_cases"("employee_id");

-- CreateIndex
CREATE INDEX "offboarding_cases_status_idx" ON "hris"."offboarding_cases"("status");

-- CreateIndex
CREATE INDEX "offboarding_cases_approver_manager_id_status_idx" ON "hris"."offboarding_cases"("approver_manager_id", "status");

-- CreateIndex
CREATE INDEX "offboarding_cases_final_approver_id_status_idx" ON "hris"."offboarding_cases"("final_approver_id", "status");

-- CreateIndex
CREATE INDEX "offboarding_cases_status_requested_last_date_exit_applied_a_idx" ON "hris"."offboarding_cases"("status", "requested_last_date", "exit_applied_at");

-- CreateIndex
CREATE INDEX "offboarding_handover_items_case_id_idx" ON "hris"."offboarding_handover_items"("case_id");

-- CreateIndex
CREATE INDEX "offboarding_handover_items_receiver_id_idx" ON "hris"."offboarding_handover_items"("receiver_id");

-- CreateIndex
CREATE INDEX "offboarding_clearance_items_case_id_idx" ON "hris"."offboarding_clearance_items"("case_id");

-- CreateIndex
CREATE INDEX "offboarding_clearance_items_responsible_status_idx" ON "hris"."offboarding_clearance_items"("responsible", "status");

-- CreateIndex
CREATE UNIQUE INDEX "offboarding_exit_interviews_case_id_key" ON "hris"."offboarding_exit_interviews"("case_id");

-- CreateIndex
CREATE INDEX "offboarding_exit_interviews_interviewer_id_idx" ON "hris"."offboarding_exit_interviews"("interviewer_id");

-- CreateIndex
CREATE INDEX "offboarding_documents_case_id_idx" ON "hris"."offboarding_documents"("case_id");

-- CreateIndex
CREATE INDEX "offboarding_documents_file_key_idx" ON "hris"."offboarding_documents"("file_key");

-- CreateIndex
CREATE INDEX "offboarding_events_case_id_created_at_idx" ON "hris"."offboarding_events"("case_id", "created_at");

-- CreateIndex (Partial unique index: satu kasus aktif per karyawan)
CREATE UNIQUE INDEX "offboarding_one_active_case"
ON "hris"."offboarding_cases" ("employee_id")
WHERE "status" NOT IN ('COMPLETED', 'REJECTED', 'CANCELLED');

-- AddForeignKey
ALTER TABLE "hris"."offboarding_cases" ADD CONSTRAINT "offboarding_cases_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hris"."employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_cases" ADD CONSTRAINT "offboarding_cases_approver_manager_id_fkey" FOREIGN KEY ("approver_manager_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_cases" ADD CONSTRAINT "offboarding_cases_final_approver_id_fkey" FOREIGN KEY ("final_approver_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_handover_items" ADD CONSTRAINT "offboarding_handover_items_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hris"."offboarding_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_handover_items" ADD CONSTRAINT "offboarding_handover_items_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_clearance_items" ADD CONSTRAINT "offboarding_clearance_items_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hris"."offboarding_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_exit_interviews" ADD CONSTRAINT "offboarding_exit_interviews_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hris"."offboarding_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_exit_interviews" ADD CONSTRAINT "offboarding_exit_interviews_interviewer_id_fkey" FOREIGN KEY ("interviewer_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_documents" ADD CONSTRAINT "offboarding_documents_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hris"."offboarding_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."offboarding_events" ADD CONSTRAINT "offboarding_events_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "hris"."offboarding_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
