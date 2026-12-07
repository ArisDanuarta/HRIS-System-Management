import crypto from "node:crypto";
import { prisma, writeAudit, ConsentBasis, CandidateAvailability } from "@pspk/db";
import { assertCan, AuthContext } from "@pspk/rbac";
import { getStorageProvider } from "@pspk/storage";
import {
  DEFAULT_RETENTION_YEARS,
  MAX_BULK_EMAIL_RECIPIENTS,
  CandidateDocCategory,
} from "../../lib/talent-pool-constants";
import { validateUploadedFileBuffer } from "../../lib/upload-validation";
import { extractPdfTextSafe } from "../../lib/pdf-text-extractor";
import { sendTalentOutreachEmail } from "./email.service";
import {
  CreateCandidateInput,
  UpdateCandidateInput,
  candidateDocumentMetaSchema,
  createContactLogSchema,
  sendCandidateEmailSchema,
  bulkEmailCandidatesSchema,
  toggleDoNotContactSchema,
  addWorkExperienceSchema,
} from "../schemas/talent-pool.schema";

export interface TalentActorInfo {
  userId: string;
  userEmail: string;
  userName: string;
  ip?: string;
  userAgent?: string;
}

export function normalizeCandidateEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function computeRetentionDate(years: number, fromDate = new Date()): Date {
  const result = new Date(fromDate);
  result.setFullYear(result.getFullYear() + Math.max(1, Math.min(10, years)));
  return result;
}

export async function getConfiguredRetentionYears(): Promise<number> {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "recruitment.retention_years" },
      select: { value: true },
    });
    const parsed = setting ? parseInt(setting.value, 10) : NaN;
    return !Number.isNaN(parsed) && parsed >= 1 && parsed <= 10
      ? parsed
      : DEFAULT_RETENTION_YEARS;
  } catch {
    return DEFAULT_RETENTION_YEARS;
  }
}

export function parseDateOrNull(raw?: string | null): Date | null {
  if (!raw || raw.trim() === "") return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function computeYearsFromExperiences(
  exps: Array<{ startDate?: string | null; endDate?: string | null; isCurrent?: boolean }>,
): number | null {
  if (exps.length === 0) return null;
  const now = new Date();
  let totalDays = 0;
  let hasAnyStart = false;

  for (const exp of exps) {
    const start = parseDateOrNull(exp.startDate);
    if (!start) continue;
    hasAnyStart = true;
    const end = exp.isCurrent ? now : parseDateOrNull(exp.endDate) || now;
    if (end > start) {
      totalDays += Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    }
  }

  return hasAnyStart ? Math.floor(totalDays / 365) : null;
}

export async function createCandidateProfile(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  input: CreateCandidateInput,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const normalizedEmail = normalizeCandidateEmail(input.email);

  // Cek apakah email sudah ada di CV Vault (hanya pelamar aktif/belum dihapus permanen)
  const existing = await prisma.candidate.findFirst({
    where: {
      email: { equals: normalizedEmail, mode: "insensitive" },
      deletedAt: null,
    },
    select: { id: true, fullName: true },
  });

  if (existing) {
    throw new Error(
      "Pelamar dengan email ini sudah ada di Arsip CV. Buka profilnya untuk menambahkan berkas baru.",
    );
  }

  const retentionYears = await getConfiguredRetentionYears();
  const now = new Date();
  const retentionUntil = computeRetentionDate(retentionYears, now);
  const consentBasis: ConsentBasis = input.consentAttested ? "HR_ATTESTED" : "LEGACY";
  const computedYears =
    input.yearsOfExperience ?? computeYearsFromExperiences(input.workExperiences ?? []);

  const created = await prisma.candidate.create({
    data: {
      fullName: input.fullName,
      email: normalizedEmail,
      phone: input.phone || null,
      headline: input.headline || null,
      currentTitle: input.currentTitle || null,
      currentCompany: input.currentCompany || null,
      domicileCity: input.domicileCity || null,
      highestEducation: input.highestEducation || null,
      institution: input.institution || null,
      major: input.major || null,
      graduationYear: input.graduationYear ?? null,
      yearsOfExperience: computedYears,
      skills: input.skills,
      domains: input.domains,
      source: input.source || "Input Manual HR",
      linkedinUrl: input.linkedinUrl || null,
      portfolioUrl: input.portfolioUrl || null,
      availabilityStatus: input.availabilityStatus,
      notes: input.notes || null,
      consentBasis,
      consentGivenAt: input.consentAttested ? now : null,
      consentVersion: input.consentAttested ? 1 : null,
      retentionUntil,
      createdById: actor.userId,
      workExperiences:
        input.workExperiences && input.workExperiences.length > 0
          ? {
              create: input.workExperiences.map((w) => ({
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

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "CREATE",
    entityType: "Candidate",
    entityId: created.id,
    after: {
      id: created.id,
      availabilityStatus: created.availabilityStatus,
      consentBasis: created.consentBasis,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return created;
}

export async function updateCandidateProfile(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  input: UpdateCandidateInput,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const existing = await prisma.candidate.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  let nextEmail = existing.email;
  if (input.email) {
    nextEmail = normalizeCandidateEmail(input.email);
    if (nextEmail !== existing.email) {
      const conflict = await prisma.candidate.findFirst({
        where: {
          id: { not: existing.id },
          email: { equals: nextEmail, mode: "insensitive" },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (conflict) {
        throw new Error("Email tersebut sudah terdaftar pada profil pelamar lain.");
      }
    }
  }

  const now = new Date();
  const updated = await prisma.candidate.update({
    where: { id: existing.id },
    data: {
      fullName: input.fullName ?? existing.fullName,
      email: nextEmail,
      phone: input.phone !== undefined ? input.phone : existing.phone,
      headline: input.headline !== undefined ? input.headline : existing.headline,
      currentTitle: input.currentTitle !== undefined ? input.currentTitle : existing.currentTitle,
      currentCompany:
        input.currentCompany !== undefined ? input.currentCompany : existing.currentCompany,
      domicileCity: input.domicileCity !== undefined ? input.domicileCity : existing.domicileCity,
      highestEducation:
        input.highestEducation !== undefined ? input.highestEducation : existing.highestEducation,
      institution: input.institution !== undefined ? input.institution : existing.institution,
      major: input.major !== undefined ? input.major : existing.major,
      graduationYear:
        input.graduationYear !== undefined ? input.graduationYear : existing.graduationYear,
      yearsOfExperience:
        input.yearsOfExperience !== undefined
          ? input.yearsOfExperience
          : existing.yearsOfExperience,
      skills: input.skills !== undefined ? input.skills : existing.skills,
      domains: input.domains !== undefined ? input.domains : existing.domains,
      source: input.source !== undefined ? input.source : existing.source,
      linkedinUrl: input.linkedinUrl !== undefined ? input.linkedinUrl || null : existing.linkedinUrl,
      portfolioUrl:
        input.portfolioUrl !== undefined ? input.portfolioUrl || null : existing.portfolioUrl,
      availabilityStatus: input.availabilityStatus ?? existing.availabilityStatus,
      notes: input.notes !== undefined ? input.notes : existing.notes,
      ...(input.consentAttested === true && existing.consentBasis === "LEGACY"
        ? {
            consentBasis: "HR_ATTESTED",
            consentGivenAt: now,
            consentVersion: 1,
          }
        : {}),
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE",
    entityType: "Candidate",
    entityId: updated.id,
    before: { availabilityStatus: existing.availabilityStatus },
    after: { availabilityStatus: updated.availabilityStatus },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return updated;
}

export async function uploadCandidateDocumentService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  params: {
    candidateId: string;
    category: CandidateDocCategory;
    title: string;
    fileName: string;
    declaredMimeType: string;
    buffer: Buffer;
    applicationId?: string | null;
  },
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const meta = candidateDocumentMetaSchema.parse({
    candidateId: params.candidateId,
    category: params.category,
    title: params.title,
  });

  const candidate = await prisma.candidate.findFirst({
    where: { id: meta.candidateId, deletedAt: null },
    select: { id: true },
  });
  if (!candidate) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  const validation = validateUploadedFileBuffer({
    fileName: params.fileName,
    declaredMimeType: params.declaredMimeType,
    buffer: params.buffer,
  });
  if (!validation.ok) {
    throw new Error(validation.message);
  }

  const sha256 = crypto.createHash("sha256").update(params.buffer).digest("hex");

  // Dedupe sha256 per pelamar
  const duplicate = await prisma.candidateDocument.findFirst({
    where: { candidateId: candidate.id, sha256 },
    select: { id: true },
  });
  if (duplicate) {
    throw new Error("Berkas ini sudah pernah diunggah untuk pelamar yang sama.");
  }

  const fileKey = `candidates/${candidate.id}/${meta.category.toLowerCase()}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${validation.data.extension}`;
  const storage = getStorageProvider();
  await storage.put(fileKey, params.buffer, { contentType: validation.data.mimeType });

  const extractedText = await extractPdfTextSafe(params.buffer, validation.data.mimeType);

  let doc;
  try {
    doc = await prisma.candidateDocument.create({
      data: {
        candidateId: candidate.id,
        applicationId: params.applicationId || null,
        category: meta.category,
        title: meta.title,
        fileName: validation.data.safeFileName,
        fileKey,
        fileSize: validation.data.sizeBytes,
        mimeType: validation.data.mimeType,
        sha256,
        extractedText,
        uploadedById: actor.userId,
      },
    });
  } catch (dbErr) {
    await storage.delete(fileKey).catch(() => {});
    throw dbErr;
  }

  await prisma.candidate.update({
    where: { id: candidate.id },
    data: { updatedAt: new Date() },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPLOAD_DOCUMENT",
    entityType: "CandidateDocument",
    entityId: doc.id,
    after: {
      candidateId: candidate.id,
      category: doc.category,
      sizeBytes: doc.fileSize,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return doc;
}

export async function deleteCandidateDocumentService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  documentId: string,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const doc = await prisma.candidateDocument.findUnique({
    where: { id: documentId },
    select: { id: true, candidateId: true, fileKey: true, category: true },
  });

  if (!doc) {
    throw new Error("Berkas tidak ditemukan atau sudah dihapus.");
  }

  const storage = getStorageProvider();
  await storage.delete(doc.fileKey).catch((err) => {
    console.warn("Peringatan hapus file storage kandidat:", err);
  });

  await prisma.candidateDocument.delete({ where: { id: doc.id } });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "DELETE_DOCUMENT",
    entityType: "CandidateDocument",
    entityId: doc.id,
    before: { candidateId: doc.candidateId, category: doc.category },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { candidateId: doc.candidateId };
}

export async function addCandidateWorkExperienceService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  rawInput: unknown,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");
  const input = addWorkExperienceSchema.parse(rawInput);

  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, deletedAt: null },
    select: { id: true },
  });
  if (!candidate) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  const created = await prisma.candidateWorkExperience.create({
    data: {
      candidateId: candidate.id,
      companyName: input.companyName,
      jobTitle: input.jobTitle,
      startDate: parseDateOrNull(input.startDate),
      endDate: input.isCurrent ? null : parseDateOrNull(input.endDate),
      isCurrent: Boolean(input.isCurrent),
      description: input.description || null,
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "CREATE",
    entityType: "CandidateWorkExperience",
    entityId: created.id,
    after: { candidateId: candidate.id },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return created;
}

export async function deleteCandidateWorkExperienceService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  workExperienceId: string,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const existing = await prisma.candidateWorkExperience.findUnique({
    where: { id: workExperienceId },
    select: { id: true, candidateId: true },
  });
  if (!existing) {
    throw new Error("Riwayat kerja tidak ditemukan.");
  }

  await prisma.candidateWorkExperience.delete({ where: { id: existing.id } });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "DELETE",
    entityType: "CandidateWorkExperience",
    entityId: existing.id,
    before: { candidateId: existing.candidateId },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { candidateId: existing.candidateId };
}

export async function logCandidateContactService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  rawInput: unknown,
) {
  assertCan(authCtx, "hris.talent_pool.contact:all");
  const input = createContactLogSchema.parse(rawInput);

  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, deletedAt: null },
    select: { id: true },
  });
  if (!candidate) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  const now = new Date();
  const log = await prisma.$transaction(async (tx) => {
    const createdLog = await tx.candidateContactLog.create({
      data: {
        candidateId: candidate.id,
        channel: input.channel,
        subject: input.subject || null,
        summary: input.summary,
        outcome: input.outcome || null,
        contactedById: actor.userId,
        contactedAt: now,
      },
    });
    await tx.candidate.update({
      where: { id: candidate.id },
      data: { lastContactedAt: now },
    });
    return createdLog;
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "CONTACT_CANDIDATE",
    entityType: "CandidateContactLog",
    entityId: log.id,
    after: { candidateId: candidate.id, channel: log.channel, outcome: log.outcome },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return log;
}

export async function toggleCandidateDoNotContactService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  rawInput: unknown,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");
  const input = toggleDoNotContactSchema.parse(rawInput);

  if (!input.doNotContact && (!input.reason || input.reason.trim().length < 3)) {
    throw new Error(
      "Alasan wajib diisi (minimal 3 karakter) ketika mencabut penanda tidak untuk dihubungi.",
    );
  }

  const existing = await prisma.candidate.findFirst({
    where: { id: input.candidateId, deletedAt: null },
    select: { id: true, doNotContact: true },
  });
  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  const now = new Date();
  await prisma.candidate.update({
    where: { id: existing.id },
    data: {
      doNotContact: input.doNotContact,
      doNotContactAt: input.doNotContact ? now : null,
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE_DO_NOT_CONTACT",
    entityType: "Candidate",
    entityId: existing.id,
    before: { doNotContact: existing.doNotContact },
    after: { doNotContact: input.doNotContact, hasReason: Boolean(input.reason) },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
}

export async function sendSingleCandidateEmailService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  rawInput: unknown,
) {
  assertCan(authCtx, "hris.talent_pool.contact:all");
  const input = sendCandidateEmailSchema.parse(rawInput);

  const candidate = await prisma.candidate.findFirst({
    where: { id: input.candidateId, deletedAt: null },
    select: { id: true, fullName: true, email: true, doNotContact: true },
  });
  if (!candidate) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  if (candidate.doNotContact) {
    throw new Error(
      "Pelamar ini meminta untuk tidak dihubungi lagi. Pengiriman email dinonaktifkan.",
    );
  }

  const hrSetting = await prisma.systemSetting?.findUnique({
    where: { key: "recruitment.contact_email" },
    select: { value: true },
  });
  const hrContactEmail = hrSetting?.value?.trim() || "hr@pspk.id";
  const replyToMode = input.replyToMode || "ORGANIZATION_HR";
  const replyToAddress =
    replyToMode === "ORGANIZATION_HR"
      ? hrContactEmail
      : replyToMode === "SENDER_PERSONAL"
        ? actor.userEmail
        : undefined;
  const senderLabel = replyToMode === "SENDER_PERSONAL" ? actor.userName : "Tim HR PSPK";
  const contactPlaceholder =
    replyToMode === "SENDER_PERSONAL" ? actor.userEmail : hrContactEmail;

  const renderedSubject = input.subject.replace(/\{nama\}/gi, candidate.fullName);
  const renderedBody = input.body
    .replace(/\{nama\}/gi, candidate.fullName)
    .replace(/\{nama pengirim\}/gi, senderLabel)
    .replace(/\{kontak\}/gi, contactPlaceholder);

  const sendResult = await sendTalentOutreachEmail({
    to: candidate.email,
    candidateName: candidate.fullName,
    subject: renderedSubject,
    bodyText: renderedBody,
    replyToMode,
    replyTo: replyToAddress,
    senderName: actor.userName,
  });

  if (!sendResult.success) {
    throw new Error(sendResult.message);
  }

  const now = new Date();
  const log = await prisma.$transaction(async (tx) => {
    const created = await tx.candidateContactLog.create({
      data: {
        candidateId: candidate.id,
        channel: "EMAIL",
        subject: renderedSubject,
        summary: renderedBody.slice(0, 500),
        outcome: input.outcome || "FOLLOW_UP",
        contactedById: actor.userId,
        contactedAt: now,
      },
    });
    await tx.candidate.update({
      where: { id: candidate.id },
      data: { lastContactedAt: now },
    });
    return created;
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "SEND_CANDIDATE_EMAIL",
    entityType: "Candidate",
    entityId: candidate.id,
    after: {
      contactLogId: log.id,
      simulated: sendResult.simulated,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { simulated: sendResult.simulated, message: sendResult.message };
}

export async function sendBulkCandidateEmailService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  rawInput: unknown,
) {
  assertCan(authCtx, "hris.talent_pool.contact:all");
  const input = bulkEmailCandidatesSchema.parse(rawInput);

  if (input.candidateIds.length > MAX_BULK_EMAIL_RECIPIENTS) {
    throw new Error(
      `Satu kali pengiriman maksimal ${MAX_BULK_EMAIL_RECIPIENTS} penerima. Kurangi pilihan atau bagi menjadi beberapa kali kirim.`,
    );
  }

  const candidates = await prisma.candidate.findMany({
    where: {
      id: { in: input.candidateIds },
      deletedAt: null,
    },
    select: { id: true, fullName: true, email: true, doNotContact: true },
  });

  const excludedCount = candidates.filter((c) => c.doNotContact).length;
  const eligible = candidates.filter((c) => !c.doNotContact);

  if (eligible.length === 0) {
    throw new Error(
      "Tidak ada penerima yang dapat dihubungi karena semua pilihan bertanda tidak untuk dihubungi.",
    );
  }

  const hrSetting = await prisma.systemSetting?.findUnique({
    where: { key: "recruitment.contact_email" },
    select: { value: true },
  });
  const hrContactEmail = hrSetting?.value?.trim() || "hr@pspk.id";
  const replyToMode = input.replyToMode || "ORGANIZATION_HR";
  const replyToAddress =
    replyToMode === "ORGANIZATION_HR"
      ? hrContactEmail
      : replyToMode === "SENDER_PERSONAL"
        ? actor.userEmail
        : undefined;
  const senderLabel = replyToMode === "SENDER_PERSONAL" ? actor.userName : "Tim HR PSPK";
  const contactPlaceholder =
    replyToMode === "SENDER_PERSONAL" ? actor.userEmail : hrContactEmail;

  const posLabel = input.positionLabel?.trim() || "posisi yang sedang dibuka";
  let sentCount = 0;
  let failedCount = 0;
  const now = new Date();

  for (const cand of eligible) {
    const renderedSubject = input.subject
      .replace(/\{nama\}/gi, cand.fullName)
      .replace(/\{posisi\}/gi, posLabel);
    const renderedBody = input.body
      .replace(/\{nama\}/gi, cand.fullName)
      .replace(/\{posisi\}/gi, posLabel)
      .replace(/\{nama pengirim\}/gi, senderLabel)
      .replace(/\{kontak\}/gi, contactPlaceholder);

    const res = await sendTalentOutreachEmail({
      to: cand.email,
      candidateName: cand.fullName,
      subject: renderedSubject,
      bodyText: renderedBody,
      replyToMode,
      replyTo: replyToAddress,
      senderName: actor.userName,
    });

    if (res.success) {
      sentCount++;
      await prisma.$transaction([
        prisma.candidateContactLog.create({
          data: {
            candidateId: cand.id,
            channel: "EMAIL",
            subject: renderedSubject,
            summary: renderedBody.slice(0, 500),
            outcome: "FOLLOW_UP",
            contactedById: actor.userId,
            contactedAt: now,
          },
        }),
        prisma.candidate.update({
          where: { id: cand.id },
          data: { lastContactedAt: now },
        }),
      ]);
    } else {
      failedCount++;
    }
  }

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "BULK_CONTACT_CANDIDATE",
    entityType: "Candidate",
    after: {
      requestedCount: input.candidateIds.length,
      excludedDoNotContactCount: excludedCount,
      sentCount,
      failedCount,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return {
    sentCount,
    failedCount,
    excludedCount,
  };
}

export async function updateCandidateAvailabilityService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  candidateId: string,
  availabilityStatus: CandidateAvailability,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const existing = await prisma.candidate.findFirst({
    where: { id: candidateId, deletedAt: null },
    select: { id: true, availabilityStatus: true },
  });
  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  await prisma.candidate.update({
    where: { id: existing.id },
    data: { availabilityStatus },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE_STATUS",
    entityType: "Candidate",
    entityId: existing.id,
    before: { availabilityStatus: existing.availabilityStatus },
    after: { availabilityStatus },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
}

export async function extendCandidateRetentionService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  candidateId: string,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const existing = await prisma.candidate.findFirst({
    where: { id: candidateId, deletedAt: null },
    select: { id: true, retentionUntil: true },
  });
  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  const years = await getConfiguredRetentionYears();
  const baseDate =
    existing.retentionUntil && existing.retentionUntil > new Date()
      ? existing.retentionUntil
      : new Date();
  const nextRetention = computeRetentionDate(years, baseDate);

  await prisma.candidate.update({
    where: { id: existing.id },
    data: { retentionUntil: nextRetention },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "EXTEND_RETENTION",
    entityType: "Candidate",
    entityId: existing.id,
    before: { retentionUntil: existing.retentionUntil },
    after: { retentionUntil: nextRetention },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return nextRetention;
}

export async function archiveCandidateService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  candidateId: string,
) {
  assertCan(authCtx, "hris.talent_pool.manage:all");

  const existing = await prisma.candidate.findFirst({
    where: { id: candidateId, deletedAt: null },
    select: { id: true, availabilityStatus: true },
  });
  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  await prisma.candidate.update({
    where: { id: existing.id },
    data: { availabilityStatus: "ARCHIVED" },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "ARCHIVE",
    entityType: "Candidate",
    entityId: existing.id,
    before: { availabilityStatus: existing.availabilityStatus },
    after: { availabilityStatus: "ARCHIVED" },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
}

export async function purgeCandidatePermanentService(
  authCtx: AuthContext,
  actor: TalentActorInfo,
  candidateId: string,
) {
  assertCan(authCtx, "hris.talent_pool.purge:all");

  const existing = await prisma.candidate.findUnique({
    where: { id: candidateId },
    include: {
      documents: { select: { id: true, fileKey: true } },
    },
  });

  if (!existing) {
    throw new Error("Profil pelamar tidak ditemukan.");
  }

  if (existing.linkedEmployeeId) {
    throw new Error(
      "Pelamar ini sudah terhubung dengan data pegawai PSPK. Hapus permanen tidak diizinkan.",
    );
  }

  const storage = getStorageProvider();
  for (const doc of existing.documents) {
    await storage.delete(doc.fileKey).catch((err) => {
      console.warn(`Gagal menghapus file fisik ${doc.fileKey} saat purge:`, err);
    });
  }

  await prisma.candidate.delete({ where: { id: existing.id } });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "PURGE_CANDIDATE",
    entityType: "Candidate",
    entityId: existing.id,
    before: {
      deletedDocumentCount: existing.documents.length,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });
}
