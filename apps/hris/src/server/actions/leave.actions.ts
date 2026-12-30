"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, can, AuthContext } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { calculateAdjustedLeaveQuota } from "@pspk/shared";
import {
  createLeaveRequestSchema,
  approveLeaveRequestSchema,
  rejectLeaveRequestSchema,
  cancelLeaveRequestSchema,
  createHolidaySchema,
  createLeaveTypeSchema,
  updateLeaveTypeSchema,
  deleteLeaveTypeSchema,
  overrideLeaveDecisionSchema,
  CreateLeaveRequestInput,
  ApproveLeaveRequestInput,
  RejectLeaveRequestInput,
  CancelLeaveRequestInput,
  CreateHolidayInput,
  CreateLeaveTypeInput,
  UpdateLeaveTypeInput,
  DeleteLeaveTypeInput,
  OverrideLeaveDecisionInput,
} from "../schemas/leave.schema";
import {
  submitLeaveRequest,
  approveLeaveRequest,
  rejectLeaveRequest,
  cancelLeaveRequest,
  overrideLeaveDecision,
} from "../services/leave.service";
import {
  createNotification,
  createNotificationForRole,
  createNotificationForEmployeeManager,
} from "../services/notification.service";

function formatErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input formulir tidak valid.";
  }
  return err instanceof Error ? err.message : fallback;
}

async function getAuthenticatedUser(): Promise<{
  userId: string;
  userEmail: string;
  employeeId: string;
  authCtx: AuthContext;
}> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  // Find linked employee
  let employeeId = authCtx.employeeId;
  if (!employeeId) {
    const employee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });
    employeeId = employee?.id ?? null;
  }

  if (!employeeId && session.user.email) {
    const empByEmail = await prisma.employee.findFirst({
      where: {
        OR: [
          { workEmail: session.user.email },
          { personalEmail: session.user.email },
        ],
      },
      select: { id: true, userId: true },
    });
    if (empByEmail) {
      if (!empByEmail.userId) {
        await prisma.employee.update({
          where: { id: empByEmail.id },
          data: { userId: session.user.id },
        });
      }
      employeeId = empByEmail.id;
    }
  }

  if (!employeeId) {
    throw new Error("Akun Anda belum terhubung dengan data profil pegawai. Hubungi HR untuk menautkan akun.");
  }

  return {
    userId: session.user.id,
    userEmail: session.user.email || "system@pspk.id",
    employeeId,
    authCtx,
  };
}

/**
 * Server Action: Submit Leave Request
 */
export async function submitLeaveRequestAction(input: CreateLeaveRequestInput) {
  try {
    const { userId, employeeId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.create:own");

    const validated = createLeaveRequestSchema.parse(input);
    const request = await submitLeaveRequest(employeeId, validated, userId);

    // Kirim notifikasi in-app ke atasan langsung dan tim Admin HR
    try {
      const emp = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { fullName: true },
      });
      const empName = emp?.fullName || "Pegawai";

      await Promise.all([
        createNotificationForEmployeeManager(employeeId, {
          title: "Pengajuan Cuti Baru",
          message: `${empName} mengajukan permohonan cuti baru. Silakan tinjau di portal persetujuan.`,
          type: "ACTION_REQUIRED",
          category: "LEAVE",
          link: "/cuti/persetujuan",
        }),
        createNotificationForRole("admin_hr", {
          title: "Permohonan Cuti Masuk",
          message: `${empName} mengajukan permohonan cuti baru.`,
          type: "INFO",
          category: "LEAVE",
          link: "/cuti/persetujuan",
        }),
      ]);
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi cuti:", notifErr);
    }

    revalidatePath("/cuti");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/kalender");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Permohonan cuti berhasil diajukan dan sedang menunggu persetujuan!",
      data: {
        id: request.id,
        days: Number(request.days),
        status: request.status,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal mengajukan permohonan cuti."),
    };
  }
}

/**
 * Server Action: Approve Leave Request
 */
export async function approveLeaveRequestAction(input: ApproveLeaveRequestInput) {
  try {
    const { userId, employeeId, authCtx } = await getAuthenticatedUser();

    // Must have either all-approval (HR) or team-approval (Manager)
    const canApproveAll = can(authCtx, "hris.leave.approve:all");
    const canApproveTeam = can(authCtx, "hris.leave.approve:team");

    if (!canApproveAll && !canApproveTeam) {
      throw new Error("Anda tidak memiliki izin otorisasi untuk menyetujui cuti.");
    }

    const validated = approveLeaveRequestSchema.parse(input);
    const approved = await approveLeaveRequest(
      validated.leaveRequestId,
      userId,
      employeeId,
      validated.decisionNote,
      { canApproveAll },
    );

    // Kirim notifikasi ke pegawai pemohon
    try {
      const leaveReq = await prisma.leaveRequest.findUnique({
        where: { id: validated.leaveRequestId },
        include: {
          employee: { select: { userId: true } },
          leaveType: { select: { name: true } },
        },
      });

      if (leaveReq?.employee?.userId) {
        await createNotification({
          userId: leaveReq.employee.userId,
          title: "Pengajuan Cuti Disetujui",
          message: `Permohonan cuti (${leaveReq.leaveType.name}) Anda telah disetujui.`,
          type: "SUCCESS",
          category: "LEAVE",
          link: "/cuti",
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi persetujuan cuti:", notifErr);
    }

    revalidatePath("/cuti");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/kalender");
    revalidatePath("/absensi");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Permohonan cuti telah disetujui, saldo dipotong, dan presensi dicatat.",
      data: {
        id: approved.id,
        days: Number(approved.days),
        status: approved.status,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menyetujui permohonan cuti."),
    };
  }
}

/**
 * Server Action: Reject Leave Request
 */
export async function rejectLeaveRequestAction(input: RejectLeaveRequestInput) {
  try {
    const { userId, employeeId, authCtx } = await getAuthenticatedUser();

    const canApproveAll = can(authCtx, "hris.leave.approve:all");
    const canApproveTeam = can(authCtx, "hris.leave.approve:team");

    if (!canApproveAll && !canApproveTeam) {
      throw new Error("Anda tidak memiliki izin otorisasi untuk memproses penolakan cuti.");
    }

    const validated = rejectLeaveRequestSchema.parse(input);
    const rejected = await rejectLeaveRequest(
      validated.leaveRequestId,
      userId,
      employeeId,
      validated.decisionNote,
      { canApproveAll },
    );

    // Kirim notifikasi ke pegawai pemohon
    try {
      const leaveReq = await prisma.leaveRequest.findUnique({
        where: { id: validated.leaveRequestId },
        include: {
          employee: { select: { userId: true } },
          leaveType: { select: { name: true } },
        },
      });

      if (leaveReq?.employee?.userId) {
        await createNotification({
          userId: leaveReq.employee.userId,
          title: "Pengajuan Cuti Ditolak",
          message: `Permohonan cuti (${leaveReq.leaveType.name}) Anda ditolak. Catatan: ${validated.decisionNote || "-"}`,
          type: "WARNING",
          category: "LEAVE",
          link: "/cuti",
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi penolakan cuti:", notifErr);
    }

    revalidatePath("/cuti");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Permohonan cuti telah ditolak.",
      data: {
        id: rejected.id,
        days: Number(rejected.days),
        status: rejected.status,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menolak permohonan cuti."),
    };
  }
}

/**
 * Server Action: Cancel Leave Request
 */
export async function cancelLeaveRequestAction(input: CancelLeaveRequestInput) {
  try {
    const { userId, authCtx } = await getAuthenticatedUser();

    // Check permission
    assertCan(authCtx, "hris.leave.cancel:own");

    const validated = cancelLeaveRequestSchema.parse(input);
    const canCancelAny = can(authCtx, "hris.leave.approve:all");

    const beforeCancel = await prisma.leaveRequest.findUnique({
      where: { id: validated.leaveRequestId },
      select: {
        status: true,
        employeeId: true,
        employee: { select: { fullName: true, managerId: true } },
        leaveType: { select: { name: true } },
      },
    });

    const cancelled = await cancelLeaveRequest(
      validated.leaveRequestId,
      userId,
      validated.cancellationReason,
      {
        actorEmployeeId: authCtx.employeeId,
        allowAnyOwner: canCancelAny,
      },
    );

    // Sinkronkan notifikasi portal bila cuti yang sudah disetujui dibatalkan
    if (beforeCancel?.status === "APPROVED") {
      try {
        const empName = beforeCancel.employee?.fullName || "Pegawai";
        const leaveTypeName = beforeCancel.leaveType?.name || "Cuti";
        const managerNotif = await createNotificationForEmployeeManager(
          beforeCancel.employeeId,
          {
            title: "Cuti Disetujui Dibatalkan",
            message: `${empName} membatalkan pengajuan ${leaveTypeName} yang sebelumnya telah disetujui.`,
            type: "WARNING",
            category: "LEAVE",
            link: "/cuti/persetujuan",
          },
        );
        if (!managerNotif) {
          await createNotificationForRole("admin_hr", {
            title: "Cuti Disetujui Dibatalkan",
            message: `${empName} membatalkan pengajuan ${leaveTypeName} yang sebelumnya telah disetujui.`,
            type: "WARNING",
            category: "LEAVE",
            link: "/cuti/persetujuan",
          });
        }
      } catch (notifErr) {
        console.error("Gagal mengirim notifikasi pembatalan cuti:", notifErr);
      }
    }

    revalidatePath("/cuti");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/kalender");
    revalidatePath("/absensi");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Permohonan cuti berhasil dibatalkan.",
      data: {
        id: cancelled.id,
        days: Number(cancelled.days),
        status: cancelled.status,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal membatalkan permohonan cuti."),
    };
  }
}

/**
 * Server Action: Add Holiday (HR Setting)
 */
export async function createHolidayAction(input: CreateHolidayInput) {
  try {
    const { authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    const validated = createHolidaySchema.parse(input);
    const holidayDate = new Date(validated.date);

    const holiday = await prisma.holiday.upsert({
      where: { date: holidayDate },
      update: {
        name: validated.name,
        isCollectiveLeave: validated.isCollectiveLeave,
      },
      create: {
        date: holidayDate,
        name: validated.name,
        isCollectiveLeave: validated.isCollectiveLeave,
      },
    });

    revalidatePath("/cuti/pengaturan");
    revalidatePath("/kalender");
    revalidatePath("/cuti/ajukan");

    return {
      success: true,
      message: "Hari libur berhasil ditambahkan ke kalender!",
      data: {
        id: holiday.id,
        date: holiday.date.toISOString().split("T")[0]!,
        name: holiday.name,
      },
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menambahkan hari libur."),
    };
  }
}

/**
 * Server Action: Create New Leave Type (HR Setting)
 */
export async function createLeaveTypeAction(input: CreateLeaveTypeInput) {
  try {
    const { authCtx, userId, userEmail } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    const validated = createLeaveTypeSchema.parse(input);

    const created = await prisma.leaveType.create({
      data: {
        name: validated.name.trim(),
        defaultQuotaDays: validated.defaultQuotaDays,
        isPaid: validated.isPaid,
        requiresAttachment: validated.requiresAttachment,
        applicableGender: validated.applicableGender || null,
        isActive: validated.isActive,
      },
    });

    await writeAudit({
      actorUserId: userId,
      actorEmail: userEmail,
      app: "hris",
      action: "CREATE",
      entityType: "LeaveType",
      entityId: created.id,
      after: {
        name: created.name,
        defaultQuotaDays: created.defaultQuotaDays,
        isPaid: created.isPaid,
        requiresAttachment: created.requiresAttachment,
        applicableGender: created.applicableGender,
        isActive: created.isActive,
      },
    });

    revalidatePath("/cuti/pengaturan");
    revalidatePath("/cuti");
    revalidatePath("/cuti/ajukan");

    return {
      success: true,
      message: `Jenis cuti '${created.name}' berhasil ditambahkan!`,
      data: created,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menambahkan jenis cuti baru."),
    };
  }
}

/**
 * Server Action: Update Leave Type (HR Setting)
 */
export async function updateLeaveTypeAction(input: UpdateLeaveTypeInput) {
  try {
    const { authCtx, userId, userEmail } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    const validated = updateLeaveTypeSchema.parse(input);
    const currentYear = new Date().getFullYear();

    // Dapatkan data jenis cuti lama sebelum diperbarui
    const existingType = await prisma.leaveType.findUnique({
      where: { id: validated.id },
      select: { defaultQuotaDays: true, applicableGender: true },
    });

    const updated = await prisma.leaveType.update({
      where: { id: validated.id },
      data: {
        name: validated.name.trim(),
        defaultQuotaDays: validated.defaultQuotaDays,
        isPaid: validated.isPaid,
        requiresAttachment: validated.requiresAttachment,
        applicableGender: validated.applicableGender || null,
        isActive: validated.isActive,
      },
    });

    // 1. Sinkronisasi otomatis kuota tahun berjalan bagi pegawai yang belum pernah memakai cuti ini
    if (existingType && existingType.defaultQuotaDays !== validated.defaultQuotaDays) {
      await prisma.leaveBalance.updateMany({
        where: {
          leaveTypeId: validated.id,
          year: currentYear,
          usedDays: 0,
        },
        data: {
          quotaDays: validated.defaultQuotaDays,
        },
      });
    }

    // 2. Jika kriteria gender diperketat (misal khusus perempuan atau khusus laki-laki),
    // bersihkan saldo berjalan pegawai yang tidak sesuai kriteria jika belum pernah digunakan
    if (validated.applicableGender) {
      const oppositeGender = validated.applicableGender === "FEMALE" ? "MALE" : "FEMALE";
      const mismatchedEmployees = await prisma.employee.findMany({
        where: { gender: oppositeGender },
        select: { id: true },
      });
      const mismatchedIds = mismatchedEmployees.map((e) => e.id);
      if (mismatchedIds.length > 0) {
        await prisma.leaveBalance.deleteMany({
          where: {
            leaveTypeId: validated.id,
            year: currentYear,
            employeeId: { in: mismatchedIds },
            usedDays: 0,
          },
        });
      }
    }

    await writeAudit({
      actorUserId: userId,
      actorEmail: userEmail,
      app: "hris",
      action: "UPDATE",
      entityType: "LeaveType",
      entityId: updated.id,
      after: {
        name: updated.name,
        defaultQuotaDays: updated.defaultQuotaDays,
        isPaid: updated.isPaid,
        requiresAttachment: updated.requiresAttachment,
        applicableGender: updated.applicableGender,
        isActive: updated.isActive,
      },
    });

    revalidatePath("/cuti/pengaturan");
    revalidatePath("/cuti");
    revalidatePath("/cuti/ajukan");

    return {
      success: true,
      message: `Konfigurasi cuti '${updated.name}' berhasil diperbarui!`,
      data: updated,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal memperbarui konfigurasi cuti."),
    };
  }
}

/**
 * Server Action: Delete Leave Type (HR Setting with Historical Data Safety Check)
 */
export async function deleteLeaveTypeAction(input: DeleteLeaveTypeInput) {
  try {
    const { authCtx, userId, userEmail } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    const validated = deleteLeaveTypeSchema.parse(input);

    const leaveType = await prisma.leaveType.findUnique({
      where: { id: validated.id },
    });

    if (!leaveType) {
      return { success: false, message: "Jenis cuti tidak ditemukan." };
    }

    // Periksa apakah jenis cuti sudah pernah digunakan dalam permohonan cuti
    const [requestCount, balanceWithUsageCount] = await Promise.all([
      prisma.leaveRequest.count({ where: { leaveTypeId: validated.id } }),
      prisma.leaveBalance.count({ where: { leaveTypeId: validated.id, usedDays: { gt: 0 } } }),
    ]);

    if (requestCount > 0 || balanceWithUsageCount > 0) {
      return {
        success: false,
        message: `Jenis cuti '${leaveType.name}' tidak dapat dihapus permanen karena telah memiliki ${requestCount} riwayat permohonan cuti pegawai. Silakan nonaktifkan jenis cuti ini melalui tombol edit agar data historis tetap aman.`,
      };
    }

    // Jika belum pernah digunakan, aman untuk dihapus
    await prisma.$transaction([
      prisma.leaveBalance.deleteMany({ where: { leaveTypeId: validated.id } }),
      prisma.leaveType.delete({ where: { id: validated.id } }),
    ]);

    await writeAudit({
      actorUserId: userId,
      actorEmail: userEmail,
      app: "hris",
      action: "DELETE",
      entityType: "LeaveType",
      entityId: validated.id,
      before: { name: leaveType.name },
    });

    revalidatePath("/cuti/pengaturan");
    revalidatePath("/cuti");
    revalidatePath("/cuti/ajukan");

    return {
      success: true,
      message: `Jenis cuti '${leaveType.name}' berhasil dihapus permanen.`,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menghapus jenis cuti."),
    };
  }
}

/**
 * Server Action: Upload Leave Attachment File (Surat Keterangan Dokter / Dokumen Pendukung)
 */
export async function uploadLeaveAttachmentAction(formData: FormData) {
  try {
    const { employeeId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.create:own", { ownerEmployeeId: employeeId });
    const file = formData.get("file") as File | null;

    if (!file || file.size === 0) {
      return { success: false, message: "Berkas tidak ditemukan atau kosong." };
    }

    // Allowed mime types & extensions: PDF, JPG, PNG, WEBP
    const allowedTypes = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp"];
    const isAllowedExt = /\.(pdf|jpg|jpeg|png|webp)$/i.test(file.name);
    if (!allowedTypes.includes(file.type) && !isAllowedExt) {
      return {
        success: false,
        message: "Format berkas tidak didukung. Harap unggah berkas bertipe PDF, JPG, atau PNG.",
      };
    }

    // 10 MB limit
    const maxSizeBytes = 10 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      return {
        success: false,
        message: "Ukuran berkas melebihi batas maksimal 10 MB.",
      };
    }

    const safeFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
    const storageKey = `cuti/lampiran/${employeeId}_${Date.now()}_${safeFileName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const storage = getStorageProvider();
    const contentType =
      file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    await storage.put(storageKey, buffer, { contentType });

    return {
      success: true,
      message: "Berkas lampiran berhasil diunggah.",
      key: storageKey,
      fileName: file.name,
      fileSize: file.size,
    };
  } catch (err) {
    console.error("uploadLeaveAttachmentAction error:", err);
    return {
      success: false,
      message: err instanceof Error ? err.message : "Gagal mengunggah berkas lampiran.",
    };
  }
}

/**
 * Server Action: Adjust Employee Leave Balance (Admin HR / Super Admin)
 */
export async function adjustEmployeeLeaveBalanceAction(input: {
  employeeId: string;
  leaveTypeId: string;
  year: number;
  mode: "ADD" | "DEDUCT" | "SET";
  amount: number;
  reason: string;
}) {
  try {
    const { userId, userEmail, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    if (!input.amount || input.amount <= 0) {
      return { success: false, message: "Nominal hari harus berupa angka positif lebih dari 0." };
    }

    if (!input.reason || input.reason.trim().length < 5) {
      return { success: false, message: "Alasan penyesuaian wajib diisi (minimal 5 karakter)." };
    }

    // Cari atau buat saldo cuti pegawai
    const existing = await prisma.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          year: input.year,
        },
      },
    });

    const leaveType = await prisma.leaveType.findUnique({
      where: { id: input.leaveTypeId },
      select: { name: true, defaultQuotaDays: true },
    });

    const currentQuota = existing ? existing.quotaDays : leaveType?.defaultQuotaDays || 12;
    const currentUsed = existing ? Number(existing.usedDays) : 0;

    const newQuota = calculateAdjustedLeaveQuota(
      currentQuota,
      currentUsed,
      input.mode,
      input.amount,
    );

    const updated = await prisma.leaveBalance.upsert({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          year: input.year,
        },
      },
      create: {
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        year: input.year,
        quotaDays: newQuota,
        usedDays: 0,
      },
      update: {
        quotaDays: newQuota,
      },
      include: {
        employee: { select: { fullName: true, employeeNo: true } },
        leaveType: { select: { name: true } },
      },
    });

    const { writeAudit } = await import("@pspk/db");
    await writeAudit({
      actorUserId: userId,
      actorEmail: userEmail,
      app: "hris",
      action: "UPDATE",
      entityType: "LeaveBalance",
      entityId: updated.id,
      before: {
        quotaDays: currentQuota,
        usedDays: currentUsed,
      },
      after: {
        quotaDays: newQuota,
        mode: input.mode,
        amount: input.amount,
        reason: input.reason.trim(),
        employeeName: updated.employee.fullName,
      },
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/cuti");
    revalidatePath("/cuti/pengaturan");

    return {
      success: true,
      message: `Berhasil menyesuaikan kuota cuti ${updated.employee.fullName} menjadi ${newQuota} hari.`,
      data: {
        ...updated,
        usedDays: Number(updated.usedDays),
      },
    };
  } catch (err) {
    console.error("adjustEmployeeLeaveBalanceAction error:", err);
    return {
      success: false,
      message: err instanceof Error ? err.message : "Gagal menyesuaikan saldo cuti.",
    };
  }
}

/**
 * Server Action: Override Leave Request Decision (Super Admin / Admin HR only)
 */
export async function overrideLeaveDecisionAction(input: OverrideLeaveDecisionInput) {
  try {
    const { userId, userEmail, employeeId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.leave.configure:all");

    const validated = overrideLeaveDecisionSchema.parse(input);

    const updated = await overrideLeaveDecision({
      leaveRequestId: validated.leaveRequestId,
      targetStatus: validated.targetStatus,
      overrideReason: validated.overrideReason,
      adminUserId: userId,
      adminEmail: userEmail,
      adminEmployeeId: employeeId,
    });

    // Sinkronkan notifikasi portal ke pegawai terkait penyesuaian keputusan HR
    try {
      const leaveReq = await prisma.leaveRequest.findUnique({
        where: { id: validated.leaveRequestId },
        include: {
          employee: { select: { userId: true } },
          leaveType: { select: { name: true } },
        },
      });
      if (leaveReq?.employee?.userId) {
        const statusLabel =
          validated.targetStatus === "APPROVED"
            ? "Disetujui"
            : validated.targetStatus === "REJECTED"
              ? "Ditolak"
              : "Dibatalkan";
        await createNotification({
          userId: leaveReq.employee.userId,
          title: "Keputusan Cuti Diperbarui HR",
          message: `Status pengajuan ${leaveReq.leaveType.name} Anda telah diperbarui oleh tim HR menjadi ${statusLabel}.`,
          type: validated.targetStatus === "APPROVED" ? "SUCCESS" : "WARNING",
          category: "LEAVE",
          link: "/cuti",
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi penyesuaian keputusan cuti:", notifErr);
    }

    revalidatePath("/tata-kelola");
    revalidatePath("/cuti");
    revalidatePath("/cuti/persetujuan");
    revalidatePath("/cuti/pengaturan");
    revalidatePath("/absensi");

    return {
      success: true,
      message: `Status permohonan cuti ${updated.employee?.fullName || "pegawai"} berhasil diubah menjadi ${validated.targetStatus}.`,
      data: {
        ...updated,
        days: updated.days ? Number(updated.days) : 0,
      },
    };
  } catch (err) {
    console.error("overrideLeaveDecisionAction error:", err);
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal melakukan koreksi/override keputusan cuti."),
    };
  }
}
