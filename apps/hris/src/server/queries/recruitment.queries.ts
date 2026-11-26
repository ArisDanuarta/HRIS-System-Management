import { prisma } from "@pspk/db";
import { assertCan, AuthContext } from "@pspk/rbac";
import {
  DEFAULT_CONSENT_TEXT,
  DEFAULT_RECRUITMENT_CONTACT_EMAIL,
  DEFAULT_RECRUITMENT_EMAIL_TEMPLATES,
  DEFAULT_RECRUITMENT_POSITIONS,
  JobFormSchema,
  RECRUITMENT_SETTING_KEYS,
  RecruitmentEmailTemplates,
} from "../../lib/recruitment-constants";
import { DEFAULT_RETENTION_YEARS } from "../../lib/talent-pool-constants";
import { normalizeJobFormSchema } from "../schemas/recruitment.schema";

export interface JobOpeningSummaryItem {
  id: string;
  slug: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  employmentType: string | null;
  location: string | null;
  description: string | null;
  requirements: string | null;
  status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
  openedAt: Date;
  closedAt: Date | null;
  closesAt: Date | null;
  publishedAt: Date | null;
  formSchema: JobFormSchema;
  formVersion: number;
  applicationCount: number;
  unreadCount: number;
  updatedAt: Date;
}

export interface RecruitmentSummaryData {
  stats: {
    openJobsCount: number;
    unreadApplicationsCount: number;
    inProcessCount: number;
    hiredThisMonthCount: number;
  };
  closingSoonJobs: Array<{
    id: string;
    title: string;
    slug: string;
    closesAt: Date;
    applicationCount: number;
  }>;
  unreadApplications: Array<{
    id: string;
    candidateName: string;
    jobTitle: string;
    submittedAt: Date;
  }>;
  applicationsByJob: Array<{
    jobId: string;
    title: string;
    count: number;
  }>;
  applicationsBySource: Array<{
    source: string;
    count: number;
  }>;
}

export interface RecruitmentSettingsData {
  retentionYears: number;
  consentText: string;
  consentVersion: number;
  contactEmail: string;
  emailTemplates: RecruitmentEmailTemplates;
  defaultPositions: string[];
}

export async function getRecruitmentSummary(
  authCtx: AuthContext,
): Promise<RecruitmentSummaryData> {
  assertCan(authCtx, "hris.recruitment.read:all");

  const now = new Date();
  const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    openJobsCount,
    unreadApplicationsCount,
    inProcessCount,
    hiredThisMonthCount,
    closingSoonRaw,
    unreadAppsRaw,
    jobsWithCountsRaw,
    appsWithSourceRaw,
  ] = await Promise.all([
    prisma.jobOpening.count({ where: { status: "OPEN" } }),
    prisma.application.count({ where: { readAt: null } }),
    prisma.application.count({
      where: { stage: { in: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"] } },
    }),
    prisma.application.count({
      where: {
        stage: "HIRED",
        updatedAt: { gte: startOfMonth },
      },
    }),
    prisma.jobOpening.findMany({
      where: {
        status: "OPEN",
        closesAt: { gte: now, lte: inSevenDays },
      },
      orderBy: { closesAt: "asc" },
      take: 5,
      select: {
        id: true,
        title: true,
        slug: true,
        closesAt: true,
        _count: { select: { applications: true } },
      },
    }),
    prisma.application.findMany({
      where: { readAt: null },
      orderBy: { submittedAt: "desc" },
      take: 6,
      select: {
        id: true,
        submittedAt: true,
        candidate: { select: { fullName: true } },
        jobOpening: { select: { title: true } },
      },
    }),
    prisma.jobOpening.findMany({
      where: { status: { in: ["OPEN", "CLOSED"] } },
      orderBy: { updatedAt: "desc" },
      take: 8,
      select: {
        id: true,
        title: true,
        _count: { select: { applications: true } },
      },
    }),
    prisma.application.findMany({
      select: {
        candidate: { select: { source: true } },
      },
      take: 500,
    }),
  ]);

  const sourceCounts = new Map<string, number>();
  for (const row of appsWithSourceRaw) {
    const src = row.candidate.source?.trim() || "Form Lamaran";
    sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
  }

  return {
    stats: {
      openJobsCount,
      unreadApplicationsCount,
      inProcessCount,
      hiredThisMonthCount,
    },
    closingSoonJobs: closingSoonRaw
      .filter((j): j is typeof j & { closesAt: Date } => Boolean(j.closesAt))
      .map((j) => ({
        id: j.id,
        title: j.title,
        slug: j.slug,
        closesAt: j.closesAt,
        applicationCount: j._count.applications,
      })),
    unreadApplications: unreadAppsRaw.map((a) => ({
      id: a.id,
      candidateName: a.candidate.fullName,
      jobTitle: a.jobOpening.title,
      submittedAt: a.submittedAt,
    })),
    applicationsByJob: jobsWithCountsRaw.map((j) => ({
      jobId: j.id,
      title: j.title,
      count: j._count.applications,
    })),
    applicationsBySource: Array.from(sourceCounts.entries())
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export async function getJobOpenings(
  authCtx: AuthContext,
  statusFilter = "ALL",
): Promise<JobOpeningSummaryItem[]> {
  assertCan(authCtx, "hris.recruitment.read:all");

  const where =
    statusFilter && statusFilter !== "ALL"
      ? { status: statusFilter as "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED" }
      : { status: { not: "ARCHIVED" as const } };

  const jobs = await prisma.jobOpening.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
    include: {
      department: { select: { name: true } },
      _count: { select: { applications: true } },
      applications: {
        where: { readAt: null },
        select: { id: true },
      },
    },
  });

  return jobs.map((j) => ({
    id: j.id,
    slug: j.slug,
    title: j.title,
    departmentId: j.departmentId,
    departmentName: j.department?.name || null,
    employmentType: j.employmentType,
    location: j.location,
    description: j.description,
    requirements: j.requirements,
    status: j.status,
    openedAt: j.openedAt,
    closedAt: j.closedAt,
    closesAt: j.closesAt,
    publishedAt: j.publishedAt,
    formSchema: normalizeJobFormSchema(j.formSchema),
    formVersion: j.formVersion,
    applicationCount: j._count.applications,
    unreadCount: j.applications.length,
    updatedAt: j.updatedAt,
  }));
}

export async function getRecruitmentSettings(
  authCtx: AuthContext,
): Promise<RecruitmentSettingsData> {
  assertCan(authCtx, "hris.recruitment.read:all");

  const rows = await prisma.systemSetting.findMany({
    where: {
      key: { in: Object.values(RECRUITMENT_SETTING_KEYS) },
    },
  });

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const retentionParsed = parseInt(
    map.get(RECRUITMENT_SETTING_KEYS.RETENTION_YEARS) || "",
    10,
  );
  const versionParsed = parseInt(
    map.get(RECRUITMENT_SETTING_KEYS.CONSENT_VERSION) || "",
    10,
  );

  let emailTemplates = DEFAULT_RECRUITMENT_EMAIL_TEMPLATES;
  const rawTemplates = map.get(RECRUITMENT_SETTING_KEYS.EMAIL_TEMPLATES);
  if (rawTemplates) {
    try {
      const parsed = JSON.parse(rawTemplates) as Partial<RecruitmentEmailTemplates>;
      emailTemplates = {
        received: parsed.received || DEFAULT_RECRUITMENT_EMAIL_TEMPLATES.received,
        interview: parsed.interview || DEFAULT_RECRUITMENT_EMAIL_TEMPLATES.interview,
        rejected: parsed.rejected || DEFAULT_RECRUITMENT_EMAIL_TEMPLATES.rejected,
        outreach: parsed.outreach || DEFAULT_RECRUITMENT_EMAIL_TEMPLATES.outreach,
      };
    } catch {
      emailTemplates = DEFAULT_RECRUITMENT_EMAIL_TEMPLATES;
    }
  }

  let defaultPositions = DEFAULT_RECRUITMENT_POSITIONS;
  const rawPositions = map.get(RECRUITMENT_SETTING_KEYS.DEFAULT_POSITIONS);
  if (rawPositions) {
    try {
      const parsed = JSON.parse(rawPositions);
      if (Array.isArray(parsed)) {
        defaultPositions = parsed.filter((x): x is string => typeof x === "string");
      }
    } catch {
      defaultPositions = DEFAULT_RECRUITMENT_POSITIONS;
    }
  }

  return {
    retentionYears:
      !Number.isNaN(retentionParsed) && retentionParsed >= 1 && retentionParsed <= 10
        ? retentionParsed
        : DEFAULT_RETENTION_YEARS,
    consentText: map.get(RECRUITMENT_SETTING_KEYS.CONSENT_TEXT) || DEFAULT_CONSENT_TEXT,
    consentVersion: !Number.isNaN(versionParsed) && versionParsed >= 1 ? versionParsed : 1,
    contactEmail:
      map.get(RECRUITMENT_SETTING_KEYS.CONTACT_EMAIL) || DEFAULT_RECRUITMENT_CONTACT_EMAIL,
    emailTemplates,
    defaultPositions,
  };
}
