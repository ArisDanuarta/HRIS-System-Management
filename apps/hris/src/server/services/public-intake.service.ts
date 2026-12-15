import crypto from "node:crypto";
import { prisma, Prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { validateUploadedFileBuffer } from "../../lib/upload-validation";
import { extractPdfTextSafe } from "../../lib/pdf-text-extractor";
import { CANDIDATE_DOC_CATEGORIES, CandidateDocCategory } from "../../lib/talent-pool-constants";
import { normalizeJobFormSchema } from "../schemas/recruitment.schema";
import { buildPublicApplyValidator } from "../schemas/public-apply.schema";
import { getPublicConsentConfig } from "../queries/public-job.queries";
import {
  computeRetentionDate,
  computeYearsFromExperiences,
  parseDateOrNull,
} from "./talent-pool.service";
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

function mergeUniqueTags(existing: string[], incoming: string[], maxItems: number): string[] {
  const seen = new Set(existing.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const merged = existing.map((s) => s.trim()).filter(Boolean);
  for (const raw of incoming) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
    if (merged.length >= maxItems) break;
  }
  return merged;
}

function resolveIntakeCareerData(data: {
  currentTitle?: string | null;
  currentCompany?: string | null;
  yearsOfExperience?: number | null;
  skills?: string[];
  domains?: string[];
  workExperiences?: Array<{
    companyName: string;
    jobTitle: string;
    startDate?: string | null;
    endDate?: string | null;
    isCurrent?: boolean;
    description?: string | null;
  }>;
}) {
  const explicitExps = (data.workExperiences ?? []).filter(
    (w) => w.companyName.trim().length >= 2 && w.jobTitle.trim().length >= 2,
  );
  const cleanTitle = data.currentTitle?.trim() || null;
  const cleanCompany = data.currentCompany?.trim() || null;

  const experiencesToSave =
    explicitExps.length > 0
      ? explicitExps
      : cleanTitle && cleanCompany
        ? [
            {
              companyName: cleanCompany,
              jobTitle: cleanTitle,
              startDate: null,
              endDate: null,
              isCurrent: true,
              description: null,
            },
          ]
        : [];

  const primaryExp = explicitExps.find((e) => e.isCurrent) ?? explicitExps[0];
  const derivedCurrentTitle = cleanTitle || primaryExp?.jobTitle.trim() || null;
  const derivedCurrentCompany = cleanCompany || primaryExp?.companyName.trim() || null;
  const derivedYearsOfExperience =
    data.yearsOfExperience ?? computeYearsFromExperiences(experiencesToSave);

  return {
    experiencesToSave,
    derivedCurrentTitle,
    derivedCurrentCompany,
    derivedYearsOfExperience,
    cleanSkills: mergeUniqueTags([], data.skills ?? [], 20),
    cleanDomains: mergeUniqueTags([], data.domains ?? [], 15),
  };
}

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
      currentTitle: true,
      currentCompany: true,
      highestEducation: true,
      institution: true,
      major: true,
      graduationYear: true,
      yearsOfExperience: true,
      linkedinUrl: true,
      portfolioUrl: true,
      skills: true,
      domains: true,
      workExperiences: {
        select: { companyName: true, jobTitle: true },
      },
    },
  });

  const targetCandidateId = existingCandidate?.id ?? crypto.randomUUID();
  if (existingCandidate) {
    const existingAppPreCheck = await prisma.application.findUnique({
      where: {
        candidateId_jobOpeningId: {
          candidateId: existingCandidate.id,
          jobOpeningId: job.id,
        },
      },
      select: { id: true },
    });
    if (existingAppPreCheck) {
      return {
        ok: false as const,
        code: "VALIDATION_ERROR" as const,
        message:
          "Anda sudah pernah mengirimkan lamaran untuk posisi ini dengan alamat email tersebut. Hubungi tim rekrutmen PSPK apabila perlu memperbarui berkas.",
      };
    }
  }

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
    const career = resolveIntakeCareerData({
      currentTitle: parsed.data.currentTitle,
      currentCompany: parsed.data.currentCompany,
      yearsOfExperience: parsed.data.yearsOfExperience,
      skills: parsed.data.skills,
      domains: parsed.data.domains,
      workExperiences: parsed.data.workExperiences,
    });

    const answersPayload = {
      phone: parsed.data.phone || null,
      domicileCity: parsed.data.domicileCity || null,
      highestEducation: parsed.data.highestEducation || null,
      institution: parsed.data.institution || null,
      major: parsed.data.major || null,
      graduationYear: parsed.data.graduationYear ?? null,
      yearsOfExperience: career.derivedYearsOfExperience ?? null,
      currentTitle: career.derivedCurrentTitle,
      currentCompany: career.derivedCurrentCompany,
      skills: career.cleanSkills,
      domains: career.cleanDomains,
      workExperiences: career.experiencesToSave,
      linkedinUrl: parsed.data.linkedinUrl || null,
      portfolioUrl: parsed.data.portfolioUrl || null,
      salaryExpectation: parsed.data.salaryExpectation || null,
      availableStartDate: parsed.data.availableStartDate || null,
      customAnswers: parsed.data.customAnswers || {},
    };

    const txResult = await prisma.$transaction(async (tx) => {
      // Pastikan tidak ada lamaran ganda sebelum memodifikasi profil kandidat atau membuat Application
      const existingApp = await tx.application.findUnique({
        where: {
          candidateId_jobOpeningId: {
            candidateId: targetCandidateId,
            jobOpeningId: job.id,
          },
        },
        select: { id: true },
      });
      if (existingApp) {
        return { duplicate: true as const, applicationId: existingApp.id, skippedKeys: [] as string[] };
      }

      if (existingCandidate) {
        // Anti-overwrite identitas (nama/telepon/domisili/catatan HR),
        // namun tetap melengkapi field karir yang kosong & menggabungkan tag/riwayat baru.
        const effectiveRetention =
          existingCandidate.retentionUntil && existingCandidate.retentionUntil > nextRetentionUntil
            ? existingCandidate.retentionUntil
            : nextRetentionUntil;

        const existingSkills = existingCandidate.skills ?? [];
        const existingDomains = existingCandidate.domains ?? [];
        const mergedSkills = mergeUniqueTags(existingSkills, career.cleanSkills, 30);
        const mergedDomains = mergeUniqueTags(existingDomains, career.cleanDomains, 20);

        await tx.candidate.update({
          where: { id: existingCandidate.id },
          data: {
            lastApplicationAt: now,
            retentionUntil: effectiveRetention,
            ...(!existingCandidate.currentTitle && career.derivedCurrentTitle
              ? { currentTitle: career.derivedCurrentTitle }
              : {}),
            ...(!existingCandidate.currentCompany && career.derivedCurrentCompany
              ? { currentCompany: career.derivedCurrentCompany }
              : {}),
            ...(!existingCandidate.highestEducation && parsed.data.highestEducation
              ? { highestEducation: parsed.data.highestEducation }
              : {}),
            ...(!existingCandidate.institution && parsed.data.institution
              ? { institution: parsed.data.institution }
              : {}),
            ...(!existingCandidate.major && parsed.data.major
              ? { major: parsed.data.major }
              : {}),
            ...(existingCandidate.graduationYear === null && parsed.data.graduationYear
              ? { graduationYear: parsed.data.graduationYear }
              : {}),
            ...(existingCandidate.yearsOfExperience === null &&
            career.derivedYearsOfExperience !== null
              ? { yearsOfExperience: career.derivedYearsOfExperience }
              : {}),
            ...(!existingCandidate.linkedinUrl && parsed.data.linkedinUrl
              ? { linkedinUrl: parsed.data.linkedinUrl }
              : {}),
            ...(!existingCandidate.portfolioUrl && parsed.data.portfolioUrl
              ? { portfolioUrl: parsed.data.portfolioUrl }
              : {}),
            ...(mergedSkills.length > existingSkills.length ? { skills: mergedSkills } : {}),
            ...(mergedDomains.length > existingDomains.length ? { domains: mergedDomains } : {}),
            ...(existingCandidate.consentBasis === "LEGACY"
              ? {
                  consentBasis: "FORM",
                  consentGivenAt: now,
                  consentVersion: consentConfig.consentVersion,
                }
              : {}),
          },
        });

        const existingExpKeys = new Set(
          (existingCandidate.workExperiences ?? []).map(
            (w) => `${w.companyName.trim().toLowerCase()}|${w.jobTitle.trim().toLowerCase()}`,
          ),
        );
        const newExperiences = career.experiencesToSave.filter(
          (w) =>
            !existingExpKeys.has(
              `${w.companyName.trim().toLowerCase()}|${w.jobTitle.trim().toLowerCase()}`,
            ),
        );
        if (newExperiences.length > 0) {
          await tx.candidateWorkExperience.createMany({
            data: newExperiences.map((w) => ({
              candidateId: existingCandidate.id,
              companyName: w.companyName,
              jobTitle: w.jobTitle,
              startDate: parseDateOrNull(w.startDate),
              endDate: w.isCurrent ? null : parseDateOrNull(w.endDate),
              isCurrent: Boolean(w.isCurrent),
              description: w.description || null,
            })),
          });
        }
      } else {
        await tx.candidate.create({
          data: {
            id: targetCandidateId,
            fullName: parsed.data.fullName,
            email: normalizedEmail,
            phone: parsed.data.phone || null,
            currentTitle: career.derivedCurrentTitle,
            currentCompany: career.derivedCurrentCompany,
            domicileCity: parsed.data.domicileCity || null,
            highestEducation: parsed.data.highestEducation || null,
            institution: parsed.data.institution || null,
            major: parsed.data.major || null,
            graduationYear: parsed.data.graduationYear ?? null,
            yearsOfExperience: career.derivedYearsOfExperience,
            skills: career.cleanSkills,
            domains: career.cleanDomains,
            linkedinUrl: parsed.data.linkedinUrl || null,
            portfolioUrl: parsed.data.portfolioUrl || null,
            source: "Form Lamaran",
            availabilityStatus: "AVAILABLE",
            consentBasis: "FORM",
            consentGivenAt: now,
            consentVersion: consentConfig.consentVersion,
            lastApplicationAt: now,
            retentionUntil: nextRetentionUntil,
            workExperiences:
              career.experiencesToSave.length > 0
                ? {
                    create: career.experiencesToSave.map((w) => ({
                      companyName: w.companyName,
                      jobTitle: w.jobTitle,
                      startDate: parseDateOrNull(w.startDate),
                      endDate: w.isCurrent ? null : parseDateOrNull(w.endDate),
                      isCurrent: Boolean(w.isCurrent),
                      description: w.description || null,
                    })),
                  }
                : undefined,
          },
        });
      }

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
      const applicationId = createdApp.id;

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

      return { duplicate: false as const, applicationId, skippedKeys };
    });

    if (txResult.duplicate) {
      for (const uk of uploadedKeys) {
        await storage.delete(uk).catch(() => {});
      }
      return {
        ok: false as const,
        code: "VALIDATION_ERROR" as const,
        message:
          "Anda sudah pernah mengirimkan lamaran untuk posisi ini dengan alamat email tersebut. Hubungi tim rekrutmen PSPK apabila perlu memperbarui berkas.",
      };
    }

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
