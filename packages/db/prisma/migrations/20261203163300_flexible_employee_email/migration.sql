-- AlterTable
ALTER TABLE "hris"."employees"
ALTER COLUMN "work_email" DROP NOT NULL;

-- AlterTable
ALTER TABLE "hris"."email_broadcasts"
ADD COLUMN "additional_emails" TEXT[] DEFAULT ARRAY[]::TEXT[];
