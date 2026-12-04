-- CreateTable
CREATE TABLE "hris"."employee_annual_tax_profiles" (
    "id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "initial_ptkp_status" "hris"."PtkpStatus" NOT NULL,
    "require_manual_tax_calc" BOOLEAN NOT NULL DEFAULT false,
    "manual_tax_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employee_annual_tax_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_annual_tax_profiles_year_idx" ON "hris"."employee_annual_tax_profiles"("year");

-- CreateIndex
CREATE UNIQUE INDEX "employee_annual_tax_profiles_employee_id_year_key" ON "hris"."employee_annual_tax_profiles"("employee_id", "year");

-- AddForeignKey
ALTER TABLE "hris"."employee_annual_tax_profiles" ADD CONSTRAINT "employee_annual_tax_profiles_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hris"."employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
