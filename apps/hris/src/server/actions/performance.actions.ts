"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma, writeAudit } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import {
  createPerformancePeriodSchema,
  updatePerformancePeriodStatusSchema,
  finalizePerformanceReviewSchema,
  submitStaffSelfReviewSchema,
  createGoalSchema,
  deleteGoalSchema,
  updateGoalSchema,
  submitManagerReviewSchema,
  requestReviewRevisionSchema,
  unlockPerformanceReviewSchema,
} from "../schemas/performance.schema";
import {
  createPerformancePeriod,
  updatePerformancePeriodStatus,
  finalizePerformanceReview,
  generatePerformanceExportCsv,
  generatePerformanceExportXlsx,
} from "../services/performance.service";

async function getActorInfo() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  const canManagePerformance = can(authCtx, "hris.performance.manage:all");
  const canReadAllPerformance = can(authCtx, "hris.performance.read:all");

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    authCtx,
    canManagePerformance,
    canReadAllPerformance,
    ip,
    userAgent,
  };
}

/**
 * Server Action: Buat Periode Evaluasi Kinerja Baru
 */
export async function createPerformancePeriodAction(rawData: unknown) {
  try {
    const actor = await getActorInfo();

    if (!actor.canManagePerformance) {
      return {
        success: false,
        error: "Anda tidak memiliki hak akses untuk membuat periode evaluasi kinerja.",
      };
    }

    const validated = createPerformancePeriodSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input tidak valid";
      return { success: false, error: firstError };
    }

    const period = await createPerformancePeriod(validated.data);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "CREATE",
      entityType: "PerformancePeriod",
      entityId: period.id,
      after: {
        id: period.id,
        name: period.name,
        startDate: period.startDate,
        endDate: period.endDate,
        status: period.status,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    // Kirim notifikasi in-app ke seluruh pegawai aktif bahwa siklus evaluasi dibuka
    try {
      const activeUsers = await prisma.employee.findMany({
        where: {
          status: { in: ["ACTIVE", "PROBATION"] },
          deletedAt: null,
          userId: { not: null },
        },
        select: { userId: true },
      });

      const userIds = [...new Set(activeUsers.map((u) => u.userId).filter(Boolean))] as string[];

      if (userIds.length > 0) {
        await prisma.notification.createMany({
          data: userIds.map((userId) => ({
            userId,
            title: "Periode Kinerja Dibuka",
            message: `Siklus evaluasi "${period.name}" telah dibuka. Harap menyusun sasaran riset & OKR Anda.`,
            type: "INFO",
            category: "PERFORMANCE",
            link: "/kinerja",
            isRead: false,
          })),
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi pembukaan periode kinerja:", notifErr);
    }

    revalidatePath("/kinerja");
    return {
      success: true,
      data: {
        id: period.id,
        name: period.name,
        startDate: period.startDate.toISOString().split("T")[0]!,
        endDate: period.endDate.toISOString().split("T")[0]!,
        status: period.status,
      },
    };
  } catch (error) {
    console.error("Gagal membuat periode kinerja:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan sistem saat membuat periode kinerja.",
    };
  }
}

/**
 * Server Action: Ubah Status Periode Kinerja (Buka / Kunci Periode)
 */
export async function updatePerformancePeriodStatusAction(rawData: unknown) {
  try {
    const actor = await getActorInfo();

    if (!actor.canManagePerformance) {
      return {
        success: false,
        error: "Anda tidak memiliki wewenang untuk mengubah status periode kinerja.",
      };
    }

    const validated = updatePerformancePeriodStatusSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input tidak valid";
      return { success: false, error: firstError };
    }

    const existingPeriod = await prisma.performancePeriod.findUnique({
      where: { id: validated.data.id },
    });

    if (!existingPeriod) {
      return { success: false, error: "Periode evaluasi tidak ditemukan." };
    }

    const updated = await updatePerformancePeriodStatus(validated.data.id, validated.data.status);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "UPDATE",
      entityType: "PerformancePeriodStatus",
      entityId: updated.id,
      before: { status: existingPeriod.status },
      after: { status: updated.status },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/kinerja");
    return {
      success: true,
      data: {
        id: updated.id,
        name: updated.name,
        startDate: updated.startDate.toISOString().split("T")[0]!,
        endDate: updated.endDate.toISOString().split("T")[0]!,
        status: updated.status,
      },
    };
  } catch (error) {
    console.error("Gagal mengubah status periode:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Terjadi kesalahan saat mengubah status periode.",
    };
  }
}

/**
 * Server Action: Finalisasi Nilai Kinerja Pegawai (Lock Score)
 */
export async function finalizePerformanceReviewAction(rawData: unknown) {
  try {
    const actor = await getActorInfo();

    if (!actor.canManagePerformance) {
      return {
        success: false,
        error: "Hanya Admin HR dan Pimpinan yang berwenang memfinalisasi nilai kinerja.",
      };
    }

    const validated = finalizePerformanceReviewSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input tidak valid";
      return { success: false, error: firstError };
    }

    const existing = await prisma.performanceReview.findUnique({
      where: { id: validated.data.reviewId },
      include: {
        employee: { select: { fullName: true, employeeNo: true } },
      },
    });

    if (!existing) {
      return { success: false, error: "Data evaluasi kinerja tidak ditemukan." };
    }

    const updated = await finalizePerformanceReview(validated.data);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "FINALIZE",
      entityType: "PerformanceReview",
      entityId: updated.id,
      before: {
        status: existing.status,
        finalScore: existing.finalScore ? Number(existing.finalScore) : null,
      },
      after: {
        status: updated.status,
        finalScore: Number(updated.finalScore),
        employee: existing.employee.fullName,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    // Kirim notifikasi in-app hasil penilaian ke pegawai terkait
    try {
      const emp = await prisma.employee.findUnique({
        where: { id: existing.employeeId },
        select: { userId: true },
      });

      if (emp?.userId) {
        await prisma.notification.create({
          data: {
            userId: emp.userId,
            title: "Evaluasi Kinerja Difinalisasi",
            message: `Penilaian kinerja Anda telah resmi disahkan dengan skor akhir ${updated.finalScore}.`,
            type: "SUCCESS",
            category: "PERFORMANCE",
            link: "/kinerja",
            isRead: false,
          },
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi finalisasi kinerja:", notifErr);
    }

    revalidatePath("/kinerja");
    return {
      success: true,
      data: {
        id: updated.id,
        status: updated.status,
        finalScore: updated.finalScore ? Number(updated.finalScore) : null,
        selfScore: updated.selfScore ? Number(updated.selfScore) : null,
        managerScore: updated.managerScore ? Number(updated.managerScore) : null,
        managerComment: updated.managerComment,
      },
    };
  } catch (error) {
    console.error("Gagal memfinalisasi review:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat memfinalisasi review kinerja.",
    };
  }
}

/**
 * Server Action: Ekspor Rekap Kinerja Pegawai (CSV)
 */
export async function exportPerformanceReportAction(periodId: string) {
  try {
    const actor = await getActorInfo();

    if (!actor.canReadAllPerformance && !actor.canManagePerformance) {
      return {
        success: false,
        error: "Anda tidak memiliki wewenang untuk mengekspor data evaluasi kinerja.",
      };
    }

    const result = await generatePerformanceExportCsv(periodId);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "EXPORT",
      entityType: "PerformanceReport",
      entityId: periodId,
      after: { filename: result.filename, format: "CSV" },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return { success: true, data: result };
  } catch (error) {
    console.error("Gagal mengekspor laporan kinerja:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal mengekspor laporan kinerja.",
    };
  }
}

/**
 * Server Action: Ekspor Rekap Kinerja Pegawai (Excel .xlsx)
 */
export async function exportPerformanceExcelAction(periodId: string) {
  try {
    const actor = await getActorInfo();

    if (!actor.canReadAllPerformance && !actor.canManagePerformance) {
      return {
        success: false,
        error: "Anda tidak memiliki wewenang untuk mengekspor data evaluasi kinerja.",
      };
    }

    const result = await generatePerformanceExportXlsx(periodId);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "EXPORT",
      entityType: "PerformanceReport",
      entityId: periodId,
      after: { filename: result.filename, format: "XLSX" },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return { success: true, data: result };
  } catch (error) {
    console.error("Gagal mengekspor laporan kinerja Excel:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal mengekspor laporan kinerja Excel.",
    };
  }
}

/**
 * Server Action: Submit Evaluasi Mandiri Pegawai (Staff Self-Review)
 */
export async function submitStaffSelfReviewAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    // Ambil data employee yang terhubung dengan akun ini
    const currentEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true, fullName: true, managerId: true },
    });

    if (!currentEmployee) {
      return { success: false, error: "Profil pegawai tidak ditemukan untuk akun ini." };
    }

    const canSelfReview =
      can(authCtx, "hris.performance.review:own", { ownerEmployeeId: currentEmployee.id }) ||
      can(authCtx, "hris.performance.manage:all");
    if (!canSelfReview) {
      return {
        success: false,
        error: "Anda tidak memiliki izin untuk mengisi evaluasi kinerja mandiri.",
      };
    }

    const validated = submitStaffSelfReviewSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input evaluasi mandiri tidak valid";
      return { success: false, error: firstError };
    }

    // Ambil review yang akan disubmit
    const existingReview = await prisma.performanceReview.findUnique({
      where: { id: validated.data.reviewId },
      include: {
        period: true,
        reviewer: {
          select: { id: true, userId: true, fullName: true },
        },
      },
    });

    if (!existingReview) {
      return { success: false, error: "Data evaluasi kinerja tidak ditemukan." };
    }

    // OWNERSHIP CHECK: Pastikan review ini memang milik employee yang sedang login
    if (existingReview.employeeId !== currentEmployee.id) {
      return {
        success: false,
        error: "Anda hanya berwenang mengisi evaluasi mandiri untuk diri Anda sendiri.",
      };
    }

    // Validasi status review (hanya boleh jika DRAFT)
    if (existingReview.status !== "DRAFT") {
      return {
        success: false,
        error: `Evaluasi tidak dapat diubah karena saat ini berstatus ${existingReview.status}.`,
      };
    }

    // Validasi status periode (harus OPEN)
    if (existingReview.period.status !== "OPEN") {
      return { success: false, error: "Periode evaluasi kinerja ini telah ditutup." };
    }

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    // Update dalam transaksi database
    const updatedReview = await prisma.$transaction(async (tx) => {
      // 1. Update capaian aktual pada target sasaran riset jika ada
      if (validated.data.goalActuals && validated.data.goalActuals.length > 0) {
        for (const item of validated.data.goalActuals) {
          await tx.performanceGoal.updateMany({
            where: {
              id: item.goalId,
              employeeId: currentEmployee.id,
              periodId: existingReview.periodId,
            },
            data: {
              actual: item.actual || null,
            },
          });
        }
      }

      // 2. Update PerformanceReview
      return await tx.performanceReview.update({
        where: { id: validated.data.reviewId },
        data: {
          selfScore: validated.data.selfScore,
          selfComment: validated.data.selfComment,
          status: "SELF_REVIEW",
        },
      });
    });

    // 3. Catat Audit Log
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "SUBMIT_SELF_REVIEW",
      entityType: "PerformanceReview",
      entityId: updatedReview.id,
      before: {
        status: existingReview.status,
        selfScore: existingReview.selfScore ? Number(existingReview.selfScore) : null,
      },
      after: {
        status: updatedReview.status,
        selfScore: Number(updatedReview.selfScore),
        employee: currentEmployee.fullName,
      },
      ip,
      userAgent,
    });

    // 4. Kirim notifikasi in-app ke Atasan Penilai
    try {
      if (existingReview.reviewer?.userId) {
        await prisma.notification.create({
          data: {
            userId: existingReview.reviewer.userId,
            title: "Evaluasi Mandiri Tim Selesai",
            message: `${currentEmployee.fullName} telah mengirimkan evaluasi mandiri kinerja untuk periode "${existingReview.period.name}". Silakan lakukan peninjauan dan penilaian.`,
            type: "INFO",
            category: "PERFORMANCE",
            link: "/kinerja",
            isRead: false,
          },
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi self-review ke atasan:", notifErr);
    }

    revalidatePath("/kinerja");
    return {
      success: true,
      data: {
        id: updatedReview.id,
        status: updatedReview.status,
        selfScore: updatedReview.selfScore ? Number(updatedReview.selfScore) : null,
        managerScore: updatedReview.managerScore ? Number(updatedReview.managerScore) : null,
        finalScore: updatedReview.finalScore ? Number(updatedReview.finalScore) : null,
      },
    };
  } catch (error) {
    console.error("Gagal submit evaluasi mandiri:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan sistem saat mengirim evaluasi mandiri.",
    };
  }
}

/**
 * Server Action: Tambah Target Sasaran Kinerja / Riset (PerformanceGoal)
 */
export async function createGoalAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const validated = createGoalSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input sasaran tidak valid";
      return { success: false, error: firstError };
    }

    const currentEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true, fullName: true },
    });

    const canManagePerf = can(authCtx, "hris.performance.manage:all");
    const isOwner = currentEmployee?.id === validated.data.employeeId;
    const canActAsOwner =
      isOwner &&
      (can(authCtx, "hris.performance.read:own", { ownerEmployeeId: currentEmployee?.id }) ||
        canManagePerf);

    // Cek apakah user adalah atasan penilai yang sah untuk employeeId ini
    let canActAsManager = false;
    if (!canManagePerf && !canActAsOwner && currentEmployee) {
      const targetEmp = await prisma.employee.findUnique({
        where: { id: validated.data.employeeId },
        select: { managerId: true },
      });
      canActAsManager =
        targetEmp?.managerId === currentEmployee.id &&
        can(authCtx, "hris.performance.review:team", { managerEmployeeId: currentEmployee.id });
    }

    if (!canActAsOwner && !canActAsManager && !canManagePerf) {
      return {
        success: false,
        error: "Anda tidak memiliki wewenang untuk menambahkan sasaran pada pegawai ini.",
      };
    }

    // Pastikan periode masih OPEN
    const period = await prisma.performancePeriod.findUnique({
      where: { id: validated.data.periodId },
    });
    if (!period || period.status !== "OPEN") {
      return { success: false, error: "Periode evaluasi kinerja telah ditutup." };
    }

    // Pastikan review belum difinalisasi
    const review = await prisma.performanceReview.findUnique({
      where: {
        employeeId_periodId: {
          employeeId: validated.data.employeeId,
          periodId: validated.data.periodId,
        },
      },
    });

    if (review && review.status === "FINALIZED") {
      return {
        success: false,
        error: "Sasaran tidak dapat diubah karena penilaian kinerja telah disahkan resmi.",
      };
    }

    // Hitung total bobot saat ini
    const existingGoals = await prisma.performanceGoal.findMany({
      where: {
        employeeId: validated.data.employeeId,
        periodId: validated.data.periodId,
      },
      select: { weight: true },
    });

    const currentTotalWeight = existingGoals.reduce((sum, g) => sum + Number(g.weight), 0);
    const newTotal = currentTotalWeight + validated.data.weight;

    if (newTotal > 100) {
      return {
        success: false,
        error: `Total bobot melebihi 100%. Total saat ini sudah ${currentTotalWeight}%, penambahan ${validated.data.weight}% akan menjadi ${newTotal}%.`,
      };
    }

    const newGoal = await prisma.performanceGoal.create({
      data: {
        employeeId: validated.data.employeeId,
        periodId: validated.data.periodId,
        title: validated.data.title,
        description: validated.data.description || null,
        weight: validated.data.weight,
        target: validated.data.target || null,
        unit: validated.data.unit || null,
      },
    });

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "CREATE",
      entityType: "PerformanceGoal",
      entityId: newGoal.id,
      after: {
        title: newGoal.title,
        weight: Number(newGoal.weight),
        employeeId: newGoal.employeeId,
        periodId: newGoal.periodId,
      },
      ip,
      userAgent,
    });

    revalidatePath("/kinerja");
    return {
      success: true,
      data: {
        id: newGoal.id,
        employeeId: newGoal.employeeId,
        periodId: newGoal.periodId,
        title: newGoal.title,
        description: newGoal.description,
        weight: Number(newGoal.weight),
        target: newGoal.target,
        unit: newGoal.unit,
        actual: newGoal.actual,
        createdAt: newGoal.createdAt.toISOString(),
        updatedAt: newGoal.updatedAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Gagal menambahkan sasaran riset:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menambahkan sasaran riset.",
    };
  }
}

/**
 * Server Action: Hapus Target Sasaran Kinerja / Riset
 */
export async function deleteGoalAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const validated = deleteGoalSchema.safeParse(rawData);
    if (!validated.success) {
      return { success: false, error: "ID sasaran tidak valid." };
    }

    const goal = await prisma.performanceGoal.findUnique({
      where: { id: validated.data.goalId },
      include: {
        period: true,
      },
    });

    if (!goal) {
      return { success: false, error: "Data sasaran tidak ditemukan." };
    }

    if (goal.period.status !== "OPEN") {
      return {
        success: false,
        error: "Sasaran tidak dapat dihapus karena periode evaluasi telah ditutup.",
      };
    }

    const currentEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });

    const canManagePerf = can(authCtx, "hris.performance.manage:all");
    const isOwner = currentEmployee?.id === goal.employeeId;
    const canActAsOwner =
      isOwner &&
      (can(authCtx, "hris.performance.read:own", { ownerEmployeeId: currentEmployee?.id }) ||
        canManagePerf);

    if (!canActAsOwner && !canManagePerf) {
      return { success: false, error: "Anda tidak memiliki wewenang untuk menghapus sasaran ini." };
    }

    // Pastikan review belum final
    const review = await prisma.performanceReview.findUnique({
      where: {
        employeeId_periodId: {
          employeeId: goal.employeeId,
          periodId: goal.periodId,
        },
      },
    });

    if (review && review.status === "FINALIZED") {
      return {
        success: false,
        error: "Sasaran tidak dapat dihapus karena evaluasi kinerja telah disahkan resmi.",
      };
    }

    await prisma.performanceGoal.delete({
      where: { id: validated.data.goalId },
    });

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "DELETE",
      entityType: "PerformanceGoal",
      entityId: goal.id,
      before: {
        title: goal.title,
        weight: Number(goal.weight),
        employeeId: goal.employeeId,
      },
      ip,
      userAgent,
    });

    revalidatePath("/kinerja");
    return { success: true };
  } catch (error) {
    console.error("Gagal menghapus sasaran riset:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Terjadi kesalahan saat menghapus sasaran riset.",
    };
  }
}

/**
 * Server Action: Perbarui butir Sasaran Riset / OKR yang sudah ada
 * (diizinkan oleh pemilik staf, atasan langsung, dan admin_hr selama periode OPEN dan belum FINALIZED)
 */
export async function updateGoalAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const validated = updateGoalSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input sasaran tidak valid";
      return { success: false, error: firstError };
    }

    const goal = await prisma.performanceGoal.findUnique({
      where: { id: validated.data.goalId },
      include: { period: true },
    });

    if (!goal) {
      return { success: false, error: "Data sasaran tidak ditemukan." };
    }

    if (goal.period.status !== "OPEN") {
      return {
        success: false,
        error: "Sasaran tidak dapat diubah karena periode evaluasi telah ditutup.",
      };
    }

    const review = await prisma.performanceReview.findUnique({
      where: {
        employeeId_periodId: {
          employeeId: goal.employeeId,
          periodId: goal.periodId,
        },
      },
    });

    if (review?.status === "FINALIZED") {
      return {
        success: false,
        error: "Sasaran tidak dapat diubah karena evaluasi kinerja telah disahkan resmi.",
      };
    }

    const currentEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });

    const canManagePerf = can(authCtx, "hris.performance.manage:all");
    const isOwner = currentEmployee?.id === goal.employeeId;
    const canActAsOwner =
      isOwner &&
      (can(authCtx, "hris.performance.read:own", { ownerEmployeeId: currentEmployee?.id }) ||
        canManagePerf);

    let canActAsManager = false;
    if (!canManagePerf && !canActAsOwner && currentEmployee) {
      const targetEmp = await prisma.employee.findUnique({
        where: { id: goal.employeeId },
        select: { managerId: true },
      });
      canActAsManager =
        targetEmp?.managerId === currentEmployee.id &&
        can(authCtx, "hris.performance.review:team", { managerEmployeeId: currentEmployee.id });
    }

    if (!canActAsOwner && !canActAsManager && !canManagePerf) {
      return {
        success: false,
        error: "Anda tidak memiliki wewenang untuk mengubah sasaran pada pegawai ini.",
      };
    }

    // Cek total bobot baru tidak melebihi 100%
    const otherGoals = await prisma.performanceGoal.findMany({
      where: {
        employeeId: goal.employeeId,
        periodId: goal.periodId,
        NOT: { id: goal.id },
      },
      select: { weight: true },
    });

    const otherTotal = otherGoals.reduce((sum, g) => sum + Number(g.weight), 0);
    const newTotal = otherTotal + validated.data.weight;

    if (newTotal > 100) {
      return {
        success: false,
        error: `Total bobot melebihi 100%. Bobot sasaran lain sudah ${otherTotal}%, bobot ini maksimal ${Math.max(0, 100 - otherTotal)}%.`,
      };
    }

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    const updated = await prisma.performanceGoal.update({
      where: { id: validated.data.goalId },
      data: {
        title: validated.data.title,
        description: validated.data.description || null,
        weight: validated.data.weight,
        target: validated.data.target || null,
        unit: validated.data.unit || null,
      },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "PerformanceGoal",
      entityId: updated.id,
      before: { title: goal.title, weight: Number(goal.weight), target: goal.target },
      after: { title: updated.title, weight: Number(updated.weight), target: updated.target },
      ip,
      userAgent,
    });

    revalidatePath("/kinerja");
    return { success: true };
  } catch (error) {
    console.error("Gagal memperbarui sasaran riset:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Terjadi kesalahan saat memperbarui sasaran.",
    };
  }
}

/**
 * Server Action: Submit Penilaian Atasan Langsung (Manager Review)
 * Transisi status dari SELF_REVIEW → MANAGER_REVIEW
 */
export async function submitManagerReviewAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const validated = submitManagerReviewSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input penilaian atasan tidak valid";
      return { success: false, error: firstError };
    }

    const review = await prisma.performanceReview.findUnique({
      where: { id: validated.data.reviewId },
      include: { period: true, reviewer: { select: { id: true, userId: true, fullName: true } } },
    });

    if (!review) {
      return { success: false, error: "Data evaluasi kinerja tidak ditemukan." };
    }

    const canManagePerf = can(authCtx, "hris.performance.manage:all");

    // Pastikan yang submit adalah atasan penilai yang berizin atau pengelola kinerja HR
    const actorEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });

    const isReviewer =
      Boolean(actorEmployee?.id) &&
      actorEmployee?.id === review.reviewerId &&
      can(authCtx, "hris.performance.review:team", { managerEmployeeId: actorEmployee?.id });

    if (!isReviewer && !canManagePerf) {
      return {
        success: false,
        error:
          "Hanya atasan langsung, Admin HR, atau Super Admin yang dapat mengisi penilaian atasan.",
      };
    }

    // Validasi status: harus SELF_REVIEW (staf sudah mengisi evaluasi mandiri)
    if (review.status !== "SELF_REVIEW") {
      return {
        success: false,
        error: `Penilaian atasan belum dapat diisi. Status evaluasi saat ini: ${review.status}. Staf harus menyelesaikan evaluasi mandiri terlebih dahulu.`,
      };
    }

    if (review.period.status !== "OPEN") {
      return { success: false, error: "Periode evaluasi kinerja ini telah ditutup." };
    }

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    const updated = await prisma.performanceReview.update({
      where: { id: validated.data.reviewId },
      data: {
        managerScore: validated.data.managerScore,
        managerComment: validated.data.managerComment,
        status: "MANAGER_REVIEW",
      },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "SUBMIT_MANAGER_REVIEW",
      entityType: "PerformanceReview",
      entityId: updated.id,
      before: { status: review.status, managerScore: null },
      after: {
        status: updated.status,
        managerScore: validated.data.managerScore,
        managerComment: validated.data.managerComment,
      },
      ip,
      userAgent,
    });

    revalidatePath("/kinerja");
    return { success: true };
  } catch (error) {
    console.error("Gagal submit penilaian atasan:", error);
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan penilaian atasan.",
    };
  }
}

/**
 * Server Action: Minta Revisi Evaluasi (Kembalikan ke DRAFT)
 * Dapat dilakukan oleh: atasan langsung (reviewerId), admin_hr, atau super_admin
 * Hanya boleh jika status SELF_REVIEW atau MANAGER_REVIEW
 */
export async function requestReviewRevisionAction(rawData: unknown) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return { success: false, error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false, error: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const validated = requestReviewRevisionSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError =
        validated.error.issues[0]?.message || "Input permintaan revisi tidak valid";
      return { success: false, error: firstError };
    }

    const review = await prisma.performanceReview.findUnique({
      where: { id: validated.data.reviewId },
      include: { period: true },
    });

    if (!review) {
      return { success: false, error: "Data evaluasi kinerja tidak ditemukan." };
    }

    if (review.status === "DRAFT") {
      return { success: false, error: "Evaluasi sudah berstatus DRAFT, tidak perlu dikembalikan." };
    }

    if (review.status === "FINALIZED") {
      return {
        success: false,
        error:
          "Evaluasi yang sudah disahkan resmi tidak dapat dikembalikan ke DRAFT. Gunakan fitur Buka Kunci (unlock) terlebih dahulu.",
      };
    }

    if (review.period.status !== "OPEN") {
      return { success: false, error: "Periode evaluasi kinerja ini telah ditutup." };
    }

    const canManagePerf = can(authCtx, "hris.performance.manage:all");

    const actorEmployee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });

    const isReviewer =
      Boolean(actorEmployee?.id) &&
      actorEmployee?.id === review.reviewerId &&
      can(authCtx, "hris.performance.review:team", { managerEmployeeId: actorEmployee?.id });

    if (!isReviewer && !canManagePerf) {
      return {
        success: false,
        error:
          "Hanya atasan langsung, Admin HR, atau Super Admin yang dapat meminta revisi evaluasi.",
      };
    }

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    const updated = await prisma.performanceReview.update({
      where: { id: validated.data.reviewId },
      data: {
        status: "DRAFT",
        selfScore: null,
        selfComment: null,
        managerScore: null,
        managerComment: null,
      },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "REQUEST_REVISION",
      entityType: "PerformanceReview",
      entityId: updated.id,
      before: { status: review.status },
      after: { status: "DRAFT", reason: validated.data.reason },
      ip,
      userAgent,
    });

    revalidatePath("/kinerja");
    return { success: true };
  } catch (error) {
    console.error("Gagal meminta revisi evaluasi:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Terjadi kesalahan saat meminta revisi evaluasi.",
    };
  }
}

/**
 * Server Action: Buka Kunci Evaluasi yang sudah FINALIZED (hanya Super Admin / Admin HR)
 * Transisi status dari FINALIZED → MANAGER_REVIEW
 */
export async function unlockPerformanceReviewAction(rawData: unknown) {
  try {
    const actor = await getActorInfo();

    if (!actor.canManagePerformance) {
      return {
        success: false,
        error:
          "Hanya Super Admin atau Admin HR yang dapat membuka kunci evaluasi yang sudah disahkan.",
      };
    }

    const validated = unlockPerformanceReviewSchema.safeParse(rawData);
    if (!validated.success) {
      const firstError = validated.error.issues[0]?.message || "Input tidak valid";
      return { success: false, error: firstError };
    }

    const review = await prisma.performanceReview.findUnique({
      where: { id: validated.data.reviewId },
    });

    if (!review) {
      return { success: false, error: "Data evaluasi kinerja tidak ditemukan." };
    }

    if (review.status !== "FINALIZED") {
      return {
        success: false,
        error: `Evaluasi ini berstatus ${review.status}, bukan FINALIZED. Tidak perlu dibuka kunci.`,
      };
    }

    const updated = await prisma.performanceReview.update({
      where: { id: validated.data.reviewId },
      data: {
        status: "MANAGER_REVIEW",
        finalScore: null,
      },
    });

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "UNLOCK",
      entityType: "PerformanceReview",
      entityId: updated.id,
      before: { status: "FINALIZED", finalScore: review.finalScore },
      after: { status: "MANAGER_REVIEW", reason: validated.data.reason },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/kinerja");
    return { success: true };
  } catch (error) {
    console.error("Gagal membuka kunci evaluasi kinerja:", error);
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Terjadi kesalahan saat membuka kunci evaluasi.",
    };
  }
}
