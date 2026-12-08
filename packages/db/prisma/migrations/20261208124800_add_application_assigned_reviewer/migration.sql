-- AlterTable
ALTER TABLE "hris"."applications" ADD COLUMN "assigned_reviewer_id" TEXT,
ADD COLUMN "assigned_reviewer_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "applications_assigned_reviewer_id_idx" ON "hris"."applications"("assigned_reviewer_id");

-- AddForeignKey
ALTER TABLE "hris"."applications" ADD CONSTRAINT "applications_assigned_reviewer_id_fkey" FOREIGN KEY ("assigned_reviewer_id") REFERENCES "hris"."employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
