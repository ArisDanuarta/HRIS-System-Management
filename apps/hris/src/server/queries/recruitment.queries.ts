import { headers } from "next/headers";
import { prisma, Prisma } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, can, ForbiddenError, AuthContext } from "@pspk/rbac";
import {
  DEFAULT_CONSENT_TEXT,
  DEFAULT_RECRUITMENT_CONTACT_EMAIL,
  DEFAULT_RECRUITMENT_EMAIL_TEMPLATES,
  DEFAULT_RECRUITMENT_POSITIONS,
  JobFormSchema,
  RECRUITMENT_SETTING_KEYS,
  RecruitmentEmailTemplates,
} from "../../lib/recruitment-constants";
import {
  DEFAULT_RETENTION_YEARS,
  TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES,
} from "../../lib/talent-pool-constants";
import {
  ApplicationListFilterInput,
  applicationListFilterSchema,
  normalizeJobFormSchema,
} from "../schemas/recruitment.schema";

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

function activeJobApplicationFilter(includeArchived = false): Prisma.ApplicationWhereInput {
  return includeArchived ? {} : { jobOpening: { status: { not: "ARCHIVED" } } };
}

export async function getRecruitmentSummary(
  authCtx: AuthContext,
): Promise<RecruitmentSummaryData> {
  assertCan(authCtx, "hris.recruitment.read:all");

  const now = new Date();
  const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const activeJobFilter = activeJobApplicationFilter(false);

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
    prisma.application.count({ where: { readAt: null, ...activeJobFilter } }),
    prisma.application.count({
      where: {
        stage: { in: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"] },
        ...activeJobFilter,
      },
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
      where: { readAt: null, ...activeJobFilter },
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
    statusFilter === "WITH_ARCHIVED"
      ? {}
      : statusFilter && statusFilter !== "ALL"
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
  if (!can(authCtx, "hris.recruitment.read:all")) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }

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

export interface ApplicationBoardItem {
  id: string;
  jobOpeningId: string;
  jobTitle: string;
  jobSlug: string;
  jobStatus: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  candidatePhone: string | null;
  highestEducation: string | null;
  institution: string | null;
  yearsOfExperience: number | null;
  linkedEmployeeId: string | null;
  doNotContact: boolean;
  stage: string;
  stageChangedAt: Date | null;
  submittedAt: Date;
  readAt: Date | null;
  outcomeReason: string | null;
  internalNotes: string | null;
  formVersion: number;
  documentsCount: number;
  interviewsCount: number;
  assignedReviewerId: string | null;
  assignedReviewerName: string | null;
  assignedReviewerAt: Date | null;
}

export interface ApplicationsBoardData {
  items: ApplicationBoardItem[];
  totalCount: number;
  countsByStage: Record<string, number>;
  jobOptions: Array<{ id: string; title: string; status: string }>;
}

export interface ApplicationDetailData {
  id: string;
  stage: string;
  stageChangedAt: Date | null;
  submittedAt: Date;
  readAt: Date | null;
  outcomeReason: string | null;
  internalNotes: string | null;
  notes: string | null;
  formVersion: number;
  answers: Record<string, unknown>;
  consentGivenAt: Date | null;
  consentVersion: number | null;
  assignedReviewer: {
    id: string;
    fullName: string;
    positionTitle: string | null;
  } | null;
  assignedReviewerAt: Date | null;
  jobOpening: {
    id: string;
    title: string;
    slug: string;
    status: string;
    formSchema: JobFormSchema;
  };
  candidate: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
    domicileCity: string | null;
    highestEducation: string | null;
    institution: string | null;
    major: string | null;
    graduationYear: number | null;
    yearsOfExperience: number | null;
    currentTitle: string | null;
    currentCompany: string | null;
    linkedinUrl: string | null;
    portfolioUrl: string | null;
    availabilityStatus: string;
    doNotContact: boolean;
    linkedEmployeeId: string | null;
    workExperiences: Array<{
      id: string;
      companyName: string;
      jobTitle: string;
      startDate: Date | null;
      endDate: Date | null;
      isCurrent: boolean;
      description: string | null;
    }>;
  };
  documents: Array<{
    id: string;
    category: string;
    title: string;
    fileName: string;
    fileKey: string;
    fileSize: number;
    mimeType: string;
    createdAt: Date;
  }>;
  interviews: Array<{
    id: string;
    scheduledAt: Date;
    interviewerId: string;
    interviewerName: string;
    notes: string | null;
    score: number | null;
    createdAt: Date;
  }>;
  stageHistory: Array<{
    id: string;
    action: string;
    actorEmail: string | null;
    createdAt: Date;
    beforeStage: string | null;
    afterStage: string | null;
    outcomeReason: string | null;
  }>;
}

export interface InterviewerOption {
  id: string;
  fullName: string;
  positionTitle: string | null;
}

export interface CandidateOnboardingPrefill {
  candidateId: string;
  applicationId: string | null;
  applicationTitle: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  domicileCity: string | null;
  highestEducation: string | null;
  institution: string | null;
  major: string | null;
  graduationYear: number | null;
  linkedEmployeeId: string | null;
  workExperiences: Array<{
    companyName: string;
    jobTitle: string;
    startDate: Date | null;
    endDate: Date | null;
    isCurrent: boolean;
    description: string | null;
  }>;
  whitelistedDocuments: Array<{
    id: string;
    category: string;
    title: string;
    fileName: string;
    fileKey: string;
  }>;
}

export async function getApplicationsBoardData(
  authCtx: AuthContext,
  rawFilter: Partial<ApplicationListFilterInput> = {},
): Promise<ApplicationsBoardData> {
  const canReadAll = can(authCtx, "hris.recruitment.read:all");
  if (!canReadAll) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const filter = applicationListFilterSchema.parse(rawFilter);

  const where: Prisma.ApplicationWhereInput = {};
  if (filter.jobOpeningId && filter.jobOpeningId !== "ALL") {
    where.jobOpeningId = filter.jobOpeningId;
  } else if (!filter.includeArchived) {
    Object.assign(where, activeJobApplicationFilter(false));
  }
  if (filter.stage && filter.stage !== "ALL") {
    where.stage = filter.stage as Prisma.EnumApplicationStageFilter<"Application">;
  }
  if (filter.unreadOnly) {
    where.readAt = null;
  }

  const assignedReviewerScopeId = !canReadAll ? authCtx.employeeId || "__NONE__" : null;
  if (assignedReviewerScopeId) {
    where.assignedReviewerId = assignedReviewerScopeId;
  } else if (filter.assignedReviewerId === "UNASSIGNED") {
    where.assignedReviewerId = null;
  } else if (filter.assignedReviewerId && filter.assignedReviewerId !== "ALL") {
    where.assignedReviewerId = filter.assignedReviewerId;
  }

  if (filter.q.trim()) {
    const keyword = filter.q.trim();
    where.OR = [
      { candidate: { fullName: { contains: keyword, mode: "insensitive" } } },
      { candidate: { email: { contains: keyword, mode: "insensitive" } } },
      { jobOpening: { title: { contains: keyword, mode: "insensitive" } } },
    ];
  }

  const countWhere: Prisma.ApplicationWhereInput =
    filter.jobOpeningId && filter.jobOpeningId !== "ALL"
      ? { jobOpeningId: filter.jobOpeningId }
      : activeJobApplicationFilter(filter.includeArchived);
  if (assignedReviewerScopeId) {
    countWhere.assignedReviewerId = assignedReviewerScopeId;
  }

  const skip = (filter.page - 1) * filter.pageSize;

  const [applications, totalCount, groupedStages, jobOptions] = await Promise.all([
    prisma.application.findMany({
      where,
      orderBy: [{ submittedAt: "desc" }],
      skip,
      take: filter.pageSize,
      include: {
        jobOpening: { select: { id: true, title: true, slug: true, status: true } },
        assignedReviewer: { select: { id: true, fullName: true } },
        candidate: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            highestEducation: true,
            institution: true,
            yearsOfExperience: true,
            linkedEmployeeId: true,
            doNotContact: true,
            _count: { select: { documents: true } },
          },
        },
        _count: { select: { interviews: true } },
      },
    }),
    prisma.application.count({ where }),
    prisma.application.groupBy({
      by: ["stage"],
      where: countWhere,
      _count: { _all: true },
    }),
    prisma.jobOpening.findMany({
      where: {
        ...(filter.includeArchived ? {} : { status: { not: "ARCHIVED" } }),
        ...(assignedReviewerScopeId
          ? { applications: { some: { assignedReviewerId: assignedReviewerScopeId } } }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, status: true },
    }),
  ]);

  const countsByStage: Record<string, number> = {
    APPLIED: 0,
    SCREENING: 0,
    INTERVIEW: 0,
    OFFER: 0,
    HIRED: 0,
    REJECTED: 0,
    WITHDRAWN: 0,
  };
  for (const row of groupedStages) {
    countsByStage[row.stage] = row._count._all;
  }

  return {
    items: applications.map((a) => ({
      id: a.id,
      jobOpeningId: a.jobOpening.id,
      jobTitle: a.jobOpening.title,
      jobSlug: a.jobOpening.slug,
      jobStatus: a.jobOpening.status,
      candidateId: a.candidate.id,
      candidateName: a.candidate.fullName,
      candidateEmail: a.candidate.email,
      candidatePhone: a.candidate.phone,
      highestEducation: a.candidate.highestEducation,
      institution: a.candidate.institution,
      yearsOfExperience: a.candidate.yearsOfExperience,
      linkedEmployeeId: a.candidate.linkedEmployeeId,
      doNotContact: a.candidate.doNotContact,
      stage: a.stage,
      stageChangedAt: a.stageChangedAt,
      submittedAt: a.submittedAt,
      readAt: a.readAt,
      outcomeReason: a.outcomeReason,
      internalNotes: a.internalNotes,
      formVersion: a.formVersion,
      documentsCount: a.candidate._count.documents,
      interviewsCount: a._count.interviews,
      assignedReviewerId: a.assignedReviewer?.id ?? null,
      assignedReviewerName: a.assignedReviewer?.fullName ?? null,
      assignedReviewerAt: a.assignedReviewerAt ?? null,
    })),
    totalCount,
    countsByStage,
    jobOptions,
  };
}

export async function getApplicationDetail(
  authCtx: AuthContext,
  applicationId: string,
): Promise<ApplicationDetailData | null> {
  const canReadAll = can(authCtx, "hris.recruitment.read:all");
  if (!canReadAll) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }

  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    include: {
      jobOpening: {
        select: { id: true, title: true, slug: true, status: true, formSchema: true },
      },
      assignedReviewer: {
        select: {
          id: true,
          fullName: true,
          currentPosition: { select: { title: true } },
        },
      },
      candidate: {
        include: {
          workExperiences: { orderBy: { startDate: "desc" } },
          documents: { orderBy: { createdAt: "desc" } },
        },
      },
      interviews: { orderBy: { scheduledAt: "desc" } },
    },
  });

  if (!app) return null;
  if (!canReadAll && (!authCtx.employeeId || app.assignedReviewerId !== authCtx.employeeId)) {
    throw new ForbiddenError("Anda hanya dapat melihat detail pelamar yang ditugaskan kepada Anda.");
  }

  const interviewerIds = Array.from(new Set(app.interviews.map((i) => i.interviewerId)));
  const [interviewers, auditRows] = await Promise.all([
    interviewerIds.length > 0
      ? prisma.employee.findMany({
          where: { id: { in: interviewerIds } },
          select: { id: true, fullName: true },
        })
      : Promise.resolve([]),
    prisma.auditLog.findMany({
      where: {
        entityType: "Application",
        entityId: app.id,
        action: { in: ["PUBLIC_APPLICATION_SUBMIT", "CHANGE_APPLICATION_STAGE", "BULK_CHANGE_APPLICATION_STAGE"] },
      },
      orderBy: { occurredAt: "desc" },
      take: 25,
      select: {
        id: true,
        action: true,
        actorEmail: true,
        occurredAt: true,
        before: true,
        after: true,
      },
    }),
  ]);

  const interviewerMap = new Map(interviewers.map((emp) => [emp.id, emp.fullName]));

  const rawAnswers =
    app.answers && typeof app.answers === "object" && !Array.isArray(app.answers)
      ? (app.answers as Record<string, unknown>)
      : {};

  return {
    id: app.id,
    stage: app.stage,
    stageChangedAt: app.stageChangedAt,
    submittedAt: app.submittedAt,
    readAt: app.readAt,
    outcomeReason: app.outcomeReason,
    internalNotes: app.internalNotes,
    notes: app.notes,
    formVersion: app.formVersion,
    answers: rawAnswers,
    consentGivenAt: app.consentGivenAt,
    consentVersion: app.consentVersion,
    assignedReviewer: app.assignedReviewer
      ? {
          id: app.assignedReviewer.id,
          fullName: app.assignedReviewer.fullName,
          positionTitle: app.assignedReviewer.currentPosition?.title || null,
        }
      : null,
    assignedReviewerAt: app.assignedReviewerAt,
    jobOpening: {
      id: app.jobOpening.id,
      title: app.jobOpening.title,
      slug: app.jobOpening.slug,
      status: app.jobOpening.status,
      formSchema: normalizeJobFormSchema(app.jobOpening.formSchema),
    },
    candidate: {
      id: app.candidate.id,
      fullName: app.candidate.fullName,
      email: app.candidate.email,
      phone: app.candidate.phone,
      domicileCity: app.candidate.domicileCity,
      highestEducation: app.candidate.highestEducation,
      institution: app.candidate.institution,
      major: app.candidate.major,
      graduationYear: app.candidate.graduationYear,
      yearsOfExperience: app.candidate.yearsOfExperience,
      currentTitle: app.candidate.currentTitle,
      currentCompany: app.candidate.currentCompany,
      linkedinUrl: app.candidate.linkedinUrl,
      portfolioUrl: app.candidate.portfolioUrl,
      availabilityStatus: app.candidate.availabilityStatus,
      doNotContact: app.candidate.doNotContact,
      linkedEmployeeId: app.candidate.linkedEmployeeId,
      workExperiences: app.candidate.workExperiences.map((we) => ({
        id: we.id,
        companyName: we.companyName,
        jobTitle: we.jobTitle,
        startDate: we.startDate,
        endDate: we.endDate,
        isCurrent: we.isCurrent,
        description: we.description,
      })),
    },
    documents: app.candidate.documents.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      createdAt: d.createdAt,
    })),
    interviews: app.interviews.map((iv) => ({
      id: iv.id,
      scheduledAt: iv.scheduledAt,
      interviewerId: iv.interviewerId,
      interviewerName: interviewerMap.get(iv.interviewerId) || "Pewawancara Internal",
      notes: iv.notes,
      score: iv.score !== null ? Number(iv.score) : null,
      createdAt: iv.createdAt,
    })),
    stageHistory: auditRows.map((row) => {
      const beforeObj =
        row.before && typeof row.before === "object" && !Array.isArray(row.before)
          ? (row.before as Record<string, unknown>)
          : {};
      const afterObj =
        row.after && typeof row.after === "object" && !Array.isArray(row.after)
          ? (row.after as Record<string, unknown>)
          : {};
      return {
        id: row.id,
        action: row.action,
        actorEmail: row.actorEmail,
        createdAt: row.occurredAt,
        beforeStage: typeof beforeObj.stage === "string" ? beforeObj.stage : null,
        afterStage: typeof afterObj.stage === "string" ? afterObj.stage : null,
        outcomeReason:
          typeof afterObj.outcomeReason === "string" ? afterObj.outcomeReason : null,
      };
    }),
  };
}

export async function getActiveInterviewerOptions(
  authCtx: AuthContext,
): Promise<InterviewerOption[]> {
  if (!can(authCtx, "hris.recruitment.read:all")) {
    assertCan(authCtx, "hris.recruitment.review:assigned");
  }
  const rows = await prisma.employee.findMany({
    where: { deletedAt: null, status: "ACTIVE" },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      fullName: true,
      currentPosition: { select: { title: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    fullName: r.fullName,
    positionTitle: r.currentPosition?.title || null,
  }));
}

export async function getCandidatePrefillForOnboarding(
  candidateId: string,
  applicationId?: string | null,
  authCtx?: AuthContext,
): Promise<CandidateOnboardingPrefill | null> {
  let resolvedAuthCtx = authCtx;
  if (!resolvedAuthCtx) {
    const session = await getSession(await headers());
    if (!session?.user) {
      throw new ForbiddenError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
    }
    resolvedAuthCtx = (await getAuthContext(session.user.id)) ?? undefined;
    if (!resolvedAuthCtx) {
      throw new ForbiddenError("Akses ditolak: konteks otorisasi tidak ditemukan.");
    }
  }

  if (
    !can(resolvedAuthCtx, "hris.recruitment.read:all") &&
    !can(resolvedAuthCtx, "hris.employee.write:all")
  ) {
    assertCan(resolvedAuthCtx, "hris.recruitment.read:all");
  }

  const candidate = await prisma.candidate.findFirst({
    where: { id: candidateId, deletedAt: null },
    include: {
      workExperiences: { orderBy: { startDate: "desc" } },
      documents: {
        where: { category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] } },
        orderBy: { createdAt: "desc" },
      },
      applications: {
        orderBy: { submittedAt: "desc" },
        include: { jobOpening: { select: { title: true } } },
      },
    },
  });

  if (!candidate) return null;

  const targetApp =
    (applicationId
      ? candidate.applications.find((a) => a.id === applicationId)
      : candidate.applications[0]) || null;

  return {
    candidateId: candidate.id,
    applicationId: targetApp?.id || null,
    applicationTitle: targetApp?.jobOpening.title || null,
    fullName: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone,
    domicileCity: candidate.domicileCity,
    highestEducation: candidate.highestEducation,
    institution: candidate.institution,
    major: candidate.major,
    graduationYear: candidate.graduationYear,
    linkedEmployeeId: candidate.linkedEmployeeId,
    workExperiences: candidate.workExperiences.map((we) => ({
      companyName: we.companyName,
      jobTitle: we.jobTitle,
      startDate: we.startDate,
      endDate: we.endDate,
      isCurrent: we.isCurrent,
      description: we.description,
    })),
    whitelistedDocuments: candidate.documents.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      fileKey: d.fileKey,
    })),
  };
}
