-- 1. Migrasi data cv_key lama (jika ada) ke candidate_documents
INSERT INTO "hris"."candidate_documents" (
  "id",
  "candidate_id",
  "category",
  "title",
  "file_name",
  "file_key",
  "file_size",
  "mime_type",
  "created_at"
)
SELECT
  gen_random_uuid()::text,
  c."id",
  'CV',
  'CV ' || c."full_name",
  split_part(c."cv_key", '/', array_length(string_to_array(c."cv_key", '/'), 1)),
  c."cv_key",
  0,
  'application/pdf',
  c."created_at"
FROM "hris"."candidates" c
WHERE c."cv_key" IS NOT NULL AND btrim(c."cv_key") <> '';

-- 2. Normalisasi email kandidat & pastikan consent_basis terisi LEGACY untuk data lama
UPDATE "hris"."candidates"
SET
  "email" = lower(btrim("email")),
  "consent_basis" = COALESCE("consent_basis", 'LEGACY'::"hris"."ConsentBasis");

-- 3. Hapus kolom cv_key lama setelah data dipindahkan
ALTER TABLE "hris"."candidates" DROP COLUMN IF EXISTS "cv_key";

-- 4. Aktifkan pg_trgm dan buat indeks performa pencarian & partial unique index
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE UNIQUE INDEX IF NOT EXISTS "candidates_email_active_uq"
  ON "hris"."candidates" (lower(btrim("email")))
  WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "candidates_full_name_trgm_idx"
  ON "hris"."candidates" USING GIN ("full_name" gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "candidates_headline_trgm_idx"
  ON "hris"."candidates" USING GIN (COALESCE("headline", '') gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "candidates_skills_gin_idx"
  ON "hris"."candidates" USING GIN ("skills");

CREATE INDEX IF NOT EXISTS "candidates_domains_gin_idx"
  ON "hris"."candidates" USING GIN ("domains");

CREATE INDEX IF NOT EXISTS "candidate_documents_extracted_text_fts_idx"
  ON "hris"."candidate_documents" USING GIN (to_tsvector('indonesian', COALESCE("extracted_text", '')));

CREATE INDEX IF NOT EXISTS "employee_documents_extracted_text_fts_idx"
  ON "hris"."employee_documents" USING GIN (to_tsvector('indonesian', COALESCE("extracted_text", '')));
