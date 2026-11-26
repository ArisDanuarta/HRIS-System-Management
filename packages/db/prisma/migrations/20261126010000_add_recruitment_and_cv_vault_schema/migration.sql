-- CreateEnum
CREATE TYPE "hris"."JobOpeningStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "hris"."CandidateAvailability" AS ENUM ('AVAILABLE', 'SHORTLISTED', 'HIRED', 'NOT_AVAILABLE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "hris"."ConsentBasis" AS ENUM ('FORM', 'HR_ATTESTED', 'LEGACY');

-- CreateEnum
CREATE TYPE "hris"."ContactChannel" AS ENUM ('EMAIL', 'WHATSAPP', 'PHONE', 'OTHER');

-- CreateEnum
CREATE TYPE "hris"."ContactOutcome" AS ENUM ('INTERESTED', 'NOT_INTERESTED', 'NO_RESPONSE', 'FOLLOW_UP');

-- AlterEnum
ALTER TYPE "hris"."ApplicationStage" ADD VALUE IF NOT EXISTS 'WITHDRAWN';

-- AlterTable: applications
ALTER TABLE "hris"."applications"
ADD COLUMN IF NOT EXISTS "answers" JSONB,
ADD COLUMN IF NOT EXISTS "consent_given_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "consent_version" INTEGER,
ADD COLUMN IF NOT EXISTS "form_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS "internal_notes" TEXT,
ADD COLUMN IF NOT EXISTS "outcome_reason" TEXT,
ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "stage_changed_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "submitted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable: candidates
ALTER TABLE "hris"."candidates"
ADD COLUMN IF NOT EXISTS "availability_status" "hris"."CandidateAvailability" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN IF NOT EXISTS "consent_basis" "hris"."ConsentBasis" NOT NULL DEFAULT 'LEGACY',
ADD COLUMN IF NOT EXISTS "consent_given_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "consent_version" INTEGER,
ADD COLUMN IF NOT EXISTS "created_by_id" TEXT,
ADD COLUMN IF NOT EXISTS "current_company" TEXT,
ADD COLUMN IF NOT EXISTS "current_title" TEXT,
ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "do_not_contact" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "do_not_contact_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "domicile_city" TEXT,
ADD COLUMN IF NOT EXISTS "graduation_year" INTEGER,
ADD COLUMN IF NOT EXISTS "headline" TEXT,
ADD COLUMN IF NOT EXISTS "highest_education" "hris"."EducationLevel",
ADD COLUMN IF NOT EXISTS "institution" TEXT,
ADD COLUMN IF NOT EXISTS "last_application_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "last_contacted_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "linked_employee_id" TEXT,
ADD COLUMN IF NOT EXISTS "linkedin_url" TEXT,
ADD COLUMN IF NOT EXISTS "major" TEXT,
ADD COLUMN IF NOT EXISTS "notes" TEXT,
ADD COLUMN IF NOT EXISTS "portfolio_url" TEXT,
ADD COLUMN IF NOT EXISTS "retention_until" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN IF NOT EXISTS "years_of_experience" INTEGER;

-- AlterTable: employee_documents
ALTER TABLE "hris"."employee_documents"
ADD COLUMN IF NOT EXISTS "extracted_text" TEXT,
ADD COLUMN IF NOT EXISTS "sha256" TEXT;

-- AlterTable: job_openings (non-destructive status & slug migration)
ALTER TABLE "hris"."job_openings"
ADD COLUMN IF NOT EXISTS "closes_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "created_by_id" TEXT,
ADD COLUMN IF NOT EXISTS "employment_type" TEXT,
ADD COLUMN IF NOT EXISTS "form_schema" JSONB,
ADD COLUMN IF NOT EXISTS "form_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN IF NOT EXISTS "location" TEXT,
ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMPTZ(6),
ADD COLUMN IF NOT EXISTS "requirements" TEXT,
ADD COLUMN IF NOT EXISTS "slug" TEXT;

UPDATE "hris"."job_openings" SET "slug" = "id" WHERE "slug" IS NULL;
ALTER TABLE "hris"."job_openings" ALTER COLUMN "slug" SET NOT NULL;

ALTER TABLE "hris"."job_openings" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "hris"."job_openings" ALTER COLUMN "status" TYPE "hris"."JobOpeningStatus" USING (
  CASE
    WHEN upper("status"::text) IN ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED')
      THEN upper("status"::text)::"hris"."JobOpeningStatus"
    ELSE 'DRAFT'::"hris"."JobOpeningStatus"
  END
);
ALTER TABLE "hris"."job_openings" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- CreateTable: candidate_documents
CREATE TABLE "hris"."candidate_documents" (
    "id" TEXT NOT NULL,
    "candidate_id" TEXT NOT NULL,
    "application_id" TEXT,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "sha256" TEXT,
    "extracted_text" TEXT,
    "uploaded_by_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable: candidate_work_experiences
CREATE TABLE "hris"."candidate_work_experiences" (
    "id" TEXT NOT NULL,
    "candidate_id" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "job_title" TEXT NOT NULL,
    "start_date" DATE,
    "end_date" DATE,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "candidate_work_experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable: candidate_contact_logs
CREATE TABLE "hris"."candidate_contact_logs" (
    "id" TEXT NOT NULL,
    "candidate_id" TEXT NOT NULL,
    "channel" "hris"."ContactChannel" NOT NULL,
    "subject" TEXT,
    "summary" TEXT NOT NULL,
    "outcome" "hris"."ContactOutcome",
    "contacted_by_id" TEXT NOT NULL,
    "contacted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_contact_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "candidate_documents_candidate_id_idx" ON "hris"."candidate_documents"("candidate_id");
CREATE INDEX "candidate_documents_application_id_idx" ON "hris"."candidate_documents"("application_id");
CREATE INDEX "candidate_documents_category_idx" ON "hris"."candidate_documents"("category");
CREATE INDEX "candidate_work_experiences_candidate_id_idx" ON "hris"."candidate_work_experiences"("candidate_id");
CREATE INDEX "candidate_contact_logs_candidate_id_contacted_at_idx" ON "hris"."candidate_contact_logs"("candidate_id", "contacted_at");
CREATE INDEX "applications_job_opening_id_stage_submitted_at_idx" ON "hris"."applications"("job_opening_id", "stage", "submitted_at" DESC);
CREATE INDEX "applications_candidate_id_idx" ON "hris"."applications"("candidate_id");
CREATE UNIQUE INDEX "applications_candidate_id_job_opening_id_key" ON "hris"."applications"("candidate_id", "job_opening_id");
CREATE UNIQUE INDEX "candidates_linked_employee_id_key" ON "hris"."candidates"("linked_employee_id");
CREATE INDEX "candidates_availability_status_deleted_at_last_application__idx" ON "hris"."candidates"("availability_status", "deleted_at", "last_application_at" DESC);
CREATE INDEX "candidates_highest_education_idx" ON "hris"."candidates"("highest_education");
CREATE INDEX "candidates_full_name_idx" ON "hris"."candidates"("full_name");
CREATE INDEX "candidates_email_idx" ON "hris"."candidates"("email");
CREATE INDEX "candidates_retention_until_idx" ON "hris"."candidates"("retention_until");
CREATE UNIQUE INDEX "job_openings_slug_key" ON "hris"."job_openings"("slug");
CREATE INDEX "job_openings_status_slug_idx" ON "hris"."job_openings"("status", "slug");
CREATE INDEX "job_openings_department_id_idx" ON "hris"."job_openings"("department_id");

-- AddForeignKey
ALTER TABLE "hris"."job_openings" ADD CONSTRAINT "job_openings_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "hris"."departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "hris"."candidates" ADD CONSTRAINT "candidates_linked_employee_id_fkey" FOREIGN KEY ("linked_employee_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "hris"."candidate_documents" ADD CONSTRAINT "candidate_documents_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "hris"."candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "hris"."candidate_documents" ADD CONSTRAINT "candidate_documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "hris"."applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "hris"."candidate_work_experiences" ADD CONSTRAINT "candidate_work_experiences_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "hris"."candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "hris"."candidate_contact_logs" ADD CONSTRAINT "candidate_contact_logs_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "hris"."candidates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
