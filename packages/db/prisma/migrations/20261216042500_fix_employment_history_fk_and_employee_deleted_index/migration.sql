-- DropForeignKey
ALTER TABLE "hris"."employment_histories" DROP CONSTRAINT "employment_histories_department_id_fkey";

-- DropForeignKey
ALTER TABLE "hris"."employment_histories" DROP CONSTRAINT "employment_histories_position_id_fkey";

-- CreateIndex
CREATE INDEX "employees_deleted_at_status_idx" ON "hris"."employees"("deleted_at", "status");

-- AddForeignKey
ALTER TABLE "hris"."employment_histories" ADD CONSTRAINT "employment_histories_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "hris"."positions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hris"."employment_histories" ADD CONSTRAINT "employment_histories_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "hris"."departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
