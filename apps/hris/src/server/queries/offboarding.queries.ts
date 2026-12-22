import {
  prisma,
  type OffboardingStatus,
  type OffboardingType,
  type Prisma,
} from "@pspk/db";
import { ACTIVE_OFFBOARDING_STATUSES } from "../services/offboarding/exit.service";
import {
  evaluateCredentialSyncStatus,
  type CredentialSyncInfo,
} from "../services/offboarding/it-credential-sync";

const EMPLOYEE_MINI_SELECT = {
  id: true,
  employeeNo: true,
  fullName: true,
  joinDate: true,
  status: true,
  currentDepartment: { select: { id: true, name: true } },
  currentPosition: { select: { id: true, title: true } },
} satisfies Prisma.EmployeeSelect;

const HANDOVER_ITEM_SELECT = {
  id: true,
  caseId: true,
  subject: true,
  projectLeader: true,
  jobDesc: true,
  outputDetail: true,
  outputLocation: true,
  followUp: true,
  receiverId: true,
  receiver: { select: { id: true, fullName: true, employeeNo: true } },
  status: true,
  reviewNote: true,
  verifiedById: true,
  verifiedAt: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.HandoverItemSelect;

const CLEARANCE_ITEM_SELECT = {
  id: true,
  caseId: true,
  source: true,
  responsible: true,
  refId: true,
  title: true,
  detail: true,
  status: true,
  doneById: true,
  doneAt: true,
  note: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClearanceItemSelect;

const DOCUMENT_SELECT = {
  id: true,
  caseId: true,
  category: true,
  fileName: true,
  fileKey: true,
  fileSize: true,
  mimeType: true,
  sha256: true,
  uploadedById: true,
  createdAt: true,
} satisfies Prisma.OffboardingDocumentSelect;

const EVENT_SELECT = {
  id: true,
  caseId: true,
  actorId: true,
  action: true,
  fromStatus: true,
  toStatus: true,
  note: true,
  createdAt: true,
} satisfies Prisma.OffboardingEventSelect;

/**
 * Field dasar yang boleh dilihat oleh atasan (TANPA feedback*, TANPA exitInterview, TANPA interviewerNote).
 */
const MANAGER_CASE_SELECT = {
  id: true,
  employeeId: true,
  type: true,
  template: true,
  status: true,
  approverManagerId: true,
  managerSkipped: true,
  managerObjectionNote: true,
  approvalMode: true,
  finalApproverId: true,
  finalApprovedById: true,
  finalApprovedAt: true,
  submittedAt: true,
  requestedLastDate: true,
  reasonNote: true,
  noticeWaivedById: true,
  noticeWaivedAt: true,
  noticeWaiverReason: true,
  handoverSkippedReason: true,
  handoverSkippedById: true,
  handoverSkippedAt: true,
  managerDecidedById: true,
  managerDecidedAt: true,
  hrDecidedById: true,
  hrDecidedAt: true,
  exitAppliedAt: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  employee: { select: EMPLOYEE_MINI_SELECT },
  approverManager: { select: EMPLOYEE_MINI_SELECT },
  finalApprover: { select: EMPLOYEE_MINI_SELECT },
  handoverItems: {
    select: HANDOVER_ITEM_SELECT,
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
  },
  clearanceItems: {
    select: CLEARANCE_ITEM_SELECT,
    orderBy: [{ source: "asc" as const }, { createdAt: "asc" as const }],
  },
  documents: {
    select: DOCUMENT_SELECT,
    orderBy: { createdAt: "desc" as const },
  },
  events: {
    select: EVENT_SELECT,
    orderBy: { createdAt: "desc" as const },
  },
} satisfies Prisma.OffboardingCaseSelect;

/**
 * Field untuk pengesah akhir: menyertakan umpan balik, TANPA exitInterview dan TANPA interviewerNote.
 */
const FINAL_APPROVER_CASE_SELECT = {
  ...MANAGER_CASE_SELECT,
  finalApprovalNote: true,
  feedbackLearning: true,
  feedbackImprovement: true,
  feedbackSkippedReason: true,
  feedbackSkippedById: true,
  feedbackSkippedAt: true,
} satisfies Prisma.OffboardingCaseSelect;

/**
 * Field untuk pemilik kasus: menyertakan umpan balik & jawaban exit interview sendiri,
 * TANPA interviewerNote.
 */
const OWNER_CASE_SELECT = {
  ...FINAL_APPROVER_CASE_SELECT,
  interviewSkippedReason: true,
  interviewSkippedById: true,
  interviewSkippedAt: true,
  exitInterview: {
    select: {
      id: true,
      caseId: true,
      reason: true,
      explanation: true,
      suggestions: true,
      submittedAt: true,
      scheduledAt: true,
      interviewerId: true,
      interviewer: { select: { id: true, fullName: true } },
      completedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.OffboardingCaseSelect;

/**
 * Field lengkap untuk HR: menyertakan seluruh data termasuk interviewerNote & penanda ikatan dinas.
 */
const HR_CASE_SELECT = {
  ...FINAL_APPROVER_CASE_SELECT,
  hasServiceBond: true,
  finalApprovalNotifyEmployeeId: true,
  attentionNotifiedAt: true,
  completedById: true,
  createdById: true,
  interviewSkippedReason: true,
  interviewSkippedById: true,
  interviewSkippedAt: true,
  exitInterview: {
    select: {
      id: true,
      caseId: true,
      reason: true,
      explanation: true,
      suggestions: true,
      submittedAt: true,
      scheduledAt: true,
      interviewerId: true,
      interviewer: { select: { id: true, fullName: true, employeeNo: true } },
      interviewerNote: true,
      completedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.OffboardingCaseSelect;

/**
 * Mengambil kasus offboarding terbaru milik pegawai sendiri (tanpa catatan pewawancara HR).
 */
export async function getMyOffboardingCase(actorEmployeeId: string) {
  return prisma.offboardingCase.findFirst({
    where: { employeeId: actorEmployeeId },
    orderBy: { createdAt: "desc" },
    select: OWNER_CASE_SELECT,
  });
}

/**
 * Mengambil riwayat seluruh kasus offboarding milik pegawai sendiri (ringkas).
 */
export async function getMyOffboardingHistory(actorEmployeeId: string) {
  return prisma.offboardingCase.findMany({
    where: { employeeId: actorEmployeeId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      type: true,
      status: true,
      submittedAt: true,
      requestedLastDate: true,
      exitAppliedAt: true,
      completedAt: true,
    },
  });
}

/**
 * Mengambil daftar kasus bawahan langsung untuk atasan peninjau (tanpa data rahasia).
 */
export async function getManagerOffboardingTasks(actorEmployeeId: string) {
  return prisma.offboardingCase.findMany({
    where: {
      approverManagerId: actorEmployeeId,
      employeeId: { not: actorEmployeeId },
      status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
    },
    orderBy: [{ requestedLastDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      employeeId: true,
      type: true,
      template: true,
      status: true,
      submittedAt: true,
      requestedLastDate: true,
      reasonNote: true,
      managerObjectionNote: true,
      exitAppliedAt: true,
      employee: { select: EMPLOYEE_MINI_SELECT },
      handoverItems: {
        select: { id: true, status: true },
      },
    },
  });
}

/**
 * Mengambil detail satu kasus bawahan untuk atasan (tanpa umpan balik & exit interview).
 */
export async function getManagerOffboardingCase(caseId: string, actorEmployeeId: string) {
  return prisma.offboardingCase.findFirst({
    where: {
      id: caseId,
      approverManagerId: actorEmployeeId,
      employeeId: { not: actorEmployeeId },
    },
    select: MANAGER_CASE_SELECT,
  });
}

/**
 * Mengambil daftar kasus menunggu pengesahan yang ditugaskan kepada pengesah akhir.
 */
export async function getFinalApproverTasks(actorEmployeeId: string) {
  return prisma.offboardingCase.findMany({
    where: {
      finalApproverId: actorEmployeeId,
      employeeId: { not: actorEmployeeId },
      status: "PENDING_APPROVAL",
    },
    orderBy: [{ requestedLastDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      employeeId: true,
      type: true,
      template: true,
      status: true,
      submittedAt: true,
      requestedLastDate: true,
      reasonNote: true,
      exitAppliedAt: true,
      employee: { select: EMPLOYEE_MINI_SELECT },
      approverManager: { select: { id: true, fullName: true } },
    },
  });
}

/**
 * Mengambil detail kasus untuk pengesah akhir (dengan umpan balik, tanpa exit interview).
 */
export async function getFinalApproverCase(caseId: string, actorEmployeeId: string) {
  return prisma.offboardingCase.findFirst({
    where: {
      id: caseId,
      finalApproverId: actorEmployeeId,
      employeeId: { not: actorEmployeeId },
    },
    select: FINAL_APPROVER_CASE_SELECT,
  });
}

/**
 * Mengambil detail kasus lihat-saja bagi penerima pemberitahuan pengesahan HR langsung
 * (dengan umpan balik, TANPA exitInterview dan TANPA interviewerNote).
 */
export async function getNotifyRecipientOffboardingCase(
  caseId: string,
  actorEmployeeId: string,
) {
  return prisma.offboardingCase.findFirst({
    where: {
      id: caseId,
      finalApprovalNotifyEmployeeId: actorEmployeeId,
      employeeId: { not: actorEmployeeId },
    },
    select: FINAL_APPROVER_CASE_SELECT,
  });
}

/**
 * Mengambil detail kasus lihat-saja bagi pewawancara exit interview non-HR
 * (TANPA umpan balik, TANPA jawaban exitInterview, dan TANPA interviewerNote).
 */
export async function getInterviewerOffboardingCase(caseId: string, actorEmployeeId: string) {
  return prisma.offboardingCase.findFirst({
    where: {
      id: caseId,
      employeeId: { not: actorEmployeeId },
      exitInterview: {
        is: { interviewerId: actorEmployeeId },
      },
    },
    select: {
      ...MANAGER_CASE_SELECT,
      exitInterview: {
        select: {
          scheduledAt: true,
          completedAt: true,
        },
      },
    },
  });
}

/**
 * Memeriksa keterkaitan pegawai non-HR pada sebuah kasus untuk menentukan tujuan pengalihan rute.
 */
export async function getOffboardingNonHrAccessTarget(
  caseId: string,
  actorEmployeeId: string,
): Promise<"/resign-saya" | `/persetujuan-offboarding/${string}` | null> {
  const row = await prisma.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      employeeId: true,
      approverManagerId: true,
      finalApproverId: true,
      finalApprovalNotifyEmployeeId: true,
      exitInterview: { select: { interviewerId: true } },
    },
  });
  if (!row) return null;
  if (row.employeeId === actorEmployeeId) return "/resign-saya";
  if (
    row.approverManagerId === actorEmployeeId ||
    row.finalApproverId === actorEmployeeId ||
    row.finalApprovalNotifyEmployeeId === actorEmployeeId ||
    row.exitInterview?.interviewerId === actorEmployeeId
  ) {
    return `/persetujuan-offboarding/${row.id}`;
  }
  return null;
}

export interface HrOffboardingListFilters {
  status?: OffboardingStatus | "ACTIVE" | "ALL";
  type?: OffboardingType | "ALL";
  search?: string;
  needsAttentionOnly?: boolean;
}

export interface HrOffboardingPagination {
  page?: number;
  limit?: number;
}

/**
 * Mengambil daftar seluruh kasus offboarding untuk portal HR dengan filter dan paginasi.
 */
export async function getHrOffboardingList(
  filters: HrOffboardingListFilters = {},
  pagination: HrOffboardingPagination = {},
) {
  const page = Math.max(1, pagination.page ?? 1);
  const limit = Math.min(100, Math.max(1, pagination.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.OffboardingCaseWhereInput = {};

  if (filters.status && filters.status !== "ALL") {
    if (filters.status === "ACTIVE") {
      where.status = { in: [...ACTIVE_OFFBOARDING_STATUSES] };
    } else {
      where.status = filters.status;
    }
  }

  if (filters.type && filters.type !== "ALL") {
    where.type = filters.type;
  }

  if (filters.needsAttentionOnly) {
    where.status = { in: [...ACTIVE_OFFBOARDING_STATUSES] };
    where.OR = [
      { exitAppliedAt: { not: null } },
      { managerSkipped: true, status: "PENDING_HR" },
      { attentionNotifiedAt: { not: null } },
    ];
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    where.employee = {
      OR: [
        { fullName: { contains: trimmedSearch, mode: "insensitive" } },
        { employeeNo: { contains: trimmedSearch, mode: "insensitive" } },
      ],
    };
  }

  const [total, items] = await Promise.all([
    prisma.offboardingCase.count({ where }),
    prisma.offboardingCase.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ requestedLastDate: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        employeeId: true,
        type: true,
        template: true,
        status: true,
        managerSkipped: true,
        managerObjectionNote: true,
        approvalMode: true,
        submittedAt: true,
        requestedLastDate: true,
        exitAppliedAt: true,
        attentionNotifiedAt: true,
        completedAt: true,
        updatedAt: true,
        employee: { select: EMPLOYEE_MINI_SELECT },
        approverManager: { select: { id: true, fullName: true } },
        finalApprover: { select: { id: true, fullName: true } },
      },
    }),
  ]);

  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

/**
 * Mengambil detail lengkap satu kasus offboarding untuk HR.
 */
export async function getHrOffboardingCase(caseId: string) {
  return prisma.offboardingCase.findUnique({
    where: { id: caseId },
    select: HR_CASE_SELECT,
  });
}

/**
 * Mengambil daftar item fasilitas yang menjadi tanggung jawab Admin IT (halaman Tugas IT),
 * dilengkapi status sinkronisasi metadata kredensial dari System Management.
 * Tidak pernah memuat alasan resign, umpan balik, exit interview, maupun passwordEnc.
 */
export async function getItClearanceTasks() {
  const rows =
    (await prisma.clearanceItem.findMany({
      where: {
        responsible: "IT",
        status: "PENDING",
        case: {
          status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
        },
      },
      orderBy: [{ case: { requestedLastDate: "asc" } }, { createdAt: "asc" }],
      select: {
        id: true,
        caseId: true,
        source: true,
        responsible: true,
        refId: true,
        title: true,
        detail: true,
        status: true,
        note: true,
        createdAt: true,
        case: {
          select: {
            id: true,
            status: true,
            submittedAt: true,
            requestedLastDate: true,
            exitAppliedAt: true,
            employee: {
              select: {
                id: true,
                fullName: true,
                employeeNo: true,
                currentDepartment: { select: { name: true } },
              },
            },
          },
        },
      },
    })) ?? [];

  const credIds = Array.from(
    new Set(
      rows
        .filter((row) => row.source === "CREDENTIAL" && typeof row.refId === "string" && row.refId.length > 0)
        .map((row) => row.refId as string),
    ),
  );

  const credMap = new Map<
    string,
    {
      id: string;
      picEmployeeId: string | null;
      isActive: boolean;
      lastRotatedAt: Date | null;
      picEmployee: { fullName: string } | null;
    }
  >();

  if (credIds.length > 0) {
    const credRows =
      (await prisma.credential.findMany({
        where: { id: { in: credIds } },
        select: {
          id: true,
          picEmployeeId: true,
          isActive: true,
          lastRotatedAt: true,
          picEmployee: {
            select: { fullName: true },
          },
        },
      })) ?? [];

    for (const c of credRows) {
      credMap.set(c.id, c);
    }
  }

  return rows.map((row) => {
    let credentialSync: CredentialSyncInfo | null = null;
    if (row.source === "CREDENTIAL" && row.refId) {
      const cred = credMap.get(row.refId) ?? null;
      credentialSync = evaluateCredentialSyncStatus({
        offboardingEmployeeId: row.case.employee.id,
        offboardingEmployeeName: row.case.employee.fullName,
        referenceDate: row.case.submittedAt ?? row.createdAt,
        credential: cred
          ? {
              picEmployeeId: cred.picEmployeeId,
              picEmployeeName: cred.picEmployee?.fullName ?? null,
              isActive: cred.isActive,
              lastRotatedAt: cred.lastRotatedAt,
            }
          : null,
      });
    }

    return {
      ...row,
      credentialSync,
    };
  });
}

/**
 * Menghitung jumlah tugas offboarding aktif untuk menampilkan menu Persetujuan secara dinamis.
 */
export async function getOffboardingTaskCount(
  actorEmployeeId: string,
): Promise<{ asManager: number; asFinalApprover: number }> {
  const [asManager, asFinalApprover] = await Promise.all([
    prisma.offboardingCase.count({
      where: {
        approverManagerId: actorEmployeeId,
        employeeId: { not: actorEmployeeId },
        status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
      },
    }),
    prisma.offboardingCase.count({
      where: {
        finalApproverId: actorEmployeeId,
        employeeId: { not: actorEmployeeId },
        status: "PENDING_APPROVAL",
      },
    }),
  ]);

  return { asManager, asFinalApprover };
}

export interface FinalApproverCandidate {
  id: string;
  fullName: string;
  employeeNo: string;
  departmentName: string | null;
  positionTitle: string | null;
  recommendationTier: 1 | 2 | 3 | 4;
}

/**
 * Mengambil kandidat pengesah akhir (karyawan aktif berakun aktif, bukan pemohon),
 * diurutkan: (1) departemen LEADERSHIP/GOVERNANCE, (2) tanpa atasan berbawahan,
 * (3) kepala unit (isUnitHead), (4) karyawan aktif berakun lainnya.
 */
export async function getFinalApproverCandidates(
  excludeEmployeeId: string,
  search?: string,
): Promise<FinalApproverCandidate[]> {
  const trimmedSearch = search?.trim();

  const employees = await prisma.employee.findMany({
    where: {
      id: { not: excludeEmployeeId },
      deletedAt: null,
      status: { in: ["ACTIVE", "PROBATION"] },
      userId: { not: null },
      user: { isActive: true },
      ...(trimmedSearch
        ? {
            OR: [
              { fullName: { contains: trimmedSearch, mode: "insensitive" } },
              { employeeNo: { contains: trimmedSearch, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      managerId: true,
      currentDepartment: { select: { name: true, type: true } },
      currentPosition: { select: { title: true, isUnitHead: true } },
      _count: {
        select: {
          directReports: {
            where: { deletedAt: null, status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
          },
        },
      },
    },
    orderBy: { fullName: "asc" },
  });

  const mapped: FinalApproverCandidate[] = employees.map((emp) => {
    const deptType = emp.currentDepartment?.type;
    let tier: 1 | 2 | 3 | 4 = 4;
    if (deptType === "LEADERSHIP" || deptType === "GOVERNANCE") {
      tier = 1;
    } else if (!emp.managerId && emp._count.directReports > 0) {
      tier = 2;
    } else if (emp.currentPosition?.isUnitHead) {
      tier = 3;
    }

    return {
      id: emp.id,
      fullName: emp.fullName,
      employeeNo: emp.employeeNo,
      departmentName: emp.currentDepartment?.name ?? null,
      positionTitle: emp.currentPosition?.title ?? null,
      recommendationTier: tier,
    };
  });

  mapped.sort((a, b) => {
    if (a.recommendationTier !== b.recommendationTier) {
      return a.recommendationTier - b.recommendationTier;
    }
    return a.fullName.localeCompare(b.fullName, "id");
  });

  return mapped;
}

/**
 * Mengambil ID pengesah terakhir yang dipilih HR pada mode DELEGATED sebagai default berikutnya.
 */
export async function getLastSelectedFinalApproverId(): Promise<string | null> {
  const latest = await prisma.offboardingCase.findFirst({
    where: {
      approvalMode: "DELEGATED",
      finalApproverId: { not: null },
    },
    orderBy: { updatedAt: "desc" },
    select: { finalApproverId: true },
  });
  return latest?.finalApproverId ?? null;
}
