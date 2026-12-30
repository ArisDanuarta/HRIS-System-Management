"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  prisma,
  writeAudit,
  returnAssetAssignment,
  getTodayDateStringInTimeZone,
  Prisma,
  type OffboardingType,
} from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, can, ForbiddenError, type AuthContext } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import {
  submitResignationSchema,
  createCaseForEmployeeSchema,
  cancelCaseSchema,
  managerDecisionSchema,
  hrApproveSchema,
  changeLastDateSchema,
  submitApprovalSchema,
  finalDecisionSchema,
  historicalEntrySchema,
  handoverItemSchema,
  verifyHandoverSchema,
  feedbackSchema,
  exitInterviewEmployeeSchema,
  exitInterviewHrSchema,
  clearanceActionSchema,
  returnAssetClearanceSchema,
  addManualClearanceItemSchema,
  itConfirmClearanceSchema,
  markClearanceNotApplicableSchema,
  skipRequirementSchema,
  reassignSubordinatesSchema,
  type SubmitResignationInput,
  type CreateCaseForEmployeeInput,
  type CancelCaseInput,
  type ManagerDecisionInput,
  type HrApproveInput,
  type ChangeLastDateInput,
  type SubmitApprovalInput,
  type FinalDecisionInput,
  type HistoricalEntryInput,
  type HandoverItemInput,
  type VerifyHandoverInput,
  type FeedbackInput,
  type ExitInterviewEmployeeInput,
  type ExitInterviewHrInput,
  type ClearanceActionInput,
  type ReturnAssetClearanceInput,
  type AddManualClearanceItemInput,
  type ItConfirmClearanceInput,
  type MarkClearanceNotApplicableInput,
  type SkipRequirementInput,
  type ReassignSubordinatesInput,
} from "../schemas/offboarding.schema";
import {
  getItClearanceTasks,
  getSubordinateReassignmentData,
} from "../queries/offboarding.queries";
import { reassignSubordinatesInTx } from "../services/offboarding/reassign-subordinates";
import { canTransition } from "../services/offboarding/transitions";
import { validateNoticeRule } from "../services/offboarding/notice-rule";
import { assertNotSelf, getCaseRole } from "../services/offboarding/access";
import { getOffboardingReadiness } from "../services/offboarding/readiness";
import {
  ACTIVE_OFFBOARDING_STATUSES,
  applyEmployeeExit,
  assertHistoricalExitAllowed,
  assertNoActiveOffboardingCase,
} from "../services/offboarding/exit.service";
import { buildClearanceItems, HRIS_ACCOUNT_REF_ID } from "../services/offboarding/checklist";
import { enqueueOffboardingEmailsInTx, notifyOffboarding } from "../services/offboarding/notify";

interface AuthenticatedActor {
  userId: string;
  userEmail: string;
  userName: string;
  employeeId: string | null;
  authCtx: AuthContext;
  ip: string | null;
  userAgent: string;
  isHr: boolean;
}

class OffboardingActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OffboardingActionError";
  }
}

function formatErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || fallback;
  }
  if (err instanceof ForbiddenError || err instanceof OffboardingActionError) {
    return err.message;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    return "Pegawai sudah memiliki kasus offboarding yang masih aktif.";
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

async function getAuthenticatedUser(): Promise<AuthenticatedActor> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);
  if (!session?.user) {
    throw new OffboardingActionError("Sesi Anda telah berakhir. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new OffboardingActionError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  return {
    userId: session.user.id,
    userEmail: session.user.email || "system@pspk.id",
    userName: session.user.name || session.user.email || "Admin HR",
    employeeId: authCtx.employeeId,
    authCtx,
    ip: extractClientIp(reqHeaders),
    userAgent: reqHeaders.get("user-agent") || "unknown",
    isHr: can(authCtx, "hris.offboarding.manage:all"),
  };
}

function revalidateOffboardingPaths(caseId?: string) {
  revalidatePath("/resign-saya");
  revalidatePath("/persetujuan-offboarding");
  revalidatePath("/offboarding");
  revalidatePath("/offboarding/tugas-it");
  if (caseId) {
    revalidatePath(`/offboarding/${caseId}`);
    revalidatePath(`/persetujuan-offboarding/${caseId}`);
  }
  revalidatePath("/dashboard");
  revalidatePath("/karyawan");
  revalidatePath("/notifikasi");
}

function resolveExitParamsFromType(type: OffboardingType): {
  status: "RESIGNED" | "TERMINATED";
  contractOutcome: "TERMINATED" | "EXPIRED";
  reasonLabel: string;
} {
  if (type === "CONTRACT_END") {
    return {
      status: "TERMINATED",
      contractOutcome: "EXPIRED",
      reasonLabel: "Kontrak Berakhir",
    };
  }
  if (type === "RETIREMENT") {
    return {
      status: "TERMINATED",
      contractOutcome: "TERMINATED",
      reasonLabel: "Pensiun",
    };
  }
  return {
    status: "RESIGNED",
    contractOutcome: "TERMINATED",
    reasonLabel: "Mengundurkan Diri",
  };
}

async function safeNotify(fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    console.error("Gagal mengirim notifikasi offboarding:", err instanceof Error ? err.message : "unknown");
  }
}

/**
 * 1. Pengajuan pengunduran diri oleh karyawan sendiri.
 */
export async function submitResignationAction(input: SubmitResignationInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.request:own");
    if (!actor.employeeId) {
      throw new OffboardingActionError(
        "Akun Anda belum terhubung dengan data profil pegawai. Hubungi HR.",
      );
    }

    const validated = submitResignationSchema.parse(input);
    const todayStr = getTodayDateStringInTimeZone("Asia/Jakarta");

    const noticeCheck = validateNoticeRule({
      type: "RESIGNATION",
      submittedOn: todayStr,
      requestedLastDate: validated.requestedLastDate,
    });
    if (!noticeCheck.ok) {
      return { success: false as const, message: noticeCheck.message };
    }

    const existingActive = await prisma.offboardingCase.findFirst({
      where: {
        employeeId: actor.employeeId,
        status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
      },
      select: { id: true },
    });
    if (existingActive) {
      return {
        success: false as const,
        message: "Anda sudah memiliki kasus offboarding yang masih aktif.",
      };
    }

    const employee = await prisma.employee.findUnique({
      where: { id: actor.employeeId },
      select: {
        id: true,
        managerId: true,
        manager: {
          select: {
            id: true,
            userId: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });
    if (!employee) {
      throw new OffboardingActionError("Data profil pegawai tidak ditemukan.");
    }

    const hasActiveManager = Boolean(
      employee.managerId && employee.manager?.userId && employee.manager.user?.isActive,
    );
    const initialStatus = hasActiveManager ? "PENDING_MANAGER" : "PENDING_HR";
    const approverManagerId = hasActiveManager ? employee.managerId : null;
    const managerSkipped = !hasActiveManager;

    const created = await prisma.$transaction(async (tx) => {
      const createdCase = await tx.offboardingCase.create({
        data: {
          employeeId: employee.id,
          type: "RESIGNATION",
          template: "EMPLOYEE",
          status: initialStatus,
          approverManagerId,
          managerSkipped,
          requestedLastDate: new Date(`${validated.requestedLastDate}T00:00:00.000Z`),
          reasonNote: validated.reasonNote,
          createdById: actor.userId,
        },
      });

      const submitEv = await tx.offboardingEvent.create({
        data: {
          caseId: createdCase.id,
          actorId: actor.userId,
          action: "SUBMIT",
          fromStatus: null,
          toStatus: initialStatus,
          note: managerSkipped
            ? "Pengajuan dibuat tanpa atasan berakun aktif; langsung diteruskan ke HR."
            : "Pengajuan pengunduran diri dikirim oleh pegawai.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "CREATE",
          entityType: "OffboardingCase",
          entityId: createdCase.id,
          after: {
            employeeId: employee.id,
            type: "RESIGNATION",
            status: initialStatus,
            requestedLastDate: validated.requestedLastDate,
            managerSkipped,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(tx, "SUBMITTED", createdCase.id, {
        eventKey: submitEv?.id,
      });

      return createdCase;
    });

    await safeNotify(() => notifyOffboarding("SUBMITTED", created.id));
    revalidateOffboardingPaths(created.id);

    return {
      success: true as const,
      message: managerSkipped
        ? "Pengajuan pengunduran diri berhasil dikirim dan langsung diteruskan ke HR."
        : "Pengajuan pengunduran diri berhasil dikirim dan menunggu konfirmasi atasan.",
      data: { id: created.id, status: created.status },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengirim pengajuan pengunduran diri."),
    };
  }
}

/**
 * 2. Pembuatan kasus offboarding oleh HR atas nama karyawan (Resign, Kontrak Berakhir, Pensiun).
 */
export async function createCaseForEmployeeAction(input: CreateCaseForEmployeeInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = createCaseForEmployeeSchema.parse(input);
    assertNotSelf(validated.employeeId, actor.employeeId);

    const todayStr = getTodayDateStringInTimeZone("Asia/Jakarta");
    const trimmedWaiver = validated.waiverReason?.trim();
    const noticeWithoutWaiver = validateNoticeRule({
      type: validated.type,
      submittedOn: todayStr,
      requestedLastDate: validated.requestedLastDate,
    });
    const isWaived = !noticeWithoutWaiver.ok && Boolean(trimmedWaiver);

    const noticeCheck = validateNoticeRule({
      type: validated.type,
      submittedOn: todayStr,
      requestedLastDate: validated.requestedLastDate,
      waiver: trimmedWaiver ? { reason: trimmedWaiver } : undefined,
    });
    if (!noticeCheck.ok) {
      return { success: false as const, message: noticeCheck.message };
    }

    const employee = await prisma.employee.findUnique({
      where: { id: validated.employeeId },
      select: {
        id: true,
        managerId: true,
        manager: {
          select: {
            id: true,
            userId: true,
            user: { select: { isActive: true } },
          },
        },
      },
    });
    if (!employee) {
      throw new OffboardingActionError("Data pegawai tidak ditemukan.");
    }

    const hasActiveManager = Boolean(
      employee.managerId && employee.manager?.userId && employee.manager.user?.isActive,
    );
    const initialStatus = hasActiveManager ? "PENDING_MANAGER" : "PENDING_HR";
    const approverManagerId = hasActiveManager ? employee.managerId : null;
    const managerSkipped = !hasActiveManager;
    const now = new Date();

    const created = await prisma.$transaction(async (tx) => {
      await assertNoActiveOffboardingCase(tx, validated.employeeId);

      const createdCase = await tx.offboardingCase.create({
        data: {
          employeeId: validated.employeeId,
          type: validated.type,
          template: "EMPLOYEE",
          status: initialStatus,
          approverManagerId,
          managerSkipped,
          requestedLastDate: new Date(`${validated.requestedLastDate}T00:00:00.000Z`),
          reasonNote: validated.reasonNote,
          hasServiceBond: validated.hasServiceBond,
          ...(isWaived
            ? {
                noticeWaivedById: actor.userId,
                noticeWaivedAt: now,
                noticeWaiverReason: trimmedWaiver,
              }
            : {}),
          createdById: actor.userId,
        },
      });

      const createByHrEv = await tx.offboardingEvent.create({
        data: {
          caseId: createdCase.id,
          actorId: actor.userId,
          action: "CREATE_BY_HR",
          fromStatus: null,
          toStatus: initialStatus,
          note: "Kasus offboarding dibuat oleh HR atas nama pegawai.",
        },
      });

      if (isWaived && trimmedWaiver) {
        await tx.offboardingEvent.create({
          data: {
            caseId: createdCase.id,
            actorId: actor.userId,
            action: "NOTICE_WAIVED",
            fromStatus: initialStatus,
            toStatus: initialStatus,
            note: `Pengecualian aturan 30 hari oleh HR: ${trimmedWaiver}`,
          },
        });
      }

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "CREATE",
          entityType: "OffboardingCase",
          entityId: createdCase.id,
          after: {
            employeeId: validated.employeeId,
            type: validated.type,
            status: initialStatus,
            requestedLastDate: validated.requestedLastDate,
            noticeWaived: isWaived,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(tx, "SUBMITTED", createdCase.id, {
        eventKey: createByHrEv?.id,
      });

      return createdCase;
    });

    await safeNotify(async () => {
      await notifyOffboarding("SUBMITTED", created.id);
      if (isWaived) {
        await notifyOffboarding("NOTICE_WAIVED", created.id);
      }
    });
    revalidateOffboardingPaths(created.id);

    return {
      success: true as const,
      message: "Kasus offboarding berhasil dibuat.",
      data: { id: created.id, status: created.status },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal membuat kasus offboarding."),
    };
  }
}

/**
 * 3. Pembatalan kasus (karyawan sampai IN_PROGRESS; HR sampai APPROVED).
 */
export async function cancelCaseAction(input: CancelCaseInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = cancelCaseSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });

    const canOwnerCancel =
      role.isOwner &&
      (current.status === "PENDING_MANAGER" ||
        current.status === "PENDING_HR" ||
        current.status === "IN_PROGRESS");
    const canHrCancel = role.isHr;

    if (!canOwnerCancel && !canHrCancel) {
      throw new ForbiddenError("hris.offboarding.cancel");
    }

    const nextStatus = canTransition(current.status, "CANCEL");
    if (!nextStatus) {
      throw new OffboardingActionError("Kasus pada status saat ini tidak dapat dibatalkan.");
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: current.status },
        data: { status: nextStatus },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "CANCEL",
          fromStatus: current.status,
          toStatus: nextStatus,
          note: validated.reason,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: current.status },
          after: { status: nextStatus, cancelReason: validated.reason },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    await safeNotify(() => notifyOffboarding("CANCELLED", current.id));
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Kasus offboarding berhasil dibatalkan.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal membatalkan kasus offboarding."),
    };
  }
}

/**
 * 4. Keputusan atasan langsung: CONFIRM atau OBJECT (tanpa tombol tolak untuk resign).
 */
export async function managerDecisionAction(input: ManagerDecisionInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = managerDecisionSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isManager) {
      throw new OffboardingActionError(
        "Hanya atasan langsung pegawai yang berwenang memproses tahap ini.",
      );
    }

    const action = validated.decision === "CONFIRM" ? "MANAGER_CONFIRM" : "MANAGER_OBJECT";
    const nextStatus = canTransition(current.status, action);
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "PENDING_MANAGER" },
        data: {
          status: nextStatus,
          managerDecidedById: actor.userId,
          managerDecidedAt: now,
          ...(validated.decision === "OBJECT"
            ? { managerObjectionNote: validated.note }
            : {}),
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      const mgrEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action,
          fromStatus: "PENDING_MANAGER",
          toStatus: nextStatus,
          note:
            validated.decision === "OBJECT"
              ? `Catatan keberatan atasan: ${validated.note}`
              : validated.note || "Dikonfirmasi oleh atasan langsung.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "PENDING_MANAGER" },
          after: { status: nextStatus, managerDecision: validated.decision },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(
        tx,
        validated.decision === "OBJECT" ? "MANAGER_OBJECTED" : "MANAGER_CONFIRMED",
        current.id,
        { eventKey: mgrEv?.id ?? now.toISOString() },
      );
    });

    await safeNotify(() =>
      notifyOffboarding(
        validated.decision === "OBJECT" ? "MANAGER_OBJECTED" : "MANAGER_CONFIRMED",
        current.id,
      ),
    );
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message:
        validated.decision === "OBJECT"
          ? "Keberatan Anda telah dicatat dan kasus diteruskan ke HR."
          : "Pengajuan berhasil dikonfirmasi dan diteruskan ke HR.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memproses keputusan atasan."),
    };
  }
}

/**
 * 5. Persetujuan HR untuk memulai proses offboarding (PENDING_HR -> IN_PROGRESS) & membuat checklist otomatis.
 */
export async function hrApproveAction(input: HrApproveInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = hrApproveSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);

    if (validated.reassignManagerId && validated.reassignManagerId === current.employeeId) {
      throw new OffboardingActionError("Pegawai pemohon tidak dapat ditetapkan sebagai atasan peninjau.");
    }

    const nextStatus = canTransition(current.status, "HR_APPROVE");
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    const now = new Date();
    const clearanceSummary = await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "PENDING_HR" },
        data: {
          status: nextStatus,
          template: validated.template,
          hasServiceBond: validated.hasServiceBond,
          hrDecidedById: actor.userId,
          hrDecidedAt: now,
          ...(validated.reassignManagerId !== undefined
            ? {
                approverManagerId: validated.reassignManagerId,
                managerSkipped: !validated.reassignManagerId,
              }
            : {}),
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      const built = await buildClearanceItems(tx, current.id, current.employeeId);

      const hrApproveEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "HR_APPROVE",
          fromStatus: "PENDING_HR",
          toStatus: nextStatus,
          note: `Proses offboarding dimulai (versi formulir: ${validated.template === "CONSULTANT" ? "Konsultan" : "Karyawan"}).`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "PENDING_HR" },
          after: {
            status: nextStatus,
            template: validated.template,
            hasServiceBond: validated.hasServiceBond,
            clearanceItemsCreated: built.totalCreated,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(tx, "HR_APPROVED", current.id, {
        eventKey: hrApproveEv?.id ?? now.toISOString(),
      });
      if (built.itItemTitles.length > 0) {
        await enqueueOffboardingEmailsInTx(tx, "IT_ITEMS_CREATED", current.id, {
          itItemTitles: built.itItemTitles,
          eventKey: hrApproveEv?.id ?? now.toISOString(),
        });
      }

      return built;
    });

    await safeNotify(async () => {
      await notifyOffboarding("HR_APPROVED", current.id);
      if (clearanceSummary.itItemTitles.length > 0) {
        await notifyOffboarding("IT_ITEMS_CREATED", current.id, {
          itItemTitles: clearanceSummary.itItemTitles,
        });
      }
    });
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Kasus disetujui HR. Checklist fasilitas telah dibuat otomatis.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memulai proses offboarding."),
    };
  }
}

/**
 * 6. Perubahan tanggal terakhir bekerja oleh HR pada tahap PENDING_HR.
 */
export async function changeLastDateAction(input: ChangeLastDateInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = changeLastDateSchema.parse(input);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        type: true,
        status: true,
        submittedAt: true,
        requestedLastDate: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    const nextStatus = canTransition(current.status, "HR_CHANGE_DATE");
    if (!nextStatus) {
      throw new OffboardingActionError(
        "Perubahan tanggal terakhir bekerja hanya dapat dilakukan pada tahap Menunggu HR.",
      );
    }

    const submittedOn = getTodayDateStringInTimeZone("Asia/Jakarta", current.submittedAt);
    const trimmedWaiver = validated.waiverReason?.trim();
    const withoutWaiver = validateNoticeRule({
      type: current.type,
      submittedOn,
      requestedLastDate: validated.newLastDate,
    });
    const isWaived = !withoutWaiver.ok && Boolean(trimmedWaiver);

    const noticeCheck = validateNoticeRule({
      type: current.type,
      submittedOn,
      requestedLastDate: validated.newLastDate,
      waiver: trimmedWaiver ? { reason: trimmedWaiver } : undefined,
    });
    if (!noticeCheck.ok) {
      return { success: false as const, message: noticeCheck.message };
    }

    const oldDateStr = current.requestedLastDate.toISOString().slice(0, 10);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "PENDING_HR" },
        data: {
          requestedLastDate: new Date(`${validated.newLastDate}T00:00:00.000Z`),
          ...(isWaived
            ? {
                noticeWaivedById: actor.userId,
                noticeWaivedAt: now,
                noticeWaiverReason: trimmedWaiver,
              }
            : {}),
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      const dateEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "HR_CHANGE_DATE",
          fromStatus: "PENDING_HR",
          toStatus: "PENDING_HR",
          note: `Tanggal terakhir diubah dari ${oldDateStr} menjadi ${validated.newLastDate}. Alasan: ${validated.reason}`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { requestedLastDate: oldDateStr },
          after: {
            requestedLastDate: validated.newLastDate,
            reason: validated.reason,
            noticeWaived: isWaived,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(tx, "DATE_CHANGED", current.id, {
        eventKey: dateEv?.id ?? now.toISOString(),
      });
    });

    await safeNotify(async () => {
      await notifyOffboarding("DATE_CHANGED", current.id);
      if (isWaived) {
        await notifyOffboarding("NOTICE_WAIVED", current.id);
      }
    });
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Tanggal terakhir bekerja berhasil diperbarui.",
      data: { id: current.id, requestedLastDate: validated.newLastDate },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengubah tanggal terakhir bekerja."),
    };
  }
}

/**
 * 7. Pengajuan pengesahan (mode DELEGATED atau HR_DIRECT).
 */
export async function submitApprovalAction(input: SubmitApprovalInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = submitApprovalSchema.parse(input);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);

    const readiness = await getOffboardingReadiness(current.id);
    if (!readiness.ready) {
      const labels = readiness.blocking.map((b) => b.label).join(" ");
      return {
        success: false as const,
        message: `Syarat pengesahan belum lengkap: ${labels}`,
      };
    }

    const now = new Date();

    if (validated.mode === "DELEGATED") {
      if (validated.finalApproverId === current.employeeId) {
        return {
          success: false as const,
          message: "Pegawai pemohon tidak dapat ditunjuk sebagai pengesah akhir.",
        };
      }

      const approver = await prisma.employee.findUnique({
        where: { id: validated.finalApproverId },
        select: {
          id: true,
          status: true,
          deletedAt: true,
          userId: true,
          user: { select: { isActive: true } },
        },
      });
      if (
        !approver ||
        approver.deletedAt ||
        (approver.status !== "ACTIVE" && approver.status !== "PROBATION") ||
        !approver.userId ||
        !approver.user?.isActive
      ) {
        return {
          success: false as const,
          message: "Pengesah akhir harus merupakan pegawai aktif yang memiliki akun login aktif.",
        };
      }

      const nextStatus = canTransition(current.status, "SUBMIT_APPROVAL");
      if (!nextStatus) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      await prisma.$transaction(async (tx) => {
        const updated = await tx.offboardingCase.updateMany({
          where: { id: current.id, status: "IN_PROGRESS" },
          data: {
            status: nextStatus,
            approvalMode: "DELEGATED",
            finalApproverId: validated.finalApproverId,
            finalApprovalNote: validated.note ?? null,
          },
        });
        if (updated.count === 0) {
          throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
        }

        const submitAppEv = await tx.offboardingEvent.create({
          data: {
            caseId: current.id,
            actorId: actor.userId,
            action: "SUBMIT_APPROVAL",
            fromStatus: "IN_PROGRESS",
            toStatus: nextStatus,
            note: validated.note || "Diajukan kepada pengesah akhir.",
          },
        });

        await writeAudit(
          {
            actorUserId: actor.userId,
            actorEmail: actor.userEmail,
            app: "hris",
            action: "UPDATE",
            entityType: "OffboardingCase",
            entityId: current.id,
            before: { status: "IN_PROGRESS" },
            after: {
              status: nextStatus,
              approvalMode: "DELEGATED",
              finalApproverId: validated.finalApproverId,
            },
            ip: actor.ip,
            userAgent: actor.userAgent,
          },
          tx,
        );

        await enqueueOffboardingEmailsInTx(tx, "SUBMITTED_FOR_APPROVAL", current.id, {
          eventKey: submitAppEv?.id ?? now.toISOString(),
        });
      });

      await safeNotify(() => notifyOffboarding("SUBMITTED_FOR_APPROVAL", current.id));
      revalidateOffboardingPaths(current.id);

      return {
        success: true as const,
        message: "Kasus berhasil diajukan ke pengesah akhir.",
        data: { id: current.id, status: nextStatus },
      };
    }

    // Mode HR_DIRECT
    const nextStatus = canTransition(current.status, "HR_DIRECT_APPROVE");
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    const eventNote = validated.note
      ? `Disahkan langsung oleh HR (${actor.userName}). Catatan: ${validated.note}`
      : `Disahkan langsung oleh HR (${actor.userName}).`;

    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "IN_PROGRESS" },
        data: {
          status: nextStatus,
          approvalMode: "HR_DIRECT",
          finalApproverId: null,
          finalApprovedById: actor.userId,
          finalApprovedAt: now,
          finalApprovalNote: validated.note ?? null,
          finalApprovalNotifyEmployeeId: validated.notifyEmployeeId ?? null,
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      const directEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "HR_DIRECT_APPROVE",
          fromStatus: "IN_PROGRESS",
          toStatus: nextStatus,
          note: eventNote,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "IN_PROGRESS" },
          after: {
            status: nextStatus,
            approvalMode: "HR_DIRECT",
            finalApprovalNotifyEmployeeId: validated.notifyEmployeeId ?? null,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(tx, "HR_DIRECT_APPROVED", current.id, {
        notifyEmployeeId: validated.notifyEmployeeId ?? null,
        eventKey: directEv?.id ?? now.toISOString(),
      });
    });

    await safeNotify(() =>
      notifyOffboarding("HR_DIRECT_APPROVED", current.id, {
        notifyEmployeeId: validated.notifyEmployeeId ?? null,
      }),
    );
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Kasus berhasil disahkan langsung oleh HR.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memproses pengesahan offboarding."),
    };
  }
}

/**
 * 8. Keputusan pengesah akhir: APPROVE atau RETURN.
 */
export async function finalDecisionAction(input: FinalDecisionInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = finalDecisionSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isFinalApprover) {
      throw new OffboardingActionError("Hanya pengesah akhir yang ditunjuk yang berwenang memproses tahap ini.");
    }

    const action = validated.decision === "APPROVE" ? "FINAL_APPROVE" : "FINAL_RETURN";
    const nextStatus = canTransition(current.status, action);
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "PENDING_APPROVAL" },
        data:
          validated.decision === "APPROVE"
            ? {
                status: nextStatus,
                finalApprovedById: actor.userId,
                finalApprovedAt: now,
                finalApprovalNote: validated.note ?? null,
              }
            : {
                status: nextStatus,
                finalApprovalNote: validated.note,
              },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      const finalEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action,
          fromStatus: "PENDING_APPROVAL",
          toStatus: nextStatus,
          note:
            validated.decision === "RETURN"
              ? `Dikembalikan oleh pengesah: ${validated.note}`
              : validated.note || "Disahkan oleh pengesah akhir.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "PENDING_APPROVAL" },
          after: { status: nextStatus, finalDecision: validated.decision },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      await enqueueOffboardingEmailsInTx(
        tx,
        validated.decision === "APPROVE" ? "FINAL_APPROVED" : "FINAL_RETURNED",
        current.id,
        { eventKey: finalEv?.id ?? now.toISOString() },
      );
    });

    await safeNotify(() =>
      notifyOffboarding(
        validated.decision === "APPROVE" ? "FINAL_APPROVED" : "FINAL_RETURNED",
        current.id,
      ),
    );
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message:
        validated.decision === "APPROVE"
          ? "Pengesahan berhasil disetujui."
          : "Kasus dikembalikan ke HR untuk dilengkapi.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memproses keputusan pengesahan."),
    };
  }
}

/**
 * 9. Menarik kembali pengajuan pengesahan (PENDING_APPROVAL -> IN_PROGRESS) untuk mengganti pengesah.
 */
export async function withdrawApprovalAction(input: { caseId: string }) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const caseId = z.string().trim().min(1).parse(input.caseId);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    const nextStatus = canTransition(current.status, "WITHDRAW_APPROVAL");
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "PENDING_APPROVAL" },
        data: {
          status: nextStatus,
          finalApproverId: null,
          approvalMode: null,
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "WITHDRAW_APPROVAL",
          fromStatus: "PENDING_APPROVAL",
          toStatus: nextStatus,
          note: "Pengajuan pengesahan ditarik kembali oleh HR.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "PENDING_APPROVAL" },
          after: { status: nextStatus },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Pengajuan pengesahan berhasil ditarik kembali.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menarik kembali pengajuan pengesahan."),
    };
  }
}

/**
 * 10. Penonaktifan akses & status pegawai secara manual oleh HR sebelum atau pada hari terakhir.
 * Status kasus tetap (atau dapat ditutup melalui closeCaseAction setelah syarat lengkap).
 */
export async function completeNowAction(input: { caseId: string; note?: string }) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const parsed = z
      .object({
        caseId: z.string().trim().min(1),
        note: z.string().trim().max(1000).optional(),
      })
      .parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: parsed.caseId },
      select: {
        id: true,
        employeeId: true,
        type: true,
        status: true,
        requestedLastDate: true,
        exitAppliedAt: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (
      current.status !== "IN_PROGRESS" &&
      current.status !== "PENDING_APPROVAL" &&
      current.status !== "APPROVED"
    ) {
      throw new OffboardingActionError(
        "Penonaktifan manual hanya dapat dijalankan saat kasus sedang diproses atau sudah disetujui.",
      );
    }
    if (current.exitAppliedAt) {
      throw new OffboardingActionError("Akses dan status berhenti pegawai sudah diterapkan sebelumnya.");
    }

    const exitParams = resolveExitParamsFromType(current.type);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const marked = await tx.offboardingCase.updateMany({
        where: {
          id: current.id,
          exitAppliedAt: null,
          status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
        },
        data: { exitAppliedAt: now },
      });
      if (marked.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      await tx.clearanceItem.updateMany({
        where: {
          caseId: current.id,
          refId: HRIS_ACCOUNT_REF_ID,
          status: "PENDING",
        },
        data: {
          status: "DONE",
          doneById: actor.userId,
          doneAt: now,
          note: "Akun HRIS dinonaktifkan bersama penonaktifan pegawai.",
        },
      });

      await applyEmployeeExit(tx, {
        employeeId: current.employeeId,
        status: exitParams.status,
        lastWorkingDate: current.requestedLastDate,
        contractOutcome: exitParams.contractOutcome,
        actor: {
          id: actor.userId,
          email: actor.userEmail,
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        caseId: current.id,
        reasonLabel: exitParams.reasonLabel,
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "APPLY_EXIT_MANUAL",
          fromStatus: current.status,
          toStatus: current.status,
          note: parsed.note
            ? `Akses dicabut dan pegawai dinonaktifkan oleh HR. Catatan: ${parsed.note}`
            : "Akses dicabut dan pegawai dinonaktifkan oleh HR.",
        },
      });
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Akses login berhasil dicabut dan status pegawai telah dinonaktifkan.",
      data: { id: current.id },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menonaktifkan pegawai."),
    };
  }
}

/**
 * 11. Menutup kasus (APPROVED -> COMPLETED) setelah akses dicabut dan seluruh syarat terpenuhi.
 */
export async function closeCaseAction(input: { caseId: string }) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const caseId = z.string().trim().min(1).parse(input.caseId);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        employeeId: true,
        status: true,
        exitAppliedAt: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (!current.exitAppliedAt) {
      return {
        success: false as const,
        message: "Kasus belum dapat ditutup karena akses pegawai belum dicabut.",
      };
    }

    const readiness = await getOffboardingReadiness(current.id);
    if (!readiness.ready) {
      const labels = readiness.blocking.map((b) => b.label).join(" ");
      return {
        success: false as const,
        message: `Kasus belum dapat ditutup karena syarat belum lengkap: ${labels}`,
      };
    }

    const nextStatus = canTransition(current.status, "CLOSE");
    if (!nextStatus) {
      throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const updated = await tx.offboardingCase.updateMany({
        where: { id: current.id, status: "APPROVED", exitAppliedAt: { not: null } },
        data: {
          status: nextStatus,
          completedById: actor.userId,
          completedAt: now,
        },
      });
      if (updated.count === 0) {
        throw new OffboardingActionError("Status kasus sudah berubah. Silakan muat ulang halaman.");
      }

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "CLOSE",
          fromStatus: "APPROVED",
          toStatus: nextStatus,
          note: "Kasus offboarding ditutup oleh HR.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          before: { status: "APPROVED" },
          after: { status: nextStatus },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    await safeNotify(() => notifyOffboarding("CLOSED", current.id));
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Kasus offboarding berhasil ditutup.",
      data: { id: current.id, status: nextStatus },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menutup kasus offboarding."),
    };
  }
}

/**
 * 12. Mengirim pengingat ke pihak yang sedang ditunggu (maksimal 1 kali per hari per kasus).
 */
export async function remindAction(input: { caseId: string }) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const caseId = z.string().trim().min(1).parse(input.caseId);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (
      current.status === "COMPLETED" ||
      current.status === "REJECTED" ||
      current.status === "CANCELLED"
    ) {
      return {
        success: false as const,
        message: "Kasus sudah berakhir sehingga pengingat tidak diperlukan.",
      };
    }

    const todayStr = getTodayDateStringInTimeZone("Asia/Jakarta");
    const startOfTodayUtc = new Date(`${todayStr}T00:00:00+07:00`);

    const recentRemind = await prisma.offboardingEvent.findFirst({
      where: {
        caseId: current.id,
        action: "REMIND",
        createdAt: { gte: startOfTodayUtc },
      },
      select: { id: true },
    });

    if (recentRemind) {
      return {
        success: false as const,
        message: "Pengingat untuk kasus ini sudah dikirim hari ini.",
      };
    }

    await prisma.$transaction(async (tx) => {
      const remindEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "REMIND",
          fromStatus: current.status,
          toStatus: current.status,
          note: "HR mengirim pengingat tindak lanjut.",
        },
      });

      await enqueueOffboardingEmailsInTx(tx, "REMIND", current.id, {
        eventKey: remindEv?.id,
        todayStr,
      });
    });

    await safeNotify(() => notifyOffboarding("REMIND", current.id));
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: "Pengingat berhasil dikirim kepada pihak yang sedang ditunggu.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengirim pengingat."),
    };
  }
}

/**
 * 13. Pencatatan data berhenti historis oleh HR (tanggal lampau, tanpa checklist/interview).
 */
export async function recordHistoricalExitAction(input: HistoricalEntryInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = historicalEntrySchema.parse(input);
    assertNotSelf(validated.employeeId, actor.employeeId);

    const lastWorkingDate = new Date(`${validated.lastWorkingDate}T00:00:00.000Z`);
    const todayStr = getTodayDateStringInTimeZone("Asia/Jakarta");
    assertHistoricalExitAllowed({
      lastWorkingDate,
      isHr: true,
      today: todayStr,
    });

    await prisma.$transaction(async (tx) => {
      await assertNoActiveOffboardingCase(tx, validated.employeeId);
      await applyEmployeeExit(tx, {
        employeeId: validated.employeeId,
        status: validated.status,
        lastWorkingDate,
        contractOutcome: validated.contractOutcome,
        actor: {
          id: actor.userId,
          email: actor.userEmail,
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        reasonLabel: validated.reasonLabel || "Entri historis",
      });
    });

    revalidateOffboardingPaths();
    return {
      success: true as const,
      message: "Data berhenti historis berhasil dicatat.",
      data: { employeeId: validated.employeeId, status: validated.status },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mencatat data berhenti historis."),
    };
  }
}

/**
 * 14. Menyimpan (buat atau ubah) satu baris serah terima pekerjaan oleh karyawan (atau HR jika bukan kasus sendiri).
 */
export async function saveHandoverItemAction(input: HandoverItemInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = handoverItemSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isOwner && !role.isHr) {
      throw new ForbiddenError("hris.offboarding.handover.write");
    }
    if (current.status !== "IN_PROGRESS") {
      throw new OffboardingActionError(
        "Serah terima hanya dapat diubah saat kasus berada pada tahap Sedang Diproses.",
      );
    }

    const saved = await prisma.$transaction(async (tx) => {
      if (validated.id) {
        const existing = await tx.handoverItem.findUnique({
          where: { id: validated.id },
          select: { id: true, caseId: true, status: true },
        });
        if (!existing || existing.caseId !== current.id) {
          throw new OffboardingActionError("Baris serah terima tidak ditemukan.");
        }
        if (existing.status === "VERIFIED") {
          throw new OffboardingActionError("Baris serah terima yang sudah terverifikasi tidak dapat diubah.");
        }
        return tx.handoverItem.update({
          where: { id: existing.id },
          data: {
            subject: validated.subject,
            projectLeader: validated.projectLeader ?? null,
            jobDesc: validated.jobDesc,
            outputDetail: validated.outputDetail ?? null,
            outputLocation: validated.outputLocation ?? null,
            followUp: validated.followUp ?? null,
            receiverId: validated.receiverId ?? null,
            sortOrder: validated.sortOrder ?? 0,
            status: "DRAFT",
          },
          select: { id: true },
        });
      }

      return tx.handoverItem.create({
        data: {
          caseId: current.id,
          subject: validated.subject,
          projectLeader: validated.projectLeader ?? null,
          jobDesc: validated.jobDesc,
          outputDetail: validated.outputDetail ?? null,
          outputLocation: validated.outputLocation ?? null,
          followUp: validated.followUp ?? null,
          receiverId: validated.receiverId ?? null,
          sortOrder: validated.sortOrder ?? 0,
          status: "DRAFT",
        },
        select: { id: true },
      });
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Baris serah terima berhasil disimpan.",
      data: { id: saved.id },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menyimpan baris serah terima."),
    };
  }
}

/**
 * 15. Menghapus satu baris serah terima yang masih berstatus DRAFT atau REVISION.
 */
export async function deleteHandoverItemAction(input: { itemId: string }) {
  try {
    const actor = await getAuthenticatedUser();
    const itemId = z.string().trim().min(1).parse(input.itemId);

    const item = await prisma.handoverItem.findUnique({
      where: { id: itemId },
      select: {
        id: true,
        caseId: true,
        status: true,
        case: {
          select: {
            id: true,
            employeeId: true,
            approverManagerId: true,
            finalApproverId: true,
            status: true,
          },
        },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Baris serah terima tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: item.case,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isOwner && !role.isHr) {
      throw new ForbiddenError("hris.offboarding.handover.delete");
    }
    if (item.case.status !== "IN_PROGRESS" || item.status === "VERIFIED") {
      throw new OffboardingActionError("Baris serah terima tidak dapat dihapus pada status saat ini.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.handoverItem.delete({ where: { id: item.id } });
    });

    revalidateOffboardingPaths(item.caseId);
    return {
      success: true as const,
      message: "Baris serah terima berhasil dihapus.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menghapus baris serah terima."),
    };
  }
}

/**
 * 16. Mengirim seluruh baris serah terima DRAFT/REVISION agar diverifikasi atasan.
 */
export async function submitHandoverAction(input: { caseId: string }) {
  try {
    const actor = await getAuthenticatedUser();
    const caseId = z.string().trim().min(1).parse(input.caseId);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isOwner) {
      throw new ForbiddenError("hris.offboarding.handover.submit");
    }
    if (current.status !== "IN_PROGRESS") {
      throw new OffboardingActionError("Pengiriman serah terima hanya berlaku saat kasus Sedang Diproses.");
    }

    const submittedCount = await prisma.$transaction(async (tx) => {
      const res = await tx.handoverItem.updateMany({
        where: { caseId: current.id, status: { in: ["DRAFT", "REVISION"] } },
        data: { status: "SUBMITTED" },
      });
      if (res.count === 0) {
        throw new OffboardingActionError("Tidak ada baris serah terima baru untuk dikirim.");
      }

      const handoverEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "HANDOVER_SUBMITTED",
          fromStatus: current.status,
          toStatus: current.status,
          note: `${res.count} baris serah terima dikirim untuk verifikasi.`,
        },
      });

      await enqueueOffboardingEmailsInTx(tx, "HANDOVER_SUBMITTED", current.id, {
        eventKey: handoverEv?.id,
      });

      return res.count;
    });

    await safeNotify(() => notifyOffboarding("HANDOVER_SUBMITTED", current.id));
    revalidateOffboardingPaths(current.id);

    return {
      success: true as const,
      message: `${submittedCount} baris serah terima berhasil dikirim untuk verifikasi.`,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengirim serah terima pekerjaan."),
    };
  }
}

/**
 * 17. Verifikasi atau permintaan revisi baris serah terima oleh atasan langsung (atau HR sebagai fallback).
 */
export async function verifyHandoverAction(input: VerifyHandoverInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = verifyHandoverSchema.parse(input);

    const item = await prisma.handoverItem.findUnique({
      where: { id: validated.itemId },
      select: {
        id: true,
        caseId: true,
        status: true,
        case: {
          select: {
            id: true,
            employeeId: true,
            approverManagerId: true,
            finalApproverId: true,
            managerSkipped: true,
            status: true,
          },
        },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Baris serah terima tidak ditemukan.");
    }

    assertNotSelf(item.case.employeeId, actor.employeeId);
    const role = getCaseRole({
      caseRow: item.case,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isManager && !role.isHr) {
      throw new OffboardingActionError(
        "Hanya atasan langsung atau HR yang berwenang memverifikasi serah terima.",
      );
    }
    if (item.case.status !== "IN_PROGRESS") {
      throw new OffboardingActionError("Verifikasi serah terima hanya berlaku saat kasus Sedang Diproses.");
    }

    const now = new Date();
    const nextStatus = validated.decision === "VERIFY" ? "VERIFIED" : "REVISION";

    await prisma.$transaction(async (tx) => {
      await tx.handoverItem.update({
        where: { id: item.id },
        data: {
          status: nextStatus,
          reviewNote: validated.note ?? null,
          verifiedById: validated.decision === "VERIFY" ? actor.userId : null,
          verifiedAt: validated.decision === "VERIFY" ? now : null,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: item.caseId,
          actorId: actor.userId,
          action: validated.decision === "VERIFY" ? "HANDOVER_VERIFIED" : "HANDOVER_REVISION",
          fromStatus: item.case.status,
          toStatus: item.case.status,
          note:
            validated.decision === "REVISION"
              ? `Revisi serah terima diminta: ${validated.note}`
              : "Baris serah terima diverifikasi.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "HandoverItem",
          entityId: item.id,
          before: { status: item.status },
          after: { status: nextStatus },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      if (validated.decision === "REVISION") {
        await enqueueOffboardingEmailsInTx(tx, "HANDOVER_REVISION", item.caseId);
      }
    });

    if (validated.decision === "REVISION") {
      await safeNotify(() => notifyOffboarding("HANDOVER_REVISION", item.caseId));
    }
    revalidateOffboardingPaths(item.caseId);

    return {
      success: true as const,
      message:
        validated.decision === "VERIFY"
          ? "Baris serah terima berhasil diverifikasi."
          : "Permintaan revisi serah terima telah dikirim ke pegawai.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memproses verifikasi serah terima."),
    };
  }
}

/**
 * 18. Penyimpanan umpan balik oleh karyawan pemilik kasus (atasan dan HR ditolak).
 */
export async function saveFeedbackAction(input: FeedbackInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = feedbackSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isOwner) {
      throw new OffboardingActionError("Hanya karyawan pemilik kasus yang dapat mengisi umpan balik.");
    }
    if (current.status !== "IN_PROGRESS") {
      throw new OffboardingActionError("Umpan balik hanya dapat disimpan saat kasus Sedang Diproses.");
    }

    await prisma.$transaction(async (tx) => {
      await tx.offboardingCase.update({
        where: { id: current.id },
        data: {
          feedbackLearning: validated.feedbackLearning,
          feedbackImprovement: validated.feedbackImprovement,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "FEEDBACK_SAVED",
          fromStatus: current.status,
          toStatus: current.status,
          note: "Umpan balik karyawan tersimpan.",
        },
      });
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Umpan balik Anda berhasil disimpan.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menyimpan umpan balik."),
    };
  }
}

/**
 * 19. Pengiriman formulir exit interview oleh karyawan pemilik kasus (terkunci setelah HR menyelesaikan).
 */
export async function submitExitInterviewAction(input: ExitInterviewEmployeeInput) {
  try {
    const actor = await getAuthenticatedUser();
    const validated = exitInterviewEmployeeSchema.parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
        exitInterview: { select: { id: true, completedAt: true } },
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: actor.employeeId,
      isHr: actor.isHr,
    });
    if (!role.isOwner) {
      throw new OffboardingActionError("Hanya karyawan pemilik kasus yang dapat mengisi exit interview.");
    }
    if (current.status !== "IN_PROGRESS") {
      throw new OffboardingActionError("Exit interview hanya dapat diisi saat kasus Sedang Diproses.");
    }
    if (current.exitInterview?.completedAt) {
      throw new OffboardingActionError(
        "Jawaban exit interview sudah terkunci karena wawancara telah diselesaikan oleh HR.",
      );
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.exitInterview.upsert({
        where: { caseId: current.id },
        create: {
          caseId: current.id,
          reason: validated.reason,
          explanation: validated.explanation,
          suggestions: validated.suggestions ?? null,
          submittedAt: now,
        },
        update: {
          reason: validated.reason,
          explanation: validated.explanation,
          suggestions: validated.suggestions ?? null,
          submittedAt: now,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "INTERVIEW_SUBMITTED",
          fromStatus: current.status,
          toStatus: current.status,
          note: "Karyawan telah mengirim formulir exit interview.",
        },
      });
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Formulir exit interview Anda berhasil dikirim.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengirim formulir exit interview."),
    };
  }
}

/**
 * 20. Penjadwalan dan pencatatan pewawancara exit interview oleh HR.
 */
export async function scheduleInterviewAction(input: ExitInterviewHrInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = exitInterviewHrSchema.parse(input);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: {
        id: true,
        employeeId: true,
        status: true,
        exitInterview: { select: { id: true, completedAt: true } },
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (current.exitInterview?.completedAt) {
      throw new OffboardingActionError("Wawancara sudah diselesaikan sehingga jadwal tidak dapat diubah.");
    }

    const scheduledDate = validated.scheduledAt ? new Date(validated.scheduledAt) : null;
    let interviewerUserId: string | null = null;
    if (scheduledDate && validated.interviewerId) {
      const emp = await prisma.employee.findUnique({
        where: { id: validated.interviewerId },
        select: { userId: true },
      });
      interviewerUserId = emp?.userId ?? null;
    }

    await prisma.$transaction(async (tx) => {
      await tx.exitInterview.upsert({
        where: { caseId: current.id },
        create: {
          caseId: current.id,
          scheduledAt: scheduledDate,
          interviewerId: validated.interviewerId ?? null,
          interviewerNote: validated.interviewerNote ?? null,
        },
        update: {
          ...(validated.scheduledAt !== undefined ? { scheduledAt: scheduledDate } : {}),
          ...(validated.interviewerId !== undefined ? { interviewerId: validated.interviewerId } : {}),
          ...(validated.interviewerNote !== undefined
            ? { interviewerNote: validated.interviewerNote }
            : {}),
        },
      });

      const interviewEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "INTERVIEW_SCHEDULED",
          fromStatus: current.status,
          toStatus: current.status,
          note: scheduledDate
            ? `Jadwal exit interview ditetapkan pada ${scheduledDate.toISOString()}.`
            : "Detail exit interview diperbarui oleh HR.",
        },
      });

      if (scheduledDate) {
        await enqueueOffboardingEmailsInTx(tx, "INTERVIEW_SCHEDULED", current.id, {
          interviewerUserId,
          eventKey: interviewEv?.id,
          scheduledAtIso: scheduledDate.toISOString(),
        });
      }
    });

    if (scheduledDate) {
      await safeNotify(() =>
        notifyOffboarding("INTERVIEW_SCHEDULED", current.id, { interviewerUserId }),
      );
    }

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Jadwal dan catatan exit interview berhasil disimpan.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menyimpan jadwal exit interview."),
    };
  }
}

/**
 * 21. Penyelesaian exit interview oleh HR (mengunci jawaban karyawan).
 */
export async function completeInterviewAction(input: { caseId: string; interviewerNote?: string }) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const parsed = z
      .object({
        caseId: z.string().trim().min(1),
        interviewerNote: z.string().trim().max(5000).optional(),
      })
      .parse(input);

    const current = await prisma.offboardingCase.findUnique({
      where: { id: parsed.caseId },
      select: {
        id: true,
        employeeId: true,
        status: true,
        exitInterview: { select: { id: true, submittedAt: true, completedAt: true } },
      },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (!current.exitInterview?.submittedAt) {
      throw new OffboardingActionError(
        "Karyawan belum mengirim formulir exit interview. Gunakan 'Lewati dengan alasan' jika tidak dapat diisi.",
      );
    }
    if (current.exitInterview.completedAt) {
      throw new OffboardingActionError("Exit interview sudah diselesaikan sebelumnya.");
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.exitInterview.update({
        where: { caseId: current.id },
        data: {
          completedAt: now,
          ...(parsed.interviewerNote !== undefined ? { interviewerNote: parsed.interviewerNote } : {}),
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "INTERVIEW_COMPLETED",
          fromStatus: current.status,
          toStatus: current.status,
          note: "Exit interview diselesaikan oleh HR dan jawaban dikunci.",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "ExitInterview",
          entityId: current.exitInterview!.id,
          after: { completedAt: now.toISOString() },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Exit interview berhasil diselesaikan dan jawaban kini terkunci.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menyelesaikan exit interview."),
    };
  }
}

/**
 * 22. Konfirmasi item fasilitas tanggung jawab HR (non-aset).
 */
export async function confirmClearanceAction(input: ClearanceActionInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = clearanceActionSchema.parse(input);
    const item = await prisma.clearanceItem.findUnique({
      where: { id: validated.itemId },
      select: {
        id: true,
        caseId: true,
        source: true,
        responsible: true,
        title: true,
        status: true,
        case: { select: { id: true, employeeId: true, status: true } },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Item fasilitas tidak ditemukan.");
    }

    assertNotSelf(item.case.employeeId, actor.employeeId);
    if (item.source === "ASSET") {
      throw new OffboardingActionError(
        "Pengembalian aset fisik wajib menggunakan tombol konfirmasi pengembalian aset.",
      );
    }
    if (item.responsible === "IT") {
      throw new OffboardingActionError(
        "Item ini merupakan tanggung jawab Admin IT. Gunakan 'Tandai tidak berlaku' dengan alasan bila tidak relevan.",
      );
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.clearanceItem.update({
        where: { id: item.id },
        data: {
          status: validated.status,
          doneById: validated.status === "PENDING" ? null : actor.userId,
          doneAt: validated.status === "PENDING" ? null : now,
          note: validated.note ?? null,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: item.caseId,
          actorId: actor.userId,
          action: "CLEARANCE_UPDATED",
          fromStatus: item.case.status,
          toStatus: item.case.status,
          note: `Item fasilitas "${item.title}" diubah menjadi ${validated.status}.`,
        },
      });
    });

    revalidateOffboardingPaths(item.caseId);
    return {
      success: true as const,
      message: "Status item fasilitas berhasil diperbarui.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memperbarui item fasilitas."),
    };
  }
}

/**
 * 23. Konfirmasi pengembalian aset fisik oleh HR (Opsi B: wajib izin sysmgmt.asset.return:all).
 * Memakai fungsi bersama `returnAssetAssignment` dari `@pspk/db` secara idempoten.
 */
export async function returnAssetClearanceAction(input: ReturnAssetClearanceInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "sysmgmt.asset.return:all");

    const validated = returnAssetClearanceSchema.parse(input);
    const item = await prisma.clearanceItem.findUnique({
      where: { id: validated.itemId },
      select: {
        id: true,
        caseId: true,
        source: true,
        refId: true,
        title: true,
        status: true,
        case: { select: { id: true, employeeId: true, status: true } },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Item aset offboarding tidak ditemukan.");
    }

    assertNotSelf(item.case.employeeId, actor.employeeId);
    if (item.source !== "ASSET") {
      throw new OffboardingActionError("Item ini bukan item pengembalian aset fisik.");
    }

    const now = new Date();
    let alreadyReturned = false;

    await prisma.$transaction(async (tx) => {
      if (item.refId) {
        const assetResult = await returnAssetAssignment(tx, {
          assignmentId: item.refId,
          conditionIn: validated.conditionIn,
          nextStatus: validated.nextStatus,
          notes: validated.note ?? "Dikembalikan melalui proses offboarding HRIS",
          returnedAt: now,
        });
        alreadyReturned = assetResult.alreadyReturned;
      }

      const finalNote = alreadyReturned
        ? `Aset sudah tercatat dikembalikan sebelumnya di System Management.${validated.note ? ` ${validated.note}` : ""}`
        : `Kondisi: ${validated.conditionIn} (Status: ${validated.nextStatus})${validated.note ? ` | ${validated.note}` : ""}`;

      await tx.clearanceItem.update({
        where: { id: item.id },
        data: {
          status: "DONE",
          doneById: actor.userId,
          doneAt: now,
          note: finalNote,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: item.caseId,
          actorId: actor.userId,
          action: "ASSET_RETURNED",
          fromStatus: item.case.status,
          toStatus: item.case.status,
          note: `Pengembalian aset "${item.title}" dikonfirmasi HR.`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "CHECKIN",
          entityType: "AssetAssignment",
          entityId: item.refId ?? item.id,
          after: {
            clearanceItemId: item.id,
            caseId: item.caseId,
            alreadyReturned,
            conditionIn: validated.conditionIn,
            nextStatus: validated.nextStatus,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(item.caseId);
    return {
      success: true as const,
      message: alreadyReturned
        ? "Aset sudah tercatat dikembalikan sebelumnya; item checklist ditandai selesai."
        : "Pengembalian aset berhasil dicatat dan status inventaris telah diperbarui.",
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengonfirmasi pengembalian aset."),
    };
  }
}

/**
 * 24. Menambahkan item fasilitas manual (termasuk lisensi perangkat lunak) dengan penanggung jawab HR atau IT.
 */
export async function addManualClearanceItemAction(input: AddManualClearanceItemInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = addManualClearanceItemSchema.parse(input);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (
      current.status === "COMPLETED" ||
      current.status === "REJECTED" ||
      current.status === "CANCELLED"
    ) {
      throw new OffboardingActionError("Tidak dapat menambah item pada kasus yang sudah berakhir.");
    }

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.clearanceItem.create({
        data: {
          caseId: current.id,
          source: "MANUAL",
          responsible: validated.responsible,
          title: validated.title,
          detail: validated.detail ?? null,
          status: "PENDING",
        },
        select: { id: true },
      });

      const clearanceEv = await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "CLEARANCE_ADDED",
          fromStatus: current.status,
          toStatus: current.status,
          note: `Item manual "${validated.title}" (${validated.responsible}) ditambahkan oleh HR.`,
        },
      });

      if (validated.responsible === "IT") {
        await enqueueOffboardingEmailsInTx(tx, "IT_ITEMS_CREATED", current.id, {
          itItemTitles: [validated.title],
          eventKey: clearanceEv?.id ?? item.id,
        });
      }

      return item;
    });

    if (validated.responsible === "IT") {
      await safeNotify(() =>
        notifyOffboarding("IT_ITEMS_CREATED", current.id, {
          itItemTitles: [validated.title],
        }),
      );
    }

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: "Item fasilitas manual berhasil ditambahkan.",
      data: { id: created.id },
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menambahkan item fasilitas manual."),
    };
  }
}

/**
 * 25. Konfirmasi item kredensial & akun kantor oleh Admin IT (`hris.offboarding.clearance_it:all`).
 */
export async function itConfirmClearanceAction(input: ItConfirmClearanceInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.clearance_it:all");

    const validated = itConfirmClearanceSchema.parse(input);
    const item = await prisma.clearanceItem.findUnique({
      where: { id: validated.itemId },
      select: {
        id: true,
        caseId: true,
        source: true,
        responsible: true,
        title: true,
        status: true,
        case: { select: { id: true, employeeId: true, status: true } },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Item tugas IT tidak ditemukan.");
    }

    assertNotSelf(item.case.employeeId, actor.employeeId);
    if (item.responsible !== "IT") {
      throw new OffboardingActionError("Item ini bukan tanggung jawab IT.");
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.clearanceItem.update({
        where: { id: item.id },
        data: {
          status: "DONE",
          doneById: actor.userId,
          doneAt: now,
          note: validated.note ?? "Dikonfirmasi selesai oleh Admin IT.",
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: item.caseId,
          actorId: actor.userId,
          action: "IT_CLEARANCE_CONFIRMED",
          fromStatus: item.case.status,
          toStatus: item.case.status,
          note: `Item IT "${item.title}" dikonfirmasi selesai oleh Admin IT.`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "ClearanceItem",
          entityId: item.id,
          before: { status: item.status },
          after: { status: "DONE", responsible: "IT" },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(item.caseId);
    return {
      success: true as const,
      message: `Item "${item.title}" berhasil dikonfirmasi selesai.`,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengonfirmasi item tugas IT."),
    };
  }
}

/**
 * 26. Mengambil daftar item tugas IT untuk halaman `/offboarding/tugas-it`.
 */
export async function getItClearanceTasksAction() {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.clearance_it:all");

    const tasks = await getItClearanceTasks();
    return {
      success: true as const,
      message: "Daftar tugas IT berhasil dimuat.",
      data: tasks,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memuat daftar tugas IT."),
    };
  }
}

/**
 * 27. Tombol "Lewati dengan alasan" oleh HR untuk serah terima, umpan balik, atau exit interview.
 */
export async function skipRequirementAction(input: SkipRequirementInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = skipRequirementSchema.parse(input);
    const current = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: { id: true, employeeId: true, status: true },
    });
    if (!current) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(current.employeeId, actor.employeeId);
    if (
      current.status === "COMPLETED" ||
      current.status === "REJECTED" ||
      current.status === "CANCELLED"
    ) {
      throw new OffboardingActionError("Syarat tidak dapat diubah pada kasus yang sudah berakhir.");
    }

    const now = new Date();
    const updateData =
      validated.requirement === "HANDOVER"
        ? {
            handoverSkippedReason: validated.reason,
            handoverSkippedById: actor.userId,
            handoverSkippedAt: now,
          }
        : validated.requirement === "FEEDBACK"
          ? {
              feedbackSkippedReason: validated.reason,
              feedbackSkippedById: actor.userId,
              feedbackSkippedAt: now,
            }
          : {
              interviewSkippedReason: validated.reason,
              interviewSkippedById: actor.userId,
              interviewSkippedAt: now,
            };

    const labelMap = {
      HANDOVER: "Serah terima",
      FEEDBACK: "Umpan balik",
      INTERVIEW: "Exit interview",
    } as const;

    await prisma.$transaction(async (tx) => {
      await tx.offboardingCase.update({
        where: { id: current.id },
        data: updateData,
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: `SKIP_${validated.requirement}`,
          fromStatus: current.status,
          toStatus: current.status,
          note: `${labelMap[validated.requirement]} — Dilewati oleh HR: ${validated.reason}`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "OffboardingCase",
          entityId: current.id,
          after: { skippedRequirement: validated.requirement, reason: validated.reason },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(current.id);
    return {
      success: true as const,
      message: `${labelMap[validated.requirement]} berhasil ditandai dilewati oleh HR.`,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal melewati syarat offboarding."),
    };
  }
}

/**
 * 28. Menandai item fasilitas (termasuk item IT saat IT tidak tersedia) sebagai NOT_APPLICABLE oleh HR dengan alasan wajib.
 */
export async function markClearanceNotApplicableAction(input: MarkClearanceNotApplicableInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");

    const validated = markClearanceNotApplicableSchema.parse(input);
    const item = await prisma.clearanceItem.findUnique({
      where: { id: validated.itemId },
      select: {
        id: true,
        caseId: true,
        title: true,
        responsible: true,
        status: true,
        case: { select: { id: true, employeeId: true, status: true } },
      },
    });
    if (!item) {
      throw new OffboardingActionError("Item fasilitas tidak ditemukan.");
    }

    assertNotSelf(item.case.employeeId, actor.employeeId);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await tx.clearanceItem.update({
        where: { id: item.id },
        data: {
          status: "NOT_APPLICABLE",
          doneById: actor.userId,
          doneAt: now,
          note: `Dinyatakan tidak berlaku oleh HR: ${validated.reason}`,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: item.caseId,
          actorId: actor.userId,
          action: "CLEARANCE_NOT_APPLICABLE",
          fromStatus: item.case.status,
          toStatus: item.case.status,
          note: `Item "${item.title}" (${item.responsible}) ditandai tidak berlaku oleh HR: ${validated.reason}`,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.userEmail,
          app: "hris",
          action: "UPDATE",
          entityType: "ClearanceItem",
          entityId: item.id,
          before: { status: item.status },
          after: { status: "NOT_APPLICABLE", reason: validated.reason },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidateOffboardingPaths(item.caseId);
    return {
      success: true as const,
      message: `Item "${item.title}" ditandai tidak berlaku.`,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal menandai item fasilitas sebagai tidak berlaku."),
    };
  }
}

/**
 * 29. Memuat data dialog pengalihan bawahan (daftar bawahan aktif, tanggungan tertunda, kandidat atasan baru, hierarki).
 */
export async function getSubordinateReassignmentDataAction(caseId: string) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");
    assertCan(actor.authCtx, "hris.employee.write:all");

    const trimmedCaseId = typeof caseId === "string" ? caseId.trim() : "";
    if (!trimmedCaseId) {
      throw new OffboardingActionError("ID kasus offboarding tidak valid.");
    }

    const data = await getSubordinateReassignmentData(trimmedCaseId);
    if (!data) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(data.oldManager.id, actor.employeeId);

    return {
      success: true as const,
      data,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal memuat data pengalihan bawahan."),
    };
  }
}

/**
 * 30. Mengalihkan seluruh atau sebagian bawahan aktif dari pegawai offboarding ke satu atasan pengganti dalam satu transaksi.
 */
export async function reassignSubordinatesAction(input: ReassignSubordinatesInput) {
  try {
    const actor = await getAuthenticatedUser();
    assertCan(actor.authCtx, "hris.offboarding.manage:all");
    assertCan(actor.authCtx, "hris.employee.write:all");

    const validated = reassignSubordinatesSchema.parse(input);

    const caseOwner = await prisma.offboardingCase.findUnique({
      where: { id: validated.caseId },
      select: { id: true, employeeId: true },
    });
    if (!caseOwner) {
      throw new OffboardingActionError("Kasus offboarding tidak ditemukan.");
    }

    assertNotSelf(caseOwner.employeeId, actor.employeeId);

    const result = await prisma.$transaction((tx) =>
      reassignSubordinatesInTx(tx, {
        caseId: validated.caseId,
        subordinateIds: validated.subordinateIds,
        newManagerId: validated.newManagerId,
        actor: {
          userId: actor.userId,
          userEmail: actor.userEmail,
          userName: actor.userName,
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
      }),
    );

    revalidateOffboardingPaths(validated.caseId);
    revalidatePath("/karyawan/struktur");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/timesheet/persetujuan");
    revalidatePath("/kinerja");
    revalidatePath("/profil");

    const messageParts = [
      `${result.reassignedCount} pegawai berhasil dialihkan dari ${result.oldManagerName} ke ${result.newManagerName}.`,
    ];
    if (result.newManagerNeedsManagerRole) {
      messageParts.push(
        result.itNotifiedForRoleActivation
          ? "Pengingat aktivasi peran Manajer telah dikirim otomatis ke Admin IT."
          : "Pastikan peran Manajer diaktifkan agar atasan baru dapat menyetujui pengajuan tim.",
      );
    }

    return {
      success: true as const,
      message: messageParts.join(" "),
      data: result,
    };
  } catch (err) {
    return {
      success: false as const,
      message: formatErrorMessage(err, "Gagal mengalihkan bawahan ke atasan baru."),
    };
  }
}
