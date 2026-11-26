import crypto from "node:crypto";
import { prisma } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { extractPdfTextSafe } from "../src/lib/pdf-text-extractor";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../src/lib/talent-pool-constants";

/**
 * Skrip idempoten untuk mengisi sha256 dan extractedText pada berkas EmployeeDocument
 * dan CandidateDocument yang belum terindeks.
 *
 * Cara jalan:
 * pnpm --filter @pspk/hris exec dotenv -e ../../.env -- tsx scripts/backfill-doc-text.ts
 */
async function backfillDocuments() {
  const storage = getStorageProvider();
  const BATCH_SIZE = 25;

  let updatedEmpDocs = 0;
  let skippedEmpDocs = 0;

  const empDocs = await prisma.employeeDocument.findMany({
    where: {
      category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
      OR: [{ sha256: null }, { extractedText: null }],
    },
    select: {
      id: true,
      fileKey: true,
      mimeType: true,
      sha256: true,
      extractedText: true,
    },
    take: 500,
  });

  for (let i = 0; i < empDocs.length; i += BATCH_SIZE) {
    const chunk = empDocs.slice(i, i + BATCH_SIZE);
    for (const doc of chunk) {
      try {
        const exists = await storage.exists(doc.fileKey);
        if (!exists) {
          skippedEmpDocs++;
          continue;
        }
        const buffer = await storage.getBuffer(doc.fileKey);
        const sha256 = doc.sha256 ?? crypto.createHash("sha256").update(buffer).digest("hex");
        const extractedText =
          doc.extractedText !== null
            ? doc.extractedText
            : await extractPdfTextSafe(buffer, doc.mimeType);

        await prisma.employeeDocument.update({
          where: { id: doc.id },
          data: {
            sha256,
            extractedText,
          },
        });
        updatedEmpDocs++;
      } catch (err) {
        console.warn(`Gagal backfill employeeDocument ${doc.id}:`, err);
        skippedEmpDocs++;
      }
    }
  }

  let updatedCandDocs = 0;
  let skippedCandDocs = 0;

  const candDocs = await prisma.candidateDocument.findMany({
    where: {
      OR: [{ sha256: null }, { extractedText: null }],
    },
    select: {
      id: true,
      fileKey: true,
      mimeType: true,
      sha256: true,
      extractedText: true,
    },
    take: 500,
  });

  for (let i = 0; i < candDocs.length; i += BATCH_SIZE) {
    const chunk = candDocs.slice(i, i + BATCH_SIZE);
    for (const doc of chunk) {
      try {
        const exists = await storage.exists(doc.fileKey);
        if (!exists) {
          skippedCandDocs++;
          continue;
        }
        const buffer = await storage.getBuffer(doc.fileKey);
        const sha256 = doc.sha256 ?? crypto.createHash("sha256").update(buffer).digest("hex");
        const extractedText =
          doc.extractedText !== null
            ? doc.extractedText
            : await extractPdfTextSafe(buffer, doc.mimeType);

        await prisma.candidateDocument.update({
          where: { id: doc.id },
          data: {
            sha256,
            extractedText,
          },
        });
        updatedCandDocs++;
      } catch (err) {
        console.warn(`Gagal backfill candidateDocument ${doc.id}:`, err);
        skippedCandDocs++;
      }
    }
  }

  console.log(
    `Backfill selesai: EmployeeDocument (${updatedEmpDocs} diperbarui, ${skippedEmpDocs} dilewati), CandidateDocument (${updatedCandDocs} diperbarui, ${skippedCandDocs} dilewati).`,
  );
  await prisma.$disconnect();
}

backfillDocuments().catch((err) => {
  console.error("Backfill error:", err);
  process.exit(1);
});
