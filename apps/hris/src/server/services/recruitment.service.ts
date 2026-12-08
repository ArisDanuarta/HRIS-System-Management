import crypto from "node:crypto";
import { prisma, writeAudit, Prisma } from "@pspk/db";
import { assertCan, can, ForbiddenError, AuthContext } from "@pspk/rbac";
import {
  DEFAULT_JOB_FORM_SCHEMA,
  DEFAULT_RECRUITMENT_CONTACT_EMAIL,
  RECRUITMENT_SETTING_KEYS,
} from "../../lib/recruitment-constants";
import { slugifyJobTitle } from "../../lib/public-url";
import {
  CreateJobOpeningInput,
  UpdateJobOpeningInput,
  UpdateRecruitmentSettingsInput,
  ChangeApplicationStageInput,
  BulkChangeApplicationStageInput,
  UpdateApplicationNotesInput,
  ScheduleInterviewInput,
  SendApplicationEmailInput,
  AssignApplicationReviewerInput,
  BulkAssignApplicationReviewerInput,
  createJobOpeningSchema,
  updateJobOpeningSchema,
  changeJobStatusSchema,
  updateRecruitmentSettingsSchema,
  changeApplicationStageSchema,
  bulkChangeApplicationStageSchema,
  updateApplicationNotesSchema,
  scheduleInterviewSchema,
  sendApplicationEmailSchema,
  assignApplicationReviewerSchema,
  bulkAssignApplicationReviewerSchema,
} from "../schemas/recruitment.schema";
import { sendTalentOutreachEmail } from "./email.service";

export interface RecruitmentActorInfo {
  userId: string;
  userEmail: string;
  userName?: string;
  ip?: string;
  userAgent?: string;
}

async function ensureUniqueJobSlug(preferredSlug: string, excludeJobId?: string): Promise<string> {
  const base = slugifyJobTitle(preferredSlug) || "lowongan-pspk";
  let candidateSlug = base;

  for (let i = 0; i < 6; i++) {
    const conflict = await prisma.jobOpening.findFirst({
      where: {
        slug: candidateSlug,
        ...(excludeJobId ? { id: { not: excludeJobId } } : {}),
      },
      select: { id: true },
    });
    if (!conflict) return candidateSlug;
    candidateSlug = `${base.slice(0, 64)}-${crypto.randomUUID().slice(0, 4)}`;
  }

  return `${base.slice(0, 60)}-${Date.now().toString(36)}`;
}

function parseDateOrNull(raw?: string | null): Date | null {
  if (!raw || raw.trim() === "") return null;
  const trimmed = raw.trim();
  // Input tanggal YYYY-MM-DD dari UI dinormalkan ke akhir hari WIB (23:59:59+07:00)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const endOfDayWib = new Date(`${trimmed}T23:59:59+07:00`);
    return Number.isNaN(endOfDayWib.getTime()) ? null : endOfDayWib;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createJobOpeningService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: CreateJobOpeningInput,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");
  const input = createJobOpeningSchema.parse(rawInput);

  const slug = await ensureUniqueJobSlug(input.slug || input.title);
  const formSchema = input.formSchema ?? DEFAULT_JOB_FORM_SCHEMA;

  const created = await prisma.jobOpening.create({
    data: {
      slug,
      title: input.title,
      departmentId: input.departmentId || null,
      employmentType: input.employmentType || null,
      location: input.location || null,
      description: input.description || null,
      requirements: input.requirements || null,
      status: "DRAFT",
      closesAt: parseDateOrNull(input.closesAt),
      formSchema: formSchema as unknown as Prisma.InputJsonValue,
      formVersion: 1,
      createdById: actor.userId,
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "CREATE",
    entityType: "JobOpening",
    entityId: created.id,
    after: { slug: created.slug, title: created.title, status: created.status },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return created;
}

export async function updateJobOpeningService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: UpdateJobOpeningInput,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");
  const input = updateJobOpeningSchema.parse(rawInput);

  const existing = await prisma.jobOpening.findUnique({
    where: { id: input.id },
    include: { _count: { select: { applications: true } } },
  });
  if (!existing) {
    throw new Error("Lowongan tidak ditemukan.");
  }

  const nextSlug = input.slug
    ? await ensureUniqueJobSlug(input.slug, existing.id)
    : existing.slug;

  let nextFormVersion = existing.formVersion;
  let nextFormSchema: Prisma.InputJsonValue | undefined;

  if (input.formSchema) {
    const oldJson = JSON.stringify(existing.formSchema ?? DEFAULT_JOB_FORM_SCHEMA);
    const newJson = JSON.stringify(input.formSchema);
    if (oldJson !== newJson && existing._count.applications > 0) {
      nextFormVersion = existing.formVersion + 1;
    }
    nextFormSchema = input.formSchema as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.jobOpening.update({
    where: { id: existing.id },
    data: {
      slug: nextSlug,
      title: input.title,
      departmentId: input.departmentId || null,
      employmentType: input.employmentType || null,
      location: input.location || null,
      description: input.description || null,
      requirements: input.requirements || null,
      closesAt: parseDateOrNull(input.closesAt),
      ...(nextFormSchema !== undefined ? { formSchema: nextFormSchema } : {}),
      formVersion: nextFormVersion,
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE",
    entityType: "JobOpening",
    entityId: updated.id,
    before: { slug: existing.slug, formVersion: existing.formVersion },
    after: { slug: updated.slug, formVersion: updated.formVersion },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return updated;
}

export async function changeJobOpeningStatusService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: unknown,
) {
  const input = changeJobStatusSchema.parse(rawInput);

  if (input.status === "OPEN" || input.status === "CLOSED") {
    assertCan(authCtx, "hris.recruitment.publish:all");
  } else {
    assertCan(authCtx, "hris.recruitment.manage:all");
  }

  const existing = await prisma.jobOpening.findUnique({
    where: { id: input.id },
    select: { id: true, status: true, publishedAt: true },
  });
  if (!existing) {
    throw new Error("Lowongan tidak ditemukan.");
  }

  const now = new Date();
  const updated = await prisma.jobOpening.update({
    where: { id: existing.id },
    data: {
      status: input.status,
      ...(input.status === "OPEN" && !existing.publishedAt ? { publishedAt: now } : {}),
      ...(input.status === "OPEN" ? { openedAt: now, closedAt: null } : {}),
      ...(input.status === "CLOSED" ? { closedAt: now } : {}),
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "CHANGE_JOB_STATUS",
    entityType: "JobOpening",
    entityId: updated.id,
    before: { status: existing.status },
    after: { status: updated.status },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return updated;
}

export async function duplicateJobOpeningService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  jobId: string,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");

  const source = await prisma.jobOpening.findUnique({ where: { id: jobId } });
  if (!source) {
    throw new Error("Lowongan sumber tidak ditemukan.");
  }

  const newTitle = `${source.title} (Salinan)`;
  const slug = await ensureUniqueJobSlug(`${source.slug}-salinan`);

  const duplicated = await prisma.jobOpening.create({
    data: {
      slug,
      title: newTitle,
      departmentId: source.departmentId,
      employmentType: source.employmentType,
      location: source.location,
      description: source.description,
      requirements: source.requirements,
      status: "DRAFT",
      formSchema: source.formSchema ?? Prisma.DbNull,
      formVersion: 1,
      createdById: actor.userId,
    },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "DUPLICATE_JOB",
    entityType: "JobOpening",
    entityId: duplicated.id,
    after: { sourceJobId: source.id, slug: duplicated.slug },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return duplicated;
}

export async function updateRecruitmentSettingsService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: UpdateRecruitmentSettingsInput,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");
  const input = updateRecruitmentSettingsSchema.parse(rawInput);

  const currentVersionRow = await prisma.systemSetting.findUnique({
    where: { key: RECRUITMENT_SETTING_KEYS.CONSENT_VERSION },
    select: { value: true },
  });
  const currentVersion = parseInt(currentVersionRow?.value || "1", 10) || 1;
  const nextVersion = input.bumpConsentVersion ? currentVersion + 1 : currentVersion;

  const entries: Array<{ key: string; value: string; description: string }> = [
    {
      key: RECRUITMENT_SETTING_KEYS.RETENTION_YEARS,
      value: String(input.retentionYears),
      description: "Masa simpan default data pelamar (tahun)",
    },
    {
      key: RECRUITMENT_SETTING_KEYS.CONSENT_TEXT,
      value: input.consentText,
      description: "Teks kotak persetujuan UU PDP pada form lamaran publik",
    },
    {
      key: RECRUITMENT_SETTING_KEYS.CONSENT_VERSION,
      value: String(nextVersion),
      description: "Versi teks persetujuan UU PDP aktif",
    },
    {
      key: RECRUITMENT_SETTING_KEYS.CONTACT_EMAIL,
      value: input.contactEmail,
      description: "Email kontak resmi untuk permintaan hapus data pelamar",
    },
    {
      key: RECRUITMENT_SETTING_KEYS.EMAIL_TEMPLATES,
      value: JSON.stringify(input.emailTemplates),
      description: "Template email komunikasi rekrutmen & CV Vault",
    },
    {
      key: RECRUITMENT_SETTING_KEYS.DEFAULT_POSITIONS,
      value: JSON.stringify(input.defaultPositions),
      description: "Daftar posisi acuan rekrutmen PSPK",
    },
  ];

  await prisma.$transaction(
    entries.map((e) =>
      prisma.systemSetting.upsert({
        where: { key: e.key },
        update: {
          value: e.value,
          updatedBy: actor.userEmail,
        },
        create: {
          key: e.key,
          value: e.value,
          category: "RECRUITMENT",
          description: e.description,
          updatedBy: actor.userEmail,
        },
      }),
    ),
  );

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE_RECRUITMENT_SETTINGS",
    entityType: "SystemSetting",
    after: {
      retentionYears: input.retentionYears,
      consentVersion: nextVersion,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { consentVersion: nextVersion };
}

function assertCanOperateApplication(
  authCtx: AuthContext,
  assignedReviewerId: string | null,
): void {
  if (can(authCtx, "hris.recruitment.manage:all")) return;
  assertCan(authCtx, "hris.recruitment.review:assigned");
  if (!authCtx.employeeId || assignedReviewerId !== authCtx.employeeId) {
    throw new ForbiddenError(
      "Anda hanya dapat memproses lamaran yang ditugaskan kepada Anda.",
    );
  }
}

export async function markApplicationReadService(
  authCtx: AuthContext,
  applicationId: string,
) {
  const existing = await prisma.application.findUnique({
    where: { id: applicationId },
    select: { id: true, readAt: true, assignedReviewerId: true },
  });
  if (!existing) return null;
  if (!can(authCtx, "hris.recruitment.read:all")) {
    assertCanOperateApplication(authCtx, existing.assignedReviewerId);
  }
  if (existing.readAt) return existing;

  return prisma.application.update({
    where: { id: existing.id },
    data: { readAt: new Date() },
    select: { id: true, readAt: true },
  });
}

export async function changeApplicationStageService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: ChangeApplicationStageInput,
) {
  if (!can(authCtx, "hris.recruitment.manage:all")) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const input = changeApplicationStageSchema.parse(rawInput);

  const existing = await prisma.application.findUnique({
    where: { id: input.applicationId },
    select: {
      id: true,
      stage: true,
      readAt: true,
      assignedReviewerId: true,
      candidateId: true,
      candidate: { select: { availabilityStatus: true, linkedEmployeeId: true } },
    },
  });
  if (!existing) {
    throw new Error("Lamaran tidak ditemukan.");
  }
  assertCanOperateApplication(authCtx, existing.assignedReviewerId);

  const now = new Date();
  const nextOutcomeReason =
    input.stage === "REJECTED"
      ? input.outcomeReason?.trim() || null
      : input.stage === "HIRED"
        ? null
        : input.outcomeReason?.trim() || null;

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.application.update({
      where: { id: existing.id },
      data: {
        stage: input.stage,
        stageChangedAt: now,
        readAt: existing.readAt ?? now,
        outcomeReason: nextOutcomeReason,
      },
    });

    // Aturan bisnis: pelamar "Tidak Lanjut" (REJECTED) tetap berstatus AVAILABLE di CV Vault.
    if (
      input.stage === "HIRED" &&
      !existing.candidate.linkedEmployeeId &&
      existing.candidate.availabilityStatus === "AVAILABLE"
    ) {
      await tx.candidate.update({
        where: { id: existing.candidateId },
        data: { availabilityStatus: "SHORTLISTED" },
      });
    }

    await writeAudit(
      {
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        app: "hris",
        action: "CHANGE_APPLICATION_STAGE",
        entityType: "Application",
        entityId: existing.id,
        before: { stage: existing.stage },
        after: {
          stage: input.stage,
          ...(nextOutcomeReason ? { outcomeReason: nextOutcomeReason } : {}),
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return row;
  });

  return updated;
}

export async function bulkChangeApplicationStageService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: BulkChangeApplicationStageInput,
) {
  const isHrManager = can(authCtx, "hris.recruitment.manage:all");
  if (!isHrManager) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const input = bulkChangeApplicationStageSchema.parse(rawInput);

  const existingRows = await prisma.application.findMany({
    where: { id: { in: input.applicationIds } },
    select: { id: true, candidateId: true, stage: true, readAt: true, assignedReviewerId: true },
  });

  if (existingRows.length === 0) {
    throw new Error("Tidak ada lamaran yang dipilih.");
  }
  if (!isHrManager) {
    const hasUnauthorized = existingRows.some(
      (r) => !authCtx.employeeId || r.assignedReviewerId !== authCtx.employeeId,
    );
    if (hasUnauthorized) {
      throw new ForbiddenError(
        "Sebagian lamaran yang dipilih tidak ditugaskan kepada Anda.",
      );
    }
  }

  const now = new Date();
  const nextReason = input.stage === "REJECTED" ? input.outcomeReason?.trim() || null : null;

  await prisma.$transaction(async (tx) => {
    await tx.application.updateMany({
      where: { id: { in: existingRows.map((r) => r.id) } },
      data: {
        stage: input.stage,
        stageChangedAt: now,
        ...(nextReason !== null ? { outcomeReason: nextReason } : {}),
      },
    });

    if (input.stage === "HIRED") {
      const candidateIds = Array.from(new Set(existingRows.map((r) => r.candidateId)));
      await tx.candidate.updateMany({
        where: {
          id: { in: candidateIds },
          linkedEmployeeId: null,
          availabilityStatus: "AVAILABLE",
        },
        data: { availabilityStatus: "SHORTLISTED" },
      });
    }

    for (const row of existingRows) {
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "BULK_CHANGE_APPLICATION_STAGE",
          entityType: "Application",
          entityId: row.id,
          before: { stage: row.stage },
          after: {
            stage: input.stage,
            ...(nextReason ? { outcomeReason: nextReason } : {}),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    }
  });

  return { updatedCount: existingRows.length };
}

export async function updateApplicationNotesService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: UpdateApplicationNotesInput,
) {
  if (!can(authCtx, "hris.recruitment.manage:all")) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const input = updateApplicationNotesSchema.parse(rawInput);

  const existing = await prisma.application.findUnique({
    where: { id: input.applicationId },
    select: { id: true, internalNotes: true, assignedReviewerId: true },
  });
  if (!existing) {
    throw new Error("Lamaran tidak ditemukan.");
  }
  assertCanOperateApplication(authCtx, existing.assignedReviewerId);

  const updated = await prisma.application.update({
    where: { id: existing.id },
    data: { internalNotes: input.internalNotes || null },
  });

  await writeAudit({
    actorUserId: actor.userId,
    actorEmail: actor.userEmail,
    app: "hris",
    action: "UPDATE_APPLICATION_NOTES",
    entityType: "Application",
    entityId: existing.id,
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return updated;
}

export async function scheduleInterviewService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: ScheduleInterviewInput,
) {
  if (!can(authCtx, "hris.recruitment.manage:all")) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const input = scheduleInterviewSchema.parse(rawInput);

  const scheduledDate = new Date(input.scheduledAt);
  if (Number.isNaN(scheduledDate.getTime())) {
    throw new Error("Tanggal dan jam wawancara tidak valid.");
  }

  const existing = await prisma.application.findUnique({
    where: { id: input.applicationId },
    select: { id: true, stage: true, readAt: true, assignedReviewerId: true },
  });
  if (!existing) {
    throw new Error("Lamaran tidak ditemukan.");
  }
  assertCanOperateApplication(authCtx, existing.assignedReviewerId);

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const interview = await tx.interview.create({
      data: {
        applicationId: existing.id,
        scheduledAt: scheduledDate,
        interviewerId: input.interviewerId,
        notes: input.notes || null,
        score: input.score ?? null,
      },
    });

    if (
      input.moveToInterviewStage &&
      (existing.stage === "APPLIED" || existing.stage === "SCREENING")
    ) {
      await tx.application.update({
        where: { id: existing.id },
        data: {
          stage: "INTERVIEW",
          stageChangedAt: now,
          readAt: existing.readAt ?? now,
        },
      });
    }

    await writeAudit(
      {
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        app: "hris",
        action: "SCHEDULE_INTERVIEW",
        entityType: "Application",
        entityId: existing.id,
        after: {
          interviewId: interview.id,
          scheduledAt: scheduledDate.toISOString(),
          interviewerId: input.interviewerId,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return interview;
  });

  return created;
}

export async function sendApplicationTemplateEmailService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: SendApplicationEmailInput,
) {
  const isHrManager = can(authCtx, "hris.recruitment.manage:all");
  if (!isHrManager) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const input = sendApplicationEmailSchema.parse(rawInput);

  if (!isHrManager && input.templateKey !== "interview") {
    throw new ForbiddenError(
      "Atasan peninjau hanya dapat mengirim email undangan wawancara.",
    );
  }

  const app = await prisma.application.findUnique({
    where: { id: input.applicationId },
    include: {
      jobOpening: { select: { title: true } },
      candidate: {
        select: {
          id: true,
          fullName: true,
          email: true,
          doNotContact: true,
        },
      },
    },
  });

  if (!app) {
    throw new Error("Lamaran tidak ditemukan.");
  }

  assertCanOperateApplication(authCtx, app.assignedReviewerId);

  if (app.candidate.doNotContact) {
    throw new Error(
      "Pelamar meminta untuk tidak dihubungi lagi (Do Not Contact). Email dibatalkan.",
    );
  }

  const hrSetting = await prisma.systemSetting?.findUnique({
    where: { key: RECRUITMENT_SETTING_KEYS.CONTACT_EMAIL },
    select: { value: true },
  });
  const hrContactEmail = hrSetting?.value?.trim() || DEFAULT_RECRUITMENT_CONTACT_EMAIL;
  const replyToMode = input.replyToMode || "ORGANIZATION_HR";
  const replyToAddress =
    replyToMode === "ORGANIZATION_HR"
      ? hrContactEmail
      : replyToMode === "SENDER_PERSONAL"
        ? actor.userEmail
        : undefined;

  const emailRes = await sendTalentOutreachEmail({
    to: app.candidate.email,
    candidateName: app.candidate.fullName,
    subject: input.subject,
    bodyText: input.body,
    replyToMode,
    replyTo: replyToAddress,
    senderName: actor.userName || actor.userEmail.split("@")[0] || "Tim HR PSPK",
  });

  if (!emailRes.success) {
    throw new Error(emailRes.message);
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.candidateContactLog.create({
      data: {
        candidateId: app.candidate.id,
        channel: "EMAIL",
        subject: input.subject,
        summary: `Email seleksi (${app.jobOpening.title} — template: ${input.templateKey})`,
        outcome: "FOLLOW_UP",
        contactedById: actor.userId,
        contactedAt: now,
      },
    });

    await tx.candidate.update({
      where: { id: app.candidate.id },
      data: { lastContactedAt: now },
    });

    await writeAudit(
      {
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        app: "hris",
        action: "SEND_APPLICATION_EMAIL",
        entityType: "Application",
        entityId: app.id,
        after: {
          candidateId: app.candidate.id,
          templateKey: input.templateKey,
          replyToMode,
          simulated: emailRes.simulated,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );
  });

  return emailRes;
}

export async function assignApplicationReviewerService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: AssignApplicationReviewerInput,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");
  const input = assignApplicationReviewerSchema.parse(rawInput);

  const [existing, reviewer] = await Promise.all([
    prisma.application.findUnique({
      where: { id: input.applicationId },
      select: {
        id: true,
        stage: true,
        readAt: true,
        assignedReviewerId: true,
      },
    }),
    input.reviewerId
      ? prisma.employee.findFirst({
          where: { id: input.reviewerId, deletedAt: null, status: "ACTIVE" },
          select: { id: true, fullName: true },
        })
      : Promise.resolve(null),
  ]);

  if (!existing) {
    throw new Error("Lamaran tidak ditemukan.");
  }
  if (input.reviewerId && !reviewer) {
    throw new Error("Atasan peninjau tidak ditemukan atau tidak aktif.");
  }

  const now = new Date();
  const shouldMoveToScreening = Boolean(
    input.moveToScreeningIfApplied && reviewer && existing.stage === "APPLIED",
  );

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.application.update({
      where: { id: existing.id },
      data: {
        assignedReviewerId: reviewer ? reviewer.id : null,
        assignedReviewerAt: reviewer ? now : null,
        ...(shouldMoveToScreening
          ? {
              stage: "SCREENING",
              stageChangedAt: now,
              readAt: existing.readAt ?? now,
            }
          : {}),
      },
    });

    await writeAudit(
      {
        actorUserId: actor.userId,
        actorEmail: actor.userEmail,
        app: "hris",
        action: "ASSIGN_APPLICATION_REVIEWER",
        entityType: "Application",
        entityId: existing.id,
        before: {
          assignedReviewerId: existing.assignedReviewerId,
          stage: existing.stage,
        },
        after: {
          assignedReviewerId: row.assignedReviewerId,
          assignedReviewerName: reviewer?.fullName ?? null,
          stage: row.stage,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return row;
  });

  return {
    ...updated,
    assignedReviewerName: reviewer?.fullName ?? null,
  };
}

export async function bulkAssignApplicationReviewerService(
  authCtx: AuthContext,
  actor: RecruitmentActorInfo,
  rawInput: BulkAssignApplicationReviewerInput,
) {
  assertCan(authCtx, "hris.recruitment.manage:all");
  const input = bulkAssignApplicationReviewerSchema.parse(rawInput);

  const [existingRows, reviewer] = await Promise.all([
    prisma.application.findMany({
      where: { id: { in: input.applicationIds } },
      select: { id: true, stage: true, readAt: true, assignedReviewerId: true },
    }),
    input.reviewerId
      ? prisma.employee.findFirst({
          where: { id: input.reviewerId, deletedAt: null, status: "ACTIVE" },
          select: { id: true, fullName: true },
        })
      : Promise.resolve(null),
  ]);

  if (existingRows.length === 0) {
    throw new Error("Tidak ada lamaran yang dipilih.");
  }
  if (input.reviewerId && !reviewer) {
    throw new Error("Atasan peninjau tidak ditemukan atau tidak aktif.");
  }

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    for (const row of existingRows) {
      const shouldMoveToScreening = Boolean(
        input.moveToScreeningIfApplied && reviewer && row.stage === "APPLIED",
      );
      const nextStage = shouldMoveToScreening ? "SCREENING" : row.stage;

      await tx.application.update({
        where: { id: row.id },
        data: {
          assignedReviewerId: reviewer ? reviewer.id : null,
          assignedReviewerAt: reviewer ? now : null,
          ...(shouldMoveToScreening
            ? {
                stage: "SCREENING",
                stageChangedAt: now,
                readAt: row.readAt ?? now,
              }
            : {}),
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "BULK_ASSIGN_APPLICATION_REVIEWER",
          entityType: "Application",
          entityId: row.id,
          before: {
            assignedReviewerId: row.assignedReviewerId,
            stage: row.stage,
          },
          after: {
            assignedReviewerId: reviewer?.id ?? null,
            assignedReviewerName: reviewer?.fullName ?? null,
            stage: nextStage,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    }
  });

  return {
    updatedCount: existingRows.length,
    assignedReviewerName: reviewer?.fullName ?? null,
  };
}
