import crypto from "node:crypto";
import { prisma, writeAudit, Prisma } from "@pspk/db";
import { assertCan, AuthContext } from "@pspk/rbac";
import {
  DEFAULT_JOB_FORM_SCHEMA,
  RECRUITMENT_SETTING_KEYS,
} from "../../lib/recruitment-constants";
import { slugifyJobTitle } from "../../lib/public-url";
import {
  CreateJobOpeningInput,
  UpdateJobOpeningInput,
  UpdateRecruitmentSettingsInput,
  createJobOpeningSchema,
  updateJobOpeningSchema,
  changeJobStatusSchema,
  updateRecruitmentSettingsSchema,
} from "../schemas/recruitment.schema";

export interface RecruitmentActorInfo {
  userId: string;
  userEmail: string;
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
  const d = new Date(raw);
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
