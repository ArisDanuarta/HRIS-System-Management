import { describe, it, expect, vi, beforeEach } from "vitest";
import type { OffboardingStatus } from "@pspk/db";

/**
 * Tes integrasi alur penuh (in-memory stateful store) yang menjalankan aksi nyata:
 * submitResignationAction -> managerDecisionAction -> hrApproveAction ->
 * handover / clearance (HR + IT + aset) / feedback / interview ->
 * submitApprovalAction (DELEGATED & HR_DIRECT) -> finalDecisionAction ->
 * runOffboardingDailyJob (pencabutan akses terpisah dari penutupan kasus).
 */

interface MemEmployee {
  id: string;
  employeeNo: string;
  fullName: string;
  status: "ACTIVE" | "RESIGNED" | "TERMINATED";
  endDate: Date | null;
  deletedAt: Date | null;
  managerId: string | null;
  userId: string | null;
  joinDate: Date;
}

interface MemUser {
  id: string;
  email: string;
  isActive: boolean;
}

interface MemCase {
  id: string;
  employeeId: string;
  type: "RESIGNATION" | "CONTRACT_END" | "RETIREMENT";
  template: "EMPLOYEE" | "CONSULTANT";
  status: OffboardingStatus;
  approverManagerId: string | null;
  managerSkipped: boolean;
  managerObjectionNote: string | null;
  approvalMode: "DELEGATED" | "HR_DIRECT" | null;
  finalApproverId: string | null;
  finalApprovedById: string | null;
  finalApprovedAt: Date | null;
  finalApprovalNote: string | null;
  finalApprovalNotifyEmployeeId: string | null;
  submittedAt: Date;
  requestedLastDate: Date;
  reasonNote: string;
  hasServiceBond: boolean;
  noticeWaivedById: string | null;
  noticeWaivedAt: Date | null;
  noticeWaiverReason: string | null;
  feedbackLearning: string | null;
  feedbackImprovement: string | null;
  feedbackSkippedReason: string | null;
  feedbackSkippedById: string | null;
  feedbackSkippedAt: Date | null;
  interviewSkippedReason: string | null;
  interviewSkippedById: string | null;
  interviewSkippedAt: Date | null;
  handoverSkippedReason: string | null;
  handoverSkippedById: string | null;
  handoverSkippedAt: Date | null;
  managerDecidedById: string | null;
  managerDecidedAt: Date | null;
  hrDecidedById: string | null;
  hrDecidedAt: Date | null;
  exitAppliedAt: Date | null;
  attentionNotifiedAt: Date | null;
  completedAt: Date | null;
  completedById: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MemHandover {
  id: string;
  caseId: string;
  subject: string;
  projectLeader: string | null;
  jobDesc: string;
  outputDetail: string | null;
  outputLocation: string | null;
  followUp: string | null;
  receiverId: string | null;
  status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "REVISION";
  reviewNote: string | null;
  verifiedById: string | null;
  verifiedAt: Date | null;
  sortOrder: number;
}

interface MemClearance {
  id: string;
  caseId: string;
  source: "ASSET" | "CREDENTIAL" | "ACCOUNT" | "MANUAL";
  responsible: "HR" | "IT";
  refId: string | null;
  title: string;
  detail: string | null;
  status: "PENDING" | "DONE" | "NOT_APPLICABLE";
  doneById: string | null;
  doneAt: Date | null;
  note: string | null;
}

interface MemInterview {
  id: string;
  caseId: string;
  reason: string | null;
  explanation: string | null;
  suggestions: string | null;
  submittedAt: Date | null;
  scheduledAt: Date | null;
  interviewerId: string | null;
  interviewerNote: string | null;
  completedAt: Date | null;
}

interface ActorProfile {
  userId: string;
  email: string;
  employeeId: string | null;
  roles: string[];
  permissions: Set<string>;
}

const { state, memPrisma } = vi.hoisted(() => {
  const st = {
    seq: 0,
    actor: null as ActorProfile | null,
    users: new Map<string, MemUser>(),
    sessions: new Set<string>(),
    employees: new Map<string, MemEmployee>(),
    cases: new Map<string, MemCase>(),
    handovers: new Map<string, MemHandover>(),
    clearances: new Map<string, MemClearance>(),
    interviews: new Map<string, MemInterview>(),
    events: [] as Array<{ caseId: string; action: string; fromStatus?: string | null; toStatus?: string | null; note?: string | null }>,
    audits: [] as Array<{ action: string; entityType: string; entityId?: string | null }>,
    notifications: [] as Array<{ userId: string; title: string; category: string }>,
    assets: new Map<string, { id: string; assetTag: string; name: string; serialNumber: string | null; status: string }>(),
    assignments: new Map<string, { id: string; assetId: string; employeeId: string; returnedAt: Date | null; conditionIn: string | null; notes: string | null }>(),
    credentials: new Map<string, { id: string; title: string; picEmployeeId: string; isActive: boolean }>(),
  };

  function nextIdLocal(prefix: string): string {
    st.seq += 1;
    return `${prefix}-${st.seq}`;
  }

  const tx = {
    employee: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const emp = st.employees.get(where.id);
        if (!emp) return null;
        const mgr = emp.managerId ? st.employees.get(emp.managerId) ?? null : null;
        return {
          ...emp,
          user: emp.userId ? st.users.get(emp.userId) ?? null : null,
          manager: mgr
            ? {
                ...mgr,
                user: mgr.userId ? st.users.get(mgr.userId) ?? null : null,
              }
            : null,
        };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MemEmployee> }) => {
        const emp = st.employees.get(where.id);
        if (!emp) throw new Error("Employee not found");
        Object.assign(emp, data);
        return emp;
      }),
      count: vi.fn(async () => 0),
    },
    user: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MemUser> }) => {
        const u = st.users.get(where.id);
        if (!u) throw new Error("User not found");
        Object.assign(u, data);
        return u;
      }),
    },
    session: {
      deleteMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
        st.sessions.delete(where.userId);
        return { count: 1 };
      }),
    },
    verification: {
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    userRole: {
      findMany: vi.fn(async ({ where }: { where?: { role?: { key?: string } } }) => {
        const key = where?.role?.key;
        if (key === "admin_hr") return [{ userId: "u-hr" }];
        if (key === "admin_it") return [{ userId: "u-it" }];
        return [];
      }),
    },
    employmentContract: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    employmentHistory: {
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    assetAssignment: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const a = st.assignments.get(where.id);
        if (!a) return null;
        const asset = st.assets.get(a.assetId)!;
        const emp = st.employees.get(a.employeeId)!;
        return { ...a, asset, employee: { fullName: emp.fullName } };
      }),
      findMany: vi.fn(async ({ where }: { where?: { employeeId?: string; returnedAt?: null } }) => {
        return Array.from(st.assignments.values())
          .filter(
            (a) =>
              (!where?.employeeId || a.employeeId === where.employeeId) &&
              (where?.returnedAt !== null || a.returnedAt === null),
          )
          .map((a) => ({ ...a, asset: st.assets.get(a.assetId)! }));
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; returnedAt?: null }; data: Partial<{ returnedAt: Date | null; conditionIn: string | null; notes: string | null }> }) => {
        const a = st.assignments.get(where.id);
        if (!a) return { count: 0 };
        if (where.returnedAt === null && a.returnedAt !== null) return { count: 0 };
        Object.assign(a, data);
        return { count: 1 };
      }),
    },
    asset: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
        const asset = st.assets.get(where.id);
        if (!asset) throw new Error("Asset not found");
        asset.status = data.status;
        return asset;
      }),
    },
    credential: {
      findMany: vi.fn(async ({ where }: { where?: { picEmployeeId?: string; isActive?: boolean } }) => {
        return Array.from(st.credentials.values()).filter(
          (c) =>
            (!where?.picEmployeeId || c.picEmployeeId === where.picEmployeeId) &&
            (where?.isActive === undefined || c.isActive === where.isActive),
        );
      }),
    },
    offboardingCase: {
      findFirst: vi.fn(async ({ where }: { where?: { employeeId?: string; status?: { in?: string[] } } }) => {
        return (
          Array.from(st.cases.values()).find(
            (c) =>
              (!where?.employeeId || c.employeeId === where.employeeId) &&
              (!where?.status?.in || where.status.in.includes(c.status)),
          ) ?? null
        );
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const c = st.cases.get(where.id);
        if (!c) return null;
        return {
          ...c,
          employee: st.employees.get(c.employeeId)!,
          approverManager: c.approverManagerId ? st.employees.get(c.approverManagerId) ?? null : null,
          finalApprover: c.finalApproverId ? st.employees.get(c.finalApproverId) ?? null : null,
          handoverItems: Array.from(st.handovers.values()).filter((h) => h.caseId === c.id),
          clearanceItems: Array.from(st.clearances.values()).filter((cl) => cl.caseId === c.id),
          exitInterview: Array.from(st.interviews.values()).find((iv) => iv.caseId === c.id) ?? null,
        };
      }),
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> }) => {
        return Array.from(st.cases.values())
          .filter((c) => {
            if (!where) return true;
            const stFilter = where.status as { in?: string[] } | string | undefined;
            if (typeof stFilter === "string" && c.status !== stFilter) return false;
            if (stFilter && typeof stFilter === "object" && stFilter.in && !stFilter.in.includes(c.status)) return false;
            if ("exitAppliedAt" in where) {
              const ea = where.exitAppliedAt as null | { not?: null };
              if (ea === null && c.exitAppliedAt !== null) return false;
              if (ea && typeof ea === "object" && ea.not === null && c.exitAppliedAt === null) return false;
            }
            if ("requestedLastDate" in where) {
              const rld = where.requestedLastDate as { lt?: Date; lte?: Date };
              if (rld.lt && !(c.requestedLastDate < rld.lt)) return false;
              if (rld.lte && !(c.requestedLastDate <= rld.lte)) return false;
            }
            if ("clearanceItems" in where) {
              const items = Array.from(st.clearances.values()).filter((cl) => cl.caseId === c.id);
              const hasItPending = items.some((cl) => cl.responsible === "IT" && cl.status === "PENDING");
              if (!hasItPending) return false;
            }
            return true;
          })
          .map((c) => ({
            ...c,
            employee: st.employees.get(c.employeeId)!,
          }));
      }),
      create: vi.fn(async ({ data }: { data: Partial<MemCase> }) => {
        const now = new Date();
        const row: MemCase = {
          id: nextIdLocal("case"),
          employeeId: data.employeeId!,
          type: data.type ?? "RESIGNATION",
          template: data.template ?? "EMPLOYEE",
          status: data.status ?? "PENDING_MANAGER",
          approverManagerId: data.approverManagerId ?? null,
          managerSkipped: data.managerSkipped ?? false,
          managerObjectionNote: null,
          approvalMode: null,
          finalApproverId: null,
          finalApprovedById: null,
          finalApprovedAt: null,
          finalApprovalNote: null,
          finalApprovalNotifyEmployeeId: null,
          submittedAt: data.submittedAt ?? now,
          requestedLastDate: data.requestedLastDate!,
          reasonNote: data.reasonNote ?? "",
          hasServiceBond: data.hasServiceBond ?? false,
          noticeWaivedById: data.noticeWaivedById ?? null,
          noticeWaivedAt: data.noticeWaivedAt ?? null,
          noticeWaiverReason: data.noticeWaiverReason ?? null,
          feedbackLearning: null,
          feedbackImprovement: null,
          feedbackSkippedReason: null,
          feedbackSkippedById: null,
          feedbackSkippedAt: null,
          interviewSkippedReason: null,
          interviewSkippedById: null,
          interviewSkippedAt: null,
          handoverSkippedReason: null,
          handoverSkippedById: null,
          handoverSkippedAt: null,
          managerDecidedById: null,
          managerDecidedAt: null,
          hrDecidedById: null,
          hrDecidedAt: null,
          exitAppliedAt: null,
          attentionNotifiedAt: null,
          completedAt: null,
          completedById: null,
          createdById: data.createdById ?? "u-staff",
          createdAt: now,
          updatedAt: now,
        };
        st.cases.set(row.id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MemCase> }) => {
        const c = st.cases.get(where.id);
        if (!c) throw new Error("Case not found");
        Object.assign(c, data, { updatedAt: new Date() });
        return c;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<MemCase> }) => {
        let count = 0;
        for (const c of st.cases.values()) {
          if (where.id && c.id !== where.id) continue;
          const stFilter = where.status as string | { in?: string[] } | undefined;
          if (typeof stFilter === "string" && c.status !== stFilter) continue;
          if (stFilter && typeof stFilter === "object" && stFilter.in && !stFilter.in.includes(c.status)) continue;
          if ("exitAppliedAt" in where) {
            const ea = where.exitAppliedAt as null | { not?: null };
            if (ea === null && c.exitAppliedAt !== null) continue;
            if (ea && typeof ea === "object" && ea.not === null && c.exitAppliedAt === null) continue;
          }
          Object.assign(c, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    handoverItem: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const h = st.handovers.get(where.id);
        if (!h) return null;
        return { ...h, case: st.cases.get(h.caseId)! };
      }),
      create: vi.fn(async ({ data }: { data: Partial<MemHandover> }) => {
        const item: MemHandover = {
          id: nextIdLocal("ho"),
          caseId: data.caseId!,
          subject: data.subject!,
          projectLeader: data.projectLeader ?? null,
          jobDesc: data.jobDesc!,
          outputDetail: data.outputDetail ?? null,
          outputLocation: data.outputLocation ?? null,
          followUp: data.followUp ?? null,
          receiverId: data.receiverId ?? null,
          status: data.status ?? "DRAFT",
          reviewNote: null,
          verifiedById: null,
          verifiedAt: null,
          sortOrder: data.sortOrder ?? 0,
        };
        st.handovers.set(item.id, item);
        return item;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MemHandover> }) => {
        const item = st.handovers.get(where.id)!;
        Object.assign(item, data);
        return item;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { caseId?: string; status?: { in?: string[] } }; data: Partial<MemHandover> }) => {
        let count = 0;
        for (const h of st.handovers.values()) {
          if (where.caseId && h.caseId !== where.caseId) continue;
          if (where.status?.in && !where.status.in.includes(h.status)) continue;
          Object.assign(h, data);
          count += 1;
        }
        return { count };
      }),
    },
    clearanceItem: {
      count: vi.fn(async ({ where }: { where?: { caseId?: string } }) => {
        return Array.from(st.clearances.values()).filter(
          (cl) => !where?.caseId || cl.caseId === where.caseId,
        ).length;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const cl = st.clearances.get(where.id);
        if (!cl) return null;
        return { ...cl, case: st.cases.get(cl.caseId)! };
      }),
      createMany: vi.fn(async ({ data }: { data: Array<Partial<MemClearance>> }) => {
        for (const d of data) {
          const item: MemClearance = {
            id: nextIdLocal("clr"),
            caseId: d.caseId!,
            source: d.source!,
            responsible: d.responsible!,
            refId: d.refId ?? null,
            title: d.title!,
            detail: d.detail ?? null,
            status: "PENDING",
            doneById: null,
            doneAt: null,
            note: null,
          };
          st.clearances.set(item.id, item);
        }
        return { count: data.length };
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<MemClearance> }) => {
        const cl = st.clearances.get(where.id)!;
        Object.assign(cl, data);
        return cl;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { caseId?: string; refId?: string; status?: string }; data: Partial<MemClearance> }) => {
        let count = 0;
        for (const cl of st.clearances.values()) {
          if (where.caseId && cl.caseId !== where.caseId) continue;
          if (where.refId && cl.refId !== where.refId) continue;
          if (where.status && cl.status !== where.status) continue;
          Object.assign(cl, data);
          count += 1;
        }
        return { count };
      }),
    },
    exitInterview: {
      findUnique: vi.fn(async ({ where }: { where: { caseId: string } }) => {
        return Array.from(st.interviews.values()).find((iv) => iv.caseId === where.caseId) ?? null;
      }),
      upsert: vi.fn(async ({ where, create, update }: { where: { caseId: string }; create: Partial<MemInterview>; update: Partial<MemInterview> }) => {
        const existing = Array.from(st.interviews.values()).find((iv) => iv.caseId === where.caseId);
        if (existing) {
          Object.assign(existing, update);
          return existing;
        }
        const created: MemInterview = {
          id: nextIdLocal("int"),
          caseId: where.caseId,
          reason: create.reason ?? null,
          explanation: create.explanation ?? null,
          suggestions: create.suggestions ?? null,
          submittedAt: create.submittedAt ?? null,
          scheduledAt: create.scheduledAt ?? null,
          interviewerId: create.interviewerId ?? null,
          interviewerNote: create.interviewerNote ?? null,
          completedAt: create.completedAt ?? null,
        };
        st.interviews.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { caseId: string }; data: Partial<MemInterview> }) => {
        const existing = Array.from(st.interviews.values()).find((iv) => iv.caseId === where.caseId)!;
        Object.assign(existing, data);
        return existing;
      }),
    },
    offboardingEvent: {
      create: vi.fn(async ({ data }: { data: { caseId: string; action: string; fromStatus?: string | null; toStatus?: string | null; note?: string | null } }) => {
        st.events.push(data);
        return { id: nextIdLocal("ev"), ...data };
      }),
    },
    notification: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async ({ data }: { data: Array<{ userId: string; title: string; category: string }> }) => {
        st.notifications.push(...data);
        return { count: data.length };
      }),
    },
    timesheetReviewer: { count: vi.fn(async () => 0) },
    leaveRequest: { count: vi.fn(async () => 0) },
    performanceReview: { count: vi.fn(async () => 0) },
    application: { count: vi.fn(async () => 0) },
    payrollPeriod: { findUnique: vi.fn(async () => ({ id: "pp-1", status: "PUBLISHED" })) },
  };

  const prismaMock = {
    ...tx,
    $transaction: vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  };

  return { state: st, memPrisma: prismaMock };
});

function nextId(prefix: string): string {
  state.seq += 1;
  return `${prefix}-${state.seq}`;
}

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "Vitest-Flow" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@pspk/auth", () => ({
  getSession: vi.fn(async () =>
    state.actor ? { user: { id: state.actor.userId, email: state.actor.email } } : null,
  ),
  getAuthContext: vi.fn(async () => state.actor),
}));

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  return {
    ...actual,
    prisma: memPrisma,
    writeAudit: vi.fn(async (entry: { action: string; entityType: string; entityId?: string | null }) => {
      state.audits.push(entry);
    }),
  };
});

vi.mock("../notification.service", () => ({
  createNotification: vi.fn(async (payload: { userId: string; title: string; category: string }) => {
    state.notifications.push(payload);
    return { id: nextId("notif") };
  }),
}));

import {
  submitResignationAction,
  managerDecisionAction,
  hrApproveAction,
  saveHandoverItemAction,
  submitHandoverAction,
  verifyHandoverAction,
  saveFeedbackAction,
  submitExitInterviewAction,
  completeInterviewAction,
  returnAssetClearanceAction,
  itConfirmClearanceAction,
  confirmClearanceAction,
  submitApprovalAction,
  finalDecisionAction,
  skipRequirementAction,
  cancelCaseAction,
} from "../../actions/offboarding.actions";
import { runOffboardingDailyJob } from "./daily-job";

const ACTORS: Record<"STAFF" | "MANAGER" | "HR" | "APPROVER" | "IT" | "SOLO", ActorProfile> = {
  STAFF: {
    userId: "u-staff",
    email: "staff@pspk.id",
    employeeId: "emp-staff",
    roles: ["staff"],
    permissions: new Set(["hris.offboarding.request:own"]),
  },
  SOLO: {
    userId: "u-solo",
    email: "solo@pspk.id",
    employeeId: "emp-solo",
    roles: ["staff"],
    permissions: new Set(["hris.offboarding.request:own"]),
  },
  MANAGER: {
    userId: "u-mgr",
    email: "mgr@pspk.id",
    employeeId: "emp-mgr",
    roles: ["manager"],
    permissions: new Set(["hris.offboarding.request:own"]),
  },
  HR: {
    userId: "u-hr",
    email: "hr@pspk.id",
    employeeId: "emp-hr",
    roles: ["admin_hr"],
    permissions: new Set([
      "hris.offboarding.request:own",
      "hris.offboarding.manage:all",
      "sysmgmt.asset.return:all",
    ]),
  },
  APPROVER: {
    userId: "u-dir",
    email: "dir@pspk.id",
    employeeId: "emp-dir",
    roles: ["staff"],
    permissions: new Set(["hris.offboarding.request:own"]),
  },
  IT: {
    userId: "u-it",
    email: "it@pspk.id",
    employeeId: "emp-it",
    roles: ["admin_it"],
    permissions: new Set(["hris.offboarding.request:own", "hris.offboarding.clearance_it:all"]),
  },
};

function seedWorld() {
  state.seq = 0;
  state.users.clear();
  state.sessions.clear();
  state.employees.clear();
  state.cases.clear();
  state.handovers.clear();
  state.clearances.clear();
  state.interviews.clear();
  state.events.length = 0;
  state.audits.length = 0;
  state.notifications.length = 0;
  state.assets.clear();
  state.assignments.clear();
  state.credentials.clear();

  const list: Array<[string, string, string, string | null, string]> = [
    ["emp-staff", "u-staff", "staff@pspk.id", "emp-mgr", "Nadia Peneliti"],
    ["emp-solo", "u-solo", "solo@pspk.id", null, "Bima Tanpa Atasan"],
    ["emp-mgr", "u-mgr", "mgr@pspk.id", null, "Rama Lead"],
    ["emp-hr", "u-hr", "hr@pspk.id", null, "Vinda HR"],
    ["emp-dir", "u-dir", "dir@pspk.id", null, "Nisa Direktur"],
    ["emp-it", "u-it", "it@pspk.id", null, "Budi IT"],
  ];

  for (const [empId, userId, email, managerId, fullName] of list) {
    state.users.set(userId, { id: userId, email, isActive: true });
    state.sessions.add(userId);
    state.employees.set(empId, {
      id: empId,
      employeeNo: `PSPK-${empId}`,
      fullName,
      status: "ACTIVE",
      endDate: null,
      deletedAt: null,
      managerId,
      userId,
      joinDate: new Date("2024-01-10T00:00:00.000Z"),
    });
  }

  state.assets.set("ast-1", {
    id: "ast-1",
    assetTag: "PSPK-IT-2026-0001",
    name: "MacBook Pro 14",
    serialNumber: "SN-MBP-01",
    status: "ASSIGNED",
  });
  state.assignments.set("asg-1", {
    id: "asg-1",
    assetId: "ast-1",
    employeeId: "emp-staff",
    returnedAt: null,
    conditionIn: null,
    notes: null,
  });
  state.credentials.set("cred-1", {
    id: "cred-1",
    title: "Google Workspace Admin Console",
    picEmployeeId: "emp-staff",
    isActive: true,
  });
}

describe("offboarding-flow.test.ts - Integrasi Alur Penuh Offboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedWorld();
  });

  it("1. Alur penuh DELEGATED: ajukan -> atasan konfirmasi -> HR setuju -> serah terima + aset HR + IT + wawancara -> pengesah setuju -> cron cabut akses & tutup kasus", async () => {
    // 1. Karyawan mengajukan (+45 hari dari hari ini)
    state.actor = ACTORS.STAFF;
    const futureLastDate = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
    const subRes = await submitResignationAction({
      requestedLastDate: futureLastDate,
      reasonNote: "Melanjutkan studi pascasarjana di luar negeri.",
    });
    expect(subRes.success).toBe(true);
    const caseId = subRes.data!.id;
    expect(state.cases.get(caseId)?.status).toBe("PENDING_MANAGER");

    // 2. Atasan konfirmasi
    state.actor = ACTORS.MANAGER;
    const mgrRes = await managerDecisionAction({ caseId, decision: "CONFIRM", note: "Baik, sukses selalu." });
    expect(mgrRes.success).toBe(true);
    expect(state.cases.get(caseId)?.status).toBe("PENDING_HR");

    // 3. HR setujui & mulai offboarding (checklist terbentuk)
    state.actor = ACTORS.HR;
    const hrRes = await hrApproveAction({ caseId, template: "CONSULTANT", hasServiceBond: false });
    expect(hrRes.success).toBe(true);
    expect(state.cases.get(caseId)?.status).toBe("IN_PROGRESS");

    const caseClearances = Array.from(state.clearances.values()).filter((c) => c.caseId === caseId);
    // 1 aset + 1 kredensial + 3 akun tetap = 5 item
    expect(caseClearances).toHaveLength(5);

    // 4. Karyawan isi & kirim serah terima, umpan balik, exit interview
    state.actor = ACTORS.STAFF;
    const hoSave = await saveHandoverItemAction({
      caseId,
      subject: "Proyek Pemantik",
      projectLeader: "Dr. Maya",
      jobDesc: "Analisis data evaluasi",
      receiverId: "emp-mgr",
    });
    expect(hoSave.success).toBe(true);
    expect((await submitHandoverAction({ caseId })).success).toBe(true);
    expect(
      (
        await saveFeedbackAction({
          caseId,
          feedbackLearning: "Belajar metodologi riset kebijakan.",
          feedbackImprovement: "Perbanyak sesi berbagi antar divisi.",
        })
      ).success,
    ).toBe(true);
    expect(
      (
        await submitExitInterviewAction({
          caseId,
          reason: "C1_EDUCATION",
          explanation: "Mendapat beasiswa S2 kebijakan publik.",
          suggestions: "Pertahankan fleksibilitas kerja.",
        })
      ).success,
    ).toBe(true);

    // 5. Atasan verifikasi serah terima
    state.actor = ACTORS.MANAGER;
    const hoId = Array.from(state.handovers.values())[0]!.id;
    expect((await verifyHandoverAction({ itemId: hoId, decision: "VERIFY" })).success).toBe(true);

    // 6. HR kembalikan aset & selesaikan wawancara + item Akun HRIS
    state.actor = ACTORS.HR;
    const assetClr = caseClearances.find((c) => c.source === "ASSET")!;
    expect(
      (
        await returnAssetClearanceAction({
          itemId: assetClr.id,
          conditionIn: "Mulus lengkap",
          nextStatus: "IN_STOCK",
        })
      ).success,
    ).toBe(true);
    expect(state.assets.get("ast-1")?.status).toBe("IN_STOCK");
    expect(state.assignments.get("asg-1")?.returnedAt).not.toBeNull();

    const hrisAccountClr = caseClearances.find((c) => c.refId === "HRIS_ACCOUNT")!;
    expect((await confirmClearanceAction({ itemId: hrisAccountClr.id, status: "DONE" })).success).toBe(true);

    expect(
      (await completeInterviewAction({ caseId, interviewerNote: "Wawancara selesai." })).success,
    ).toBe(true);

    // 7. Admin IT konfirmasi seluruh item IT
    state.actor = ACTORS.IT;
    const itItems = caseClearances.filter((c) => c.responsible === "IT");
    expect(itItems).toHaveLength(3);
    for (const item of itItems) {
      expect((await itConfirmClearanceAction({ itemId: item.id, note: "Dicabut" })).success).toBe(
        true,
      );
    }

    // 8. HR ajukan pengesahan DELEGATED ke emp-dir
    state.actor = ACTORS.HR;
    const apprReq = await submitApprovalAction({
      caseId,
      mode: "DELEGATED",
      finalApproverId: "emp-dir",
    });
    expect(apprReq.success).toBe(true);
    expect(state.cases.get(caseId)?.status).toBe("PENDING_APPROVAL");

    // 9. Pengesah akhir menyetujui
    state.actor = ACTORS.APPROVER;
    const finalRes = await finalDecisionAction({ caseId, decision: "APPROVE", note: "Disahkan." });
    expect(finalRes.success).toBe(true);
    expect(state.cases.get(caseId)?.status).toBe("APPROVED");

    // 10. Cron harian berjalan H+1 setelah tanggal terakhir -> cabut akses & tutup kasus
    const dayAfterLast = new Date(
      new Date(`${futureLastDate}T00:00:00.000Z`).getTime() + 36 * 3600 * 1000,
    );
    const cronRes = await runOffboardingDailyJob(dayAfterLast);
    expect(cronRes.accessRevoked).toContain(caseId);
    expect(cronRes.closed).toContain(caseId);
    expect(state.cases.get(caseId)?.status).toBe("COMPLETED");
    expect(state.employees.get("emp-staff")?.status).toBe("RESIGNED");
    expect(state.users.get("u-staff")?.isActive).toBe(false);
    expect(state.sessions.has("u-staff")).toBe(false);
  });

  it("2. Alur HR_DIRECT, tanpa atasan, keberatan atasan, lewati syarat + cabut akses tetap berjalan tepat waktu, dan pembatalan", async () => {
    const futureLastDate = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);

    // A. Karyawan tanpa atasan langsung PENDING_HR -> HR_DIRECT -> cron selesai
    state.actor = ACTORS.SOLO;
    const soloSub = await submitResignationAction({
      requestedLastDate: futureLastDate,
      reasonNote: "Pindah domisili keluarga ke luar kota.",
    });
    expect(soloSub.success).toBe(true);
    const soloCaseId = soloSub.data!.id;
    expect(state.cases.get(soloCaseId)?.status).toBe("PENDING_HR");
    expect(state.cases.get(soloCaseId)?.managerSkipped).toBe(true);

    // HR setuju, lewati 3 syarat dengan alasan tertulis (skenario karyawan tidak mengisi apa pun)
    state.actor = ACTORS.HR;
    expect((await hrApproveAction({ caseId: soloCaseId, template: "EMPLOYEE", hasServiceBond: false })).success).toBe(true);
    expect((await skipRequirementAction({ caseId: soloCaseId, requirement: "HANDOVER", reason: "Tidak ada pekerjaan aktif." })).success).toBe(true);
    expect((await skipRequirementAction({ caseId: soloCaseId, requirement: "FEEDBACK", reason: "Karyawan tidak mengisi." })).success).toBe(true);
    expect((await skipRequirementAction({ caseId: soloCaseId, requirement: "INTERVIEW", reason: "Karyawan tidak dapat dihubungi." })).success).toBe(true);

    // Hari terakhir lewat SEBELUM item IT dikonfirmasi -> cron tetap mencabut akses login!
    const dayAfter = new Date(
      new Date(`${futureLastDate}T00:00:00.000Z`).getTime() + 36 * 3600 * 1000,
    );
    const earlyCron = await runOffboardingDailyJob(dayAfter);
    expect(earlyCron.accessRevoked).toContain(soloCaseId);
    expect(state.users.get("u-solo")?.isActive).toBe(false);
    expect(state.sessions.has("u-solo")).toBe(false);
    expect(state.cases.get(soloCaseId)?.status).toBe("IN_PROGRESS"); // belum ditutup karena IT belum selesai

    // Admin IT selesaikan item IT, lalu HR sahkan langsung (HR_DIRECT) dengan pemberitahuan ke emp-dir
    state.actor = ACTORS.IT;
    const soloItItems = Array.from(state.clearances.values()).filter(
      (c) => c.caseId === soloCaseId && c.responsible === "IT",
    );
    for (const item of soloItItems) {
      expect((await itConfirmClearanceAction({ itemId: item.id })).success).toBe(true);
    }

    state.actor = ACTORS.HR;
    const hrDirectRes = await submitApprovalAction({
      caseId: soloCaseId,
      mode: "HR_DIRECT",
      notifyEmployeeId: "emp-dir",
    });
    expect(hrDirectRes.success).toBe(true);
    expect(state.cases.get(soloCaseId)?.status).toBe("APPROVED");

    // Cron hari berikutnya menutup kasus (tidak mencabut ulang karena sudah exitAppliedAt != null)
    const nextCron = await runOffboardingDailyJob(new Date(dayAfter.getTime() + 86_400_000));
    expect(nextCron.accessRevoked).not.toContain(soloCaseId);
    expect(nextCron.closed).toContain(soloCaseId);
    expect(state.cases.get(soloCaseId)?.status).toBe("COMPLETED");

    // B. Keberatan atasan (OBJECT) tetap meneruskan ke PENDING_HR, lalu dibatalkan
    state.actor = ACTORS.STAFF;
    const objSub = await submitResignationAction({
      requestedLastDate: futureLastDate,
      reasonNote: "Mencoba peluang baru di sektor riset.",
    });
    const objCaseId = objSub.data!.id;

    state.actor = ACTORS.MANAGER;
    const objRes = await managerDecisionAction({
      caseId: objCaseId,
      decision: "OBJECT",
      note: "Mohon pertimbangkan penyelesaian laporan triwulan sebelum hari terakhir.",
    });
    expect(objRes.success).toBe(true);
    expect(state.cases.get(objCaseId)?.status).toBe("PENDING_HR");
    expect(state.cases.get(objCaseId)?.managerObjectionNote).toContain("laporan triwulan");

    // Pembatalan oleh karyawan
    state.actor = ACTORS.STAFF;
    const cxlRes = await cancelCaseAction({
      caseId: objCaseId,
      reason: "Sepakat melanjutkan kerja setelah berdiskusi dengan atasan.",
    });
    expect(cxlRes.success).toBe(true);
    expect(state.cases.get(objCaseId)?.status).toBe("CANCELLED");
    expect(state.users.get("u-staff")?.isActive).toBe(true);
  });
});
