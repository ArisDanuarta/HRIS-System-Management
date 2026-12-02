-- CreateEnum
CREATE TYPE "hris"."SalaryComponentCategory" AS ENUM ('BASE', 'ALLOWANCE_FIXED', 'ALLOWANCE_NONFIXED', 'EMPLOYER_BENEFIT', 'EMPLOYEE_CONTRIBUTION', 'TAX', 'OTHER');

-- CreateEnum
CREATE TYPE "hris"."SalaryTaxTreatment" AS ENUM ('TAXABLE_CASH', 'TAXABLE_NATURA', 'NON_TAXABLE', 'PENSION_DEDUCTION');

-- CreateEnum
CREATE TYPE "hris"."SalaryValueType" AS ENUM ('AMOUNT', 'PERCENT');

-- CreateEnum
CREATE TYPE "hris"."StatutoryProgram" AS ENUM ('BPJS_KES', 'JHT', 'JP', 'JKK', 'JKM');

-- CreateEnum
CREATE TYPE "hris"."StatutoryParty" AS ENUM ('EMPLOYER', 'EMPLOYEE');

-- CreateEnum
CREATE TYPE "hris"."JkkRiskClass" AS ENUM ('VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- AlterTable
ALTER TABLE "hris"."employee_salary_components"
ADD COLUMN "note" TEXT,
ADD COLUMN "value_type" "hris"."SalaryValueType" NOT NULL DEFAULT 'AMOUNT';

-- AlterTable
ALTER TABLE "hris"."employees"
ADD COLUMN "grade_override_id" TEXT;

-- AlterTable
ALTER TABLE "hris"."employment_types"
ADD COLUMN "applies_bpjs" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "hris"."payroll_settings"
ADD COLUMN "bpjs_footnote_text" TEXT,
ADD COLUMN "jkk_risk_class" "hris"."JkkRiskClass" NOT NULL DEFAULT 'VERY_LOW',
ADD COLUMN "nett_tax_footnote_text" TEXT,
ADD COLUMN "show_bank_info" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "hris"."payslip_lines"
ADD COLUMN "code" TEXT,
ADD COLUMN "is_pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "section" "hris"."SalaryComponentType",
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN "tax_treatment" "hris"."SalaryTaxTreatment";

-- AlterTable
ALTER TABLE "hris"."payslips"
ADD COLUMN "cash_earnings_amount" DECIMAL(15, 2),
ADD COLUMN "snapshot" JSONB;

-- AlterTable
ALTER TABLE "hris"."positions"
ADD COLUMN "grade_id" TEXT;

-- AlterTable
ALTER TABLE "hris"."salary_components"
ADD COLUMN "category" "hris"."SalaryComponentCategory" NOT NULL DEFAULT 'OTHER',
ADD COLUMN "in_bpjs_base" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "is_system" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "slot_code" TEXT,
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN "tax_treatment" "hris"."SalaryTaxTreatment" NOT NULL DEFAULT 'TAXABLE_CASH';

-- CreateTable
CREATE TABLE "hris"."grades" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 0,
    "salary_min" DECIMAL(15, 2),
    "salary_mid" DECIMAL(15, 2),
    "salary_max" DECIMAL(15, 2),
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hris"."statutory_rates" (
    "id" TEXT NOT NULL,
    "program" "hris"."StatutoryProgram" NOT NULL,
    "party" "hris"."StatutoryParty" NOT NULL,
    "risk_class" "hris"."JkkRiskClass",
    "rate" DECIMAL(7, 5) NOT NULL,
    "wage_cap" DECIMAL(15, 2),
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "note" TEXT,
    "source_ref" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "statutory_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "grades_code_key" ON "hris"."grades"("code");

-- CreateIndex
CREATE INDEX "statutory_rates_program_party_effective_from_idx" ON "hris"."statutory_rates"("program", "party", "effective_from");

-- CreateIndex
CREATE INDEX "employees_grade_override_id_idx" ON "hris"."employees"("grade_override_id");

-- CreateIndex
CREATE INDEX "positions_grade_id_idx" ON "hris"."positions"("grade_id");

-- AddForeignKey
ALTER TABLE "hris"."positions" ADD CONSTRAINT "positions_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "hris"."grades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."employees" ADD CONSTRAINT "employees_grade_override_id_fkey" FOREIGN KEY ("grade_override_id") REFERENCES "hris"."grades"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill aman metadata tanpa mengubah nominal slip lama
UPDATE "hris"."payslip_lines"
SET "section" = "type"
WHERE "section" IS NULL;

-- Backfill value_type untuk override komponen berbasis persentase lama (nilai <= 100)
UPDATE "hris"."employee_salary_components" AS esc
SET "value_type" = 'PERCENT'
FROM "hris"."salary_components" AS sc
WHERE esc."component_id" = sc."id"
  AND sc."calc_type" = 'PERCENT_OF_BASE'
  AND esc."amount" <= 100;

-- Set default applies_bpjs untuk jenis kepegawaian non-reguler/freelance yang sudah ada
UPDATE "hris"."employment_types"
SET "applies_bpjs" = false
WHERE "code" IN ('PKWT_HOURLY', 'PART_TIME_PROJECT', 'INTERNSHIP');
