import crypto from "node:crypto";
import { prisma, Prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { validateUploadedFileBuffer } from "../../lib/upload-validation";
import { extractPdfTextSafe } from "../../lib/pdf-text-extractor";
import { CANDIDATE_DOC_CATEGORIES, CandidateDocCategory } from "../../lib/talent-pool-constants";
import { normalizeJobFormSchema } from "../schemas/recruitment.schema";
import { buildPublicApplyValidator } from "../schemas/public-apply.schema";
import { getPublicConsentConfig } from "../queries/public-job.queries";
import { computeRetentionDate } from "./talent-pool.service";
import { createNotificationForRole } from "./notification.service";

export interface PublicUploadedFileInput {
  category: string;
  title?: string;
  fileName: string;
  declaredMimeType: string;
  buffer: Buffer;
}

export interface SubmitPublicApplicationParams {
  slug: string;
  fields: Record<string, unknown>;
  files: PublicUploadedFileInput[];
  ip?: string;
  userAgent?: string;
}

export type SubmitPublicApplicationResult =
  | { ok: true; message: string }
  | {
      ok: false;
      code: "JOB_NOT_FOUND" | "JOB_CLOSED" | "VALIDATION_ERROR" | "FILE_ERROR";
      message: string;
    };

const IDENTICAL_PUBLIC_SUCCESS_MESSAGE =
  "Terima kasih sudah berminat bergabung dengan PSPK. Tim kami akan menghubungi Anda lewat email bila ada kelanjutan.";

/**
 * Service publik write-only untuk menerima lamaran dari `/lamar/[slug]`.
 * Dilarang keras memiliki fungsi baca daftar pelamar atau mengimpor query internal.
 */
export async function submitPublicApplication(
  params: SubmitPublicApplicationParams,
): Promise<SubmitPublicApplicationResult> {
  const cleanSlug = params.slug.trim().toLowerCase();
  if (!cleanSlug) {
    return {
      ok: false,
      code: "JOB_NOT_FOUND",
      message: "Halaman ini tidak ditemukan. Periksa kembali link yang Anda terima.",
    };
  }

  const job = await prisma.jobOpening.findUnique({
    where: { slug: cleanSlug },
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      closesAt: true,
      formSchema: true,
      formVersion: true,
    },
  });

  if (!job) {
    return {
      ok: false,
      code: "JOB_NOT_FOUND",
      message: "Halaman ini tidak ditemukan. Periksa kembali link yang Anda terima.",
    };
  }

  const now = new Date();
  const isExpired = job.closesAt ? new Date(job.closesAt).getTime() < now.getTime() : false;
  if (job.status !== "OPEN" || isExpired) {
    return {
      ok: false,
      code: "JOB_CLOSED",
      message: "Lowongan ini sudah ditutup. Terima kasih sudah berminat bergabung dengan PSPK.",
    };
  }

  const formSchema = normalizeJobFormSchema(job.formSchema);
  const validator = buildPublicApplyValidator(formSchema);
  const parsed = validator.safeParse(params.fields);

  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message:
        parsed.error.issues[0]?.message ||
        "Lengkapi kolom bertanda bintang untuk melanjutkan.",
    };
  }

  // Validasi jumlah berkas dan isi magic bytes
  if (params.files.length > formSchema.documents.maxFilesCount) {
    return {
      ok: false,
      code: "FILE_ERROR",
      message: `Maksimal ${formSchema.documents.maxFilesCount} berkas per lamaran.`,
    };
  }

  const maxBytes = formSchema.documents.maxFileSizeMb * 1024 * 1024;
  const validatedFiles: Array<{
    category: CandidateDocCategory;
    title: string;
    fileName: string;
    extension: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    buffer: Buffer;
    extractedText: string | null;
  }> = [];

  for (const rawFile of params.files) {
    const check = validateUploadedFileBuffer({
      fileName: rawFile.fileName,
      declaredMimeType: rawFile.declaredMimeType,
      buffer: rawFile.buffer,
      maxSizeBytes: maxBytes,
    });
    if (!check.ok) {
      return {
        ok: false,
        code: "FILE_ERROR",
        message: check.message,
      };
    }

    const cat: CandidateDocCategory = (CANDIDATE_DOC_CATEGORIES as readonly string[]).includes(
      rawFile.category,
    )
      ? (rawFile.category as CandidateDocCategory)
      : "OTHER";

    const sha256 = crypto.createHash("sha256").update(rawFile.buffer).digest("hex");
    const extractedText = await extractPdfTextSafe(rawFile.buffer, check.data.mimeType);

    validatedFiles.push({
      category: cat,
      title:
        (rawFile.title || "").trim() ||
        check.data.safeFileName.replace(/\.[^/.]+$/, "") ||
        cat,
      fileName: check.data.safeFileName,
      extension: check.data.extension,
      mimeType: check.data.mimeType,
      sizeBytes: check.data.sizeBytes,
      sha256,
      buffer: rawFile.buffer,
      extractedText,
    });
  }

  // Pastikan seluruh kategori wajib (minimal CV) terlampir
  for (const reqCat of formSchema.documents.requiredCategories) {
    if (!validatedFiles.some((f) => f.category === reqCat)) {
      return {
        ok: false,
        code: "FILE_ERROR",
        message:
          reqCat === "CV"
            ? "Berkas CV wajib dilampirkan sebelum mengirim lamaran."
            : `Berkas kategori ${reqCat} wajib dilampirkan.`,
      };
    }
  }

  const consentConfig = await getPublicConsentConfig();
  const normalizedEmail = parsed.data.email;

  // Tentukan target candidateId tanpa membocorkan status ke pemanggil
  const existingCandidate = await prisma.candidate.findFirst({
    where: {
      email: { equals: normalizedEmail, mode: "insensitive" },
      deletedAt: null,
    },
    select: {
      id: true,
      consentBasis: true,
      retentionUntil: true,
    },
  });

  const targetCandidateId = existingCandidate?.id ?? crypto.randomUUID();
  const storage = getStorageProvider();
  const uploadedKeys: string[] = [];

  try {
    const fileRecordsToCreate: Array<{
      category: CandidateDocCategory;
      title: string;
      fileName: string;
      fileKey: string;
      fileSize: number;
      mimeType: string;
      sha256: string;
      extractedText: string | null;
    }> = [];

    for (const vf of validatedFiles) {
      const fileKey = `candidates/${targetCandidateId}/${vf.category.toLowerCase()}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${vf.extension}`;
      await storage.put(fileKey, vf.buffer, { contentType: vf.mimeType });
      uploadedKeys.push(fileKey);

      fileRecordsToCreate.push({
        category: vf.category,
        title: vf.title,
        fileName: vf.fileName,
        fileKey,
        fileSize: vf.sizeBytes,
        mimeType: vf.mimeType,
        sha256: vf.sha256,
        extractedText: vf.extractedText,
      });
    }

    const nextRetentionUntil = computeRetentionDate(consentConfig.retentionYears, now);
    const answersPayload = {
      phone: parsed.data.phone || null,
      domicileCity: parsed.data.domicileCity || null,
      highestEducation: parsed.data.highestEducation || null,
      institution: parsed.data.institution || null,
      major: parsed.data.major || null,
      graduationYear: parsed.data.graduationYear ?? null,
      yearsOfExperience: parsed.data.yearsOfExperience ?? null,
      currentTitle: parsed.data.currentTitle || null,
      currentCompany: parsed.data.currentCompany || null,
      linkedinUrl: parsed.data.linkedinUrl || null,
      portfolioUrl: parsed.data.portfolioUrl || null,
      salaryExpectation: parsed.data.salaryExpectation || null,
      availableStartDate: parsed.data.availableStartDate || null,
      customAnswers: parsed.data.customAnswers || {},
    };

    const txResult = await prisma.$transaction(async (tx) => {
      if (existingCandidate) {
        // Anti-overwrite: jangan menimpa kolom profil Candidate yang sudah ada!
        const effectiveRetention =
          existingCandidate.retentionUntil && existingCandidate.retentionUntil > nextRetentionUntil
            ? existingCandidate.retentionUntil
            : nextRetentionUntil;

        await tx.candidate.update({
          where: { id: existingCandidate.id },
          data: {
            lastApplicationAt: now,
            retentionUntil: effectiveRetention,
            ...(existingCandidate.consentBasis === "LEGACY"
              ? {
                  consentBasis: "FORM",
                  consentGivenAt: now,
                  consentVersion: consentConfig.consentVersion,
                }
              : {}),
          },
        });
      } else {
        await tx.candidate.create({
          data: {
            id: targetCandidateId,
            fullName: parsed.data.fullName,
            email: normalizedEmail,
            phone: parsed.data.phone || null,
            currentTitle: parsed.data.currentTitle || null,
            currentCompany: parsed.data.currentCompany || null,
            domicileCity: parsed.data.domicileCity || null,
            highestEducation: parsed.data.highestEducation || null,
            institution: parsed.data.institution || null,
            major: parsed.data.major || null,
            graduationYear: parsed.data.graduationYear ?? null,
            yearsOfExperience: parsed.data.yearsOfExperience ?? null,
            linkedinUrl: parsed.data.linkedinUrl || null,
            portfolioUrl: parsed.data.portfolioUrl || null,
            source: "Form Lamaran",
            availabilityStatus: "AVAILABLE",
            consentBasis: "FORM",
            consentGivenAt: now,
            consentVersion: consentConfig.consentVersion,
            lastApplicationAt: now,
            retentionUntil: nextRetentionUntil,
          },
        });
      }

      // Dedupe lamaran ke lowongan yang sama: tautkan ke Application yang ada
      const existingApp = await tx.application.findUnique({
        where: {
          candidateId_jobOpeningId: {
            candidateId: targetCandidateId,
            jobOpeningId: job.id,
          },
        },
        select: { id: true },
      });

      let applicationId: string;
      if (existingApp) {
        const updatedApp = await tx.application.update({
          where: { id: existingApp.id },
          data: {
            answers: answersPayload as unknown as Prisma.InputJsonValue,
            formVersion: job.formVersion,
            submittedAt: now,
            readAt: null,
            consentGivenAt: now,
            consentVersion: consentConfig.consentVersion,
          },
          select: { id: true },
        });
        applicationId = updatedApp.id;
      } else {
        const createdApp = await tx.application.create({
          data: {
            jobOpeningId: job.id,
            candidateId: targetCandidateId,
            stage: "APPLIED",
            stageChangedAt: now,
            answers: answersPayload as unknown as Prisma.InputJsonValue,
            formVersion: job.formVersion,
            submittedAt: now,
            consentGivenAt: now,
            consentVersion: consentConfig.consentVersion,
          },
          select: { id: true },
        });
        applicationId = createdApp.id;
      }

      // Simpan dokumen dengan dedupe sha256 per kandidat
      const skippedKeys: string[] = [];
      for (const f of fileRecordsToCreate) {
        const dupDoc = await tx.candidateDocument.findFirst({
          where: { candidateId: targetCandidateId, sha256: f.sha256 },
          select: { id: true },
        });
        if (dupDoc) {
          skippedKeys.push(f.fileKey);
          continue;
        }
        await tx.candidateDocument.create({
          data: {
            candidateId: targetCandidateId,
            applicationId,
            category: f.category,
            title: f.title,
            fileName: f.fileName,
            fileKey: f.fileKey,
            fileSize: f.fileSize,
            mimeType: f.mimeType,
            sha256: f.sha256,
            extractedText: f.extractedText,
            uploadedById: null,
          },
        });
      }

      return { applicationId, skippedKeys };
    });

    // Bersihkan berkas duplikat sha256 yang tidak disimpan di DB
    for (const sk of txResult.skippedKeys) {
      await storage.delete(sk).catch(() => {});
    }

    await writeAudit({
      actorUserId: null,
      actorEmail: "public-intake@pspk.id",
      app: "hris",
      action: "PUBLIC_APPLICATION_SUBMIT",
      entityType: "Application",
      entityId: txResult.applicationId,
      after: {
        jobOpeningId: job.id,
        candidateId: targetCandidateId,
        fileCount: validatedFiles.length,
      },
      ip: params.ip,
      userAgent: params.userAgent,
    });

    // Notifikasi in-app ke HR (non-blocking)
    await createNotificationForRole("admin_hr", {
      title: `Lamaran Baru: ${job.title}`,
      message: `${parsed.data.fullName} mengirimkan lamaran untuk posisi ${job.title}.`,
      type: "INFO",
      category: "SYSTEM",
      link: "/rekrutmen?tab=pelamar",
    }).catch((err) => {
      console.warn("Gagal membuat notifikasi HR untuk lamaran baru:", err);
    });

    return {
      ok: true,
      message: IDENTICAL_PUBLIC_SUCCESS_MESSAGE,
    };
  } catch (err) {
    // Hapus seluruh berkas yang terlanjur disimpan bila transaksi DB gagal
    for (const key of uploadedKeys) {
      await storage.delete(key).catch(() => {});
    }
    throw err;
  }
}
