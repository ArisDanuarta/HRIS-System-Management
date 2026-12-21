"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  prisma,
  writeAudit,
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
  type SubmitResignationInput,
  type CreateCaseForEmployeeInput,
  type CancelCaseInput,
  type ManagerDecisionInput,
  type HrApproveInput,
  type ChangeLastDateInput,
  type SubmitApprovalInput,
  type FinalDecisionInput,
  type HistoricalEntryInput,
} from "../schemas/offboarding.schema";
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
import { notifyOffboarding } from "../services/offboarding/notify";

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

      await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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

        await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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

      await tx.offboardingEvent.create({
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
      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: actor.userId,
          action: "REMIND",
          fromStatus: current.status,
          toStatus: current.status,
          note: "HR mengirim pengingat tindak lanjut.",
        },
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
