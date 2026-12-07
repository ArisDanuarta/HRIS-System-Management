-- AlterEnum
ALTER TYPE "hris"."SalaryCalcType" ADD VALUE IF NOT EXISTS 'DAILY_ATTENDANCE';

-- AlterTable
ALTER TABLE "hris"."payslips"
ADD COLUMN IF NOT EXISTS "effective_working_days" INTEGER,
ADD COLUMN IF NOT EXISTS "original_working_days" INTEGER,
ADD COLUMN IF NOT EXISTS "working_days_adjusted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "working_days_adjustment_note" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "hris"."grade_allowance_defaults" (
    "id" TEXT NOT NULL,
    "grade_id" TEXT NOT NULL,
    "salary_component_id" TEXT NOT NULL,
    "value_type" "hris"."SalaryValueType" NOT NULL DEFAULT 'AMOUNT',
    "default_amount" DECIMAL(15,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "grade_allowance_defaults_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "grade_allowance_defaults_grade_id_idx" ON "hris"."grade_allowance_defaults"("grade_id");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "grade_allowance_defaults_grade_id_salary_component_id_key" ON "hris"."grade_allowance_defaults"("grade_id", "salary_component_id");

-- AddForeignKey
ALTER TABLE "hris"."grade_allowance_defaults" ADD CONSTRAINT "grade_allowance_defaults_grade_id_fkey" FOREIGN KEY ("grade_id") REFERENCES "hris"."grades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."grade_allowance_defaults" ADD CONSTRAINT "grade_allowance_defaults_salary_component_id_fkey" FOREIGN KEY ("salary_component_id") REFERENCES "hris"."salary_components"("id") ON DELETE CASCADE ON UPDATE CASCADE;
