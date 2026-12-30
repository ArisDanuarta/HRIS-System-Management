import { prisma, writeAudit, type Prisma } from "@pspk/db";
import {
  calculateWorkingDays,
  isDateOverlapping,
  hasSufficientLeaveBalance,
  getLeaveOverrideImpact,
  toDateString,
} from "@pspk/shared";
import { CreateLeaveRequestInput } from "../schemas/leave.schema";
import {
  enqueueEmailOutbox,
  enqueueEmailOutboxMany,
  resolveOutboxRecipientEmail,
} from "./email-outbox.service";

interface LeaveEmailTarget {
  userId: string | null;
  email: string;
  name: string;
}

const LEAVE_OVERRIDE_STATUS_LABELS: Record<"APPROVED" | "REJECTED" | "CANCELLED", string> = {
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

/**
 * Resolves approver email recipients for a leave event:
 * direct active manager first; falls back to active Admin HR users (excluding applicant)
 * when the employee does not have an active manager account.
 */
async function resolveLeaveApproverEmailTargets(
  manager: {
    fullName: string;
    workEmail: string | null;
    personalEmail: string | null;
    userId: string | null;
    user: { email: string; isActive: boolean } | null;
  } | null,
  excludeUserId?: string | null,
  tx?: Prisma.TransactionClient,
): Promise<LeaveEmailTarget[]> {
  if (manager?.userId && manager.user?.isActive) {
    const email = resolveOutboxRecipientEmail({
      userEmail: manager.user.email,
      workEmail: manager.workEmail,
      personalEmail: manager.personalEmail,
    });
    if (email) {
      return [
        {
          userId: manager.userId,
          email,
          name: manager.fullName || "Atasan Langsung",
        },
      ];
    }
  }

  const db = tx ?? prisma;
  if (!db.userRole || typeof db.userRole.findMany !== "function") {
    return [];
  }

  const hrUsers = await db.userRole.findMany({
    where: {
      role: { key: "admin_hr" },
      user: { isActive: true },
    },
    select: {
      userId: true,
      user: {
        select: {
          name: true,
          email: true,
          employee: {
            select: {
              fullName: true,
              workEmail: true,
              personalEmail: true,
            },
          },
        },
      },
    },
  });

  const seenEmails = new Set<string>();
  const targets: LeaveEmailTarget[] = [];

  for (const row of hrUsers) {
    if (excludeUserId && row.userId === excludeUserId) continue;
    const email = resolveOutboxRecipientEmail({
      userEmail: row.user.email,
      workEmail: row.user.employee?.workEmail,
      personalEmail: row.user.employee?.personalEmail,
    });
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    targets.push({
      userId: row.userId,
      email,
      name: row.user.employee?.fullName || row.user.name || "Tim HR PSPK",
    });
  }

  return targets;
}

/**
 * Submits a new leave request with pure working days calculation, overlap check, and balance check.
 */
export async function submitLeaveRequest(
  employeeId: string,
  input: CreateLeaveRequestInput,
  userId: string,
) {
  const startDate = new Date(input.startDate);
  const endDate = new Date(input.endDate);
  const year = startDate.getFullYear();

  if (endDate < startDate) {
    throw new Error("Tanggal akhir cuti tidak boleh lebih awal dari tanggal mulai.");
  }

  // Fetch holidays for working days computation
  const holidays = await prisma.holiday.findMany({
    where: {
      date: {
        gte: new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0)),
        lte: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
      },
    },
    select: { date: true },
  });

  const holidayDates = holidays.map((h) => h.date);
  const workingDays = calculateWorkingDays(startDate, endDate, holidayDates);

  if (workingDays <= 0) {
    throw new Error(
      "Rentang tanggal yang Anda pilih tidak memuat hari kerja aktif (seluruhnya jatuh pada akhir pekan atau hari libur nasional).",
    );
  }

  // Check overlap with existing active or pending leave requests
  const existingRequests = await prisma.leaveRequest.findMany({
    where: {
      employeeId,
      status: { in: ["PENDING", "APPROVED"] },
    },
    select: {
      id: true,
      startDate: true,
      endDate: true,
      status: true,
      leaveType: { select: { name: true } },
    },
  });

  for (const req of existingRequests) {
    if (isDateOverlapping(startDate, endDate, req.startDate, req.endDate)) {
      const startFmt = toDateString(req.startDate);
      const endFmt = toDateString(req.endDate);
      throw new Error(
        `Rentang tanggal bertabrakan dengan permohonan ${req.leaveType.name} (${startFmt} s/d ${endFmt}) yang berstatus ${req.status}.`,
      );
    }
  }

  // Fetch leave type & balance
  const leaveType = await prisma.leaveType.findUnique({
    where: { id: input.leaveTypeId },
  });

  if (!leaveType || !leaveType.isActive) {
    throw new Error("Jenis cuti yang dipilih tidak aktif atau tidak ditemukan.");
  }

  const applicant = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      fullName: true,
      gender: true,
      userId: true,
      manager: {
        select: {
          fullName: true,
          workEmail: true,
          personalEmail: true,
          userId: true,
          user: { select: { email: true, isActive: true } },
        },
      },
    },
  });

  // Validasi kesesuaian kriteria jenis kelamin pegawai
  if (leaveType.applicableGender) {
    if (applicant?.gender && applicant.gender !== leaveType.applicableGender) {
      const targetText =
        leaveType.applicableGender === "FEMALE" ? "perempuan (wanita)" : "laki-laki (pria)";
      throw new Error(
        `Jenis cuti '${leaveType.name}' khusus diperuntukkan bagi pegawai ${targetText}.`,
      );
    }
  }

  if (leaveType.requiresAttachment && !input.attachmentKey) {
    throw new Error(
      `Jenis cuti ${leaveType.name} mewajibkan pengunggahan berkas lampiran pendukung.`,
    );
  }

  // Check quota balance
  const balance = await prisma.leaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId,
        leaveTypeId: input.leaveTypeId,
        year,
      },
    },
  });

  const quota = balance ? balance.quotaDays : leaveType.defaultQuotaDays;
  const used = balance ? Number(balance.usedDays) : 0;

  if (!hasSufficientLeaveBalance(quota, used, workingDays)) {
    const remaining = Math.max(0, quota - used);
    throw new Error(
      `Saldo cuti ${leaveType.name} Anda tidak mencukupi. Sisa saldo Anda: ${remaining} hari, dibutuhkan: ${workingDays} hari kerja.`,
    );
  }

  // Create request in transaction
  const result = await prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.create({
      data: {
        employeeId,
        leaveTypeId: input.leaveTypeId,
        startDate,
        endDate,
        days: workingDays,
        reason: input.reason,
        attachmentKey: input.attachmentKey || null,
        status: "PENDING",
      },
      include: {
        leaveType: true,
      },
    });

    await writeAudit(
      {
        actorUserId: userId,
        actorEmail: "employee@pspk.example",
        app: "hris",
        action: "LEAVE_REQUEST_CREATE",
        entityType: "LeaveRequest",
        entityId: request.id,
        after: {
          employeeId,
          leaveTypeId: input.leaveTypeId,
          startDate: input.startDate,
          endDate: input.endDate,
          days: workingDays,
          reason: input.reason,
        },
      },
      tx,
    );

    const approverTargets = await resolveLeaveApproverEmailTargets(
      applicant?.manager ?? null,
      applicant?.userId ?? userId,
      tx,
    );
    const applicantName = applicant?.fullName || "Pegawai";

    if (approverTargets.length > 0) {
      await enqueueEmailOutboxMany(
        tx,
        approverTargets.map((target) => ({
          dedupeKey: `leave:${request.id}:submitted:${target.userId ?? target.email}`,
          module: "LEAVE",
          eventType: "LEAVE_SUBMITTED",
          entityType: "LeaveRequest",
          entityId: request.id,
          expectedStatus: "PENDING",
          recipientUserId: target.userId,
          recipientEmail: target.email,
          recipientName: target.name,
          subject: "Pengajuan cuti menunggu persetujuan Anda",
          payload: {
            summaryText: `Ada pengajuan cuti (${leaveType.name}) dari ${applicantName} yang menunggu keputusan Anda.`,
            actionPath: "/cuti/persetujuan",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Cuti",
          },
        })),
      );
    }

    return request;
  });

  return result;
}

/**
 * Approves a pending leave request atomically.
 * Deducts quota balance and marks daily attendance as LEAVE on business days.
 */
export async function approveLeaveRequest(
  leaveRequestId: string,
  approverUserId: string,
  approverEmployeeId?: string,
  decisionNote?: string,
  options?: { canApproveAll?: boolean },
) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId },
    include: {
      employee: {
        include: {
          user: { select: { email: true, isActive: true } },
        },
      },
      leaveType: true,
    },
  });

  if (!request) {
    throw new Error("Permohonan cuti tidak ditemukan.");
  }

  if (!options?.canApproveAll) {
    if (!approverEmployeeId || request.employeeId === approverEmployeeId) {
      throw new Error("Anda tidak dapat menyetujui permohonan cuti milik Anda sendiri.");
    }
    if (request.employee.managerId !== approverEmployeeId) {
      throw new Error("Anda hanya berwenang menyetujui permohonan cuti anggota tim Anda.");
    }
  }

  if (request.status !== "PENDING") {
    throw new Error(
      `Permohonan cuti ini tidak dapat disetujui karena sudah berstatus ${request.status}.`,
    );
  }

  const startDate = request.startDate;
  const endDate = request.endDate;
  const year = startDate.getFullYear();

  // Fetch holidays to mark exact attendance business days (supports cross-year leave ranges)
  const holidays = await prisma.holiday.findMany({
    where: {
      date: {
        gte: startDate,
        lte: endDate,
      },
    },
    select: { date: true },
  });
  const holidaySet = new Set(holidays.map((h) => toDateString(h.date)));

  const result = await prisma.$transaction(async (tx) => {
    const decidedAt = new Date();

    // 1. Klaim & ubah status LeaveRequest secara atomik (cegah double-deduction)
    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leaveRequestId, status: "PENDING" },
      data: {
        status: "APPROVED",
        decidedAt,
        approverId: approverEmployeeId || approverUserId,
        decisionNote: decisionNote || "Disetujui",
      },
    });
    if (claimed.count !== 1) {
      throw new Error("Permohonan cuti ini sudah diproses oleh peninjau lain.");
    }
    const updatedRequest = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leaveRequestId },
    });

    // 2. Increment usedDays in LeaveBalance
    await tx.leaveBalance.upsert({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
        },
      },
      update: {
        usedDays: {
          increment: Number(request.days),
        },
      },
      create: {
        employeeId: request.employeeId,
        leaveTypeId: request.leaveTypeId,
        year,
        quotaDays: request.leaveType.defaultQuotaDays,
        usedDays: Number(request.days),
      },
    });

    // 3. Mark Attendance records as LEAVE for all working days in range
    const current = new Date(startDate);
    while (current <= endDate) {
      const dayOfWeek = current.getUTCDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const curDateStr = toDateString(current);
      const isHoliday = holidaySet.has(curDateStr);

      if (!isWeekend && !isHoliday) {
        const attendanceDate = new Date(curDateStr);
        await tx.attendance.upsert({
          where: {
            employeeId_date: {
              employeeId: request.employeeId,
              date: attendanceDate,
            },
          },
          update: {
            status: "LEAVE",
            notes: `Cuti Disetujui: ${request.leaveType.name}`,
          },
          create: {
            employeeId: request.employeeId,
            date: attendanceDate,
            status: "LEAVE",
            source: "WEB",
            notes: `Cuti Disetujui: ${request.leaveType.name}`,
          },
        });
      }

      current.setUTCDate(current.getUTCDate() + 1);
    }

    // 4. Log Audit Event
    await writeAudit(
      {
        actorUserId: approverUserId,
        actorEmail: "approver@pspk.example",
        app: "hris",
        action: "LEAVE_REQUEST_APPROVE",
        entityType: "LeaveRequest",
        entityId: request.id,
        before: { status: "PENDING" },
        after: {
          status: "APPROVED",
          approverId: approverEmployeeId || approverUserId,
          decisionNote,
          deductedDays: Number(request.days),
        },
      },
      tx,
    );

    const applicantEmail = resolveOutboxRecipientEmail({
      userEmail: request.employee.user?.email,
      workEmail: request.employee.workEmail,
      personalEmail: request.employee.personalEmail,
    });
    if (applicantEmail) {
      await enqueueEmailOutbox(tx, {
        dedupeKey: `leave:${request.id}:approved:${decidedAt.toISOString()}`,
        module: "LEAVE",
        eventType: "LEAVE_APPROVED",
        entityType: "LeaveRequest",
        entityId: request.id,
        expectedStatus: null,
        recipientUserId: request.employee.userId,
        recipientEmail: applicantEmail,
        recipientName: request.employee.fullName || "Rekan PSPK",
        subject: "Pengajuan cuti Anda disetujui",
        payload: {
          summaryText: `Pengajuan ${request.leaveType.name} Anda telah disetujui.`,
          actionPath: "/cuti",
          actionLabel: "Buka di HRIS",
          moduleLabel: "Status Cuti",
        },
      });
    }

    return updatedRequest;
  });

  return result;
}

/**
 * Rejects a pending leave request with a mandatory reason.
 */
export async function rejectLeaveRequest(
  leaveRequestId: string,
  approverUserId: string,
  approverEmployeeId?: string,
  decisionNote: string = "Ditolak",
  options?: { canApproveAll?: boolean },
) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId },
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          managerId: true,
          userId: true,
          workEmail: true,
          personalEmail: true,
          user: { select: { email: true } },
        },
      },
      leaveType: { select: { name: true } },
    },
  });

  if (!request) {
    throw new Error("Permohonan cuti tidak ditemukan.");
  }

  if (!options?.canApproveAll) {
    if (!approverEmployeeId || request.employeeId === approverEmployeeId) {
      throw new Error("Anda tidak dapat menolak permohonan cuti milik Anda sendiri.");
    }
    if (request.employee.managerId !== approverEmployeeId) {
      throw new Error("Anda hanya berwenang menolak permohonan cuti anggota tim Anda.");
    }
  }

  if (request.status !== "PENDING") {
    throw new Error(`Permohonan cuti ini tidak dapat ditolak karena berstatus ${request.status}.`);
  }

  const result = await prisma.$transaction(async (tx) => {
    const decidedAt = new Date();
    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leaveRequestId, status: "PENDING" },
      data: {
        status: "REJECTED",
        decidedAt,
        approverId: approverEmployeeId || approverUserId,
        decisionNote,
      },
    });
    if (claimed.count !== 1) {
      throw new Error("Permohonan cuti ini sudah diproses oleh peninjau lain.");
    }
    const updated = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leaveRequestId },
    });

    await writeAudit(
      {
        actorUserId: approverUserId,
        actorEmail: "approver@pspk.example",
        app: "hris",
        action: "LEAVE_REQUEST_REJECT",
        entityType: "LeaveRequest",
        entityId: request.id,
        before: { status: "PENDING" },
        after: {
          status: "REJECTED",
          decisionNote,
        },
      },
      tx,
    );

    const applicantEmail = resolveOutboxRecipientEmail({
      userEmail: request.employee.user?.email,
      workEmail: request.employee.workEmail,
      personalEmail: request.employee.personalEmail,
    });
    if (applicantEmail) {
      await enqueueEmailOutbox(tx, {
        dedupeKey: `leave:${request.id}:rejected:${decidedAt.toISOString()}`,
        module: "LEAVE",
        eventType: "LEAVE_REJECTED",
        entityType: "LeaveRequest",
        entityId: request.id,
        expectedStatus: null,
        recipientUserId: request.employee.userId,
        recipientEmail: applicantEmail,
        recipientName: request.employee.fullName || "Rekan PSPK",
        subject: "Pengajuan cuti Anda ditolak",
        payload: {
          summaryText: `Pengajuan ${request.leaveType.name} Anda tidak dapat disetujui. Silakan periksa rincian keputusan di Portal HRIS.`,
          actionPath: "/cuti",
          actionLabel: "Buka di HRIS",
          moduleLabel: "Status Cuti",
        },
      });
    }

    return updated;
  });

  return result;
}

/**
 * Cancels a leave request.
 * If request was already APPROVED, restores the deducted leave balance and clears Attendance records.
 */
export async function cancelLeaveRequest(
  leaveRequestId: string,
  userId: string,
  cancellationReason?: string,
  options?: { actorEmployeeId?: string | null; allowAnyOwner?: boolean },
) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId },
    include: {
      leaveType: true,
      employee: {
        select: {
          id: true,
          fullName: true,
          userId: true,
          manager: {
            select: {
              fullName: true,
              workEmail: true,
              personalEmail: true,
              userId: true,
              user: { select: { email: true, isActive: true } },
            },
          },
        },
      },
    },
  });

  if (!request) {
    throw new Error("Permohonan cuti tidak ditemukan.");
  }

  if (!options?.allowAnyOwner) {
    if (!options?.actorEmployeeId || request.employeeId !== options.actorEmployeeId) {
      throw new Error("Anda tidak memiliki izin untuk membatalkan permohonan cuti pegawai lain.");
    }
  }

  if (request.status === "CANCELLED" || request.status === "REJECTED") {
    throw new Error(`Permohonan cuti sudah tidak aktif (${request.status}).`);
  }

  const year = request.startDate.getFullYear();

  const result = await prisma.$transaction(async (tx) => {
    const wasApproved = request.status === "APPROVED";

    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leaveRequestId, status: request.status },
      data: {
        status: "CANCELLED",
        decisionNote: cancellationReason
          ? `Dibatalkan: ${cancellationReason}`
          : "Dibatalkan oleh pemohon",
      },
    });
    if (claimed.count !== 1) {
      throw new Error("Status permohonan cuti sudah berubah. Silakan muat ulang halaman.");
    }
    const updated = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leaveRequestId },
    });

    // If was approved, refund leave balance and reset attendance
    if (wasApproved) {
      await tx.leaveBalance.updateMany({
        where: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
        },
        data: {
          usedDays: {
            decrement: Number(request.days),
          },
        },
      });

      // Clear attendance status on those dates
      await tx.attendance.deleteMany({
        where: {
          employeeId: request.employeeId,
          date: {
            gte: request.startDate,
            lte: request.endDate,
          },
          status: "LEAVE",
        },
      });
    }

    await writeAudit(
      {
        actorUserId: userId,
        actorEmail: "employee@pspk.example",
        app: "hris",
        action: "LEAVE_REQUEST_CANCEL",
        entityType: "LeaveRequest",
        entityId: request.id,
        before: { status: request.status },
        after: {
          status: "CANCELLED",
          wasApproved,
          refundedDays: wasApproved ? Number(request.days) : 0,
          cancellationReason,
        },
      },
      tx,
    );

    // Email hanya dikirim bila cuti yang dibatalkan sebelumnya sudah disetujui
    if (wasApproved) {
      const approverTargets = await resolveLeaveApproverEmailTargets(
        request.employee?.manager ?? null,
        request.employee?.userId ?? userId,
        tx,
      );
      const applicantName = request.employee?.fullName || "Pegawai";
      const leaveTypeName = request.leaveType?.name || "Cuti";

      if (approverTargets.length > 0) {
        await enqueueEmailOutboxMany(
          tx,
          approverTargets.map((target) => ({
            dedupeKey: `leave:${request.id}:approved_cancelled:${target.userId ?? target.email}`,
            module: "LEAVE",
            eventType: "LEAVE_APPROVED_CANCELLED",
            entityType: "LeaveRequest",
            entityId: request.id,
            expectedStatus: null,
            recipientUserId: target.userId,
            recipientEmail: target.email,
            recipientName: target.name,
            subject: "Pembatalan cuti yang sebelumnya disetujui",
            payload: {
              summaryText: `${applicantName} membatalkan pengajuan ${leaveTypeName} yang sebelumnya telah disetujui.`,
              actionPath: "/cuti/persetujuan",
              actionLabel: "Buka di HRIS",
              moduleLabel: "Persetujuan Cuti",
            },
          })),
        );
      }
    }

    return updated;
  });

  return result;
}

/**
 * Overrides an existing leave request decision (Super Admin / Admin HR only).
 * Handles quota refund or deduction, attendance synchronization, and audit logging.
 */
export async function overrideLeaveDecision({
  leaveRequestId,
  targetStatus,
  overrideReason,
  adminUserId,
  adminEmail,
  adminEmployeeId,
}: {
  leaveRequestId: string;
  targetStatus: "APPROVED" | "REJECTED" | "CANCELLED";
  overrideReason: string;
  adminUserId: string;
  adminEmail: string;
  adminEmployeeId?: string;
}) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: leaveRequestId },
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          employeeNo: true,
          userId: true,
          workEmail: true,
          personalEmail: true,
          user: { select: { email: true } },
        },
      },
      leaveType: true,
    },
  });

  if (!request) {
    throw new Error("Permohonan cuti tidak ditemukan.");
  }

  if (request.status === targetStatus) {
    throw new Error(`Permohonan cuti sudah berstatus ${targetStatus}.`);
  }

  if (!overrideReason || overrideReason.trim().length < 5) {
    throw new Error("Alasan koreksi/override status wajib diisi minimal 5 karakter.");
  }

  const startDate = request.startDate;
  const endDate = request.endDate;
  const year = startDate.getFullYear();
  const requestDays = Number(request.days);
  const wasApproved = request.status === "APPROVED";
  const willBeApproved = targetStatus === "APPROVED";

  const impact = getLeaveOverrideImpact(request.status, targetStatus, requestDays);

  // Pre-fetch holidays if approving
  let holidaySet = new Set<string>();
  if (willBeApproved) {
    const holidays = await prisma.holiday.findMany({
      where: {
        date: {
          gte: new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
        },
      },
      select: { date: true },
    });
    holidaySet = new Set(holidays.map((h) => toDateString(h.date)));
  }

  const result = await prisma.$transaction(async (tx) => {
    const decidedAt = new Date();

    // 0. Klaim status awal secara atomik (cegah double-adjustment saldo saat concurrent override)
    const claimed = await tx.leaveRequest.updateMany({
      where: { id: leaveRequestId, status: request.status },
      data: {
        status: targetStatus,
        decidedAt,
        approverId: adminEmployeeId || adminUserId,
        decisionNote: `[Override HR] ${overrideReason.trim()}`,
      },
    });
    if (claimed.count !== 1) {
      throw new Error("Status permohonan cuti sudah berubah oleh proses lain.");
    }

    // 1. If transitioning to APPROVED, validate balance & schedule overlap
    if (willBeApproved) {
      const balance = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            year,
          },
        },
      });

      const quotaDays = balance ? balance.quotaDays : request.leaveType.defaultQuotaDays;
      const usedDays = balance ? Number(balance.usedDays) : 0;
      const remainingDays = quotaDays - usedDays;

      if (remainingDays < requestDays) {
        throw new Error(
          `Sisa kuota cuti pegawai (${remainingDays} hari) tidak mencukupi untuk durasi cuti ini (${requestDays} hari).`,
        );
      }

      // Check overlap with another active approved leave request
      const overlapping = await tx.leaveRequest.findFirst({
        where: {
          id: { not: request.id },
          employeeId: request.employeeId,
          status: "APPROVED",
          startDate: { lte: endDate },
          endDate: { gte: startDate },
        },
      });

      if (overlapping) {
        throw new Error(
          "Terdapat pengajuan cuti lain yang sudah disetujui pada rentang tanggal yang sama.",
        );
      }

      // Deduct quota
      await tx.leaveBalance.upsert({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            year,
          },
        },
        update: {
          usedDays: {
            increment: requestDays,
          },
        },
        create: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
          quotaDays: request.leaveType.defaultQuotaDays,
          usedDays: requestDays,
        },
      });

      // Mark Attendance as LEAVE for working days
      const current = new Date(startDate);
      while (current <= endDate) {
        const dayOfWeek = current.getUTCDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
        const curDateStr = toDateString(current);
        const isHoliday = holidaySet.has(curDateStr);

        if (!isWeekend && !isHoliday) {
          const attendanceDate = new Date(curDateStr);
          await tx.attendance.upsert({
            where: {
              employeeId_date: {
                employeeId: request.employeeId,
                date: attendanceDate,
              },
            },
            update: {
              status: "LEAVE",
              notes: `Cuti Disetujui (Override HR): ${request.leaveType.name}`,
            },
            create: {
              employeeId: request.employeeId,
              date: attendanceDate,
              status: "LEAVE",
              source: "WEB",
              notes: `Cuti Disetujui (Override HR): ${request.leaveType.name}`,
            },
          });
        }

        current.setUTCDate(current.getUTCDate() + 1);
      }
    }

    // 2. If previously APPROVED and transitioning away from APPROVED, refund balance and clear attendance
    if (wasApproved && !willBeApproved) {
      await tx.leaveBalance.updateMany({
        where: {
          employeeId: request.employeeId,
          leaveTypeId: request.leaveTypeId,
          year,
        },
        data: {
          usedDays: {
            decrement: requestDays,
          },
        },
      });

      // Delete attendance records marked as LEAVE for that period
      await tx.attendance.deleteMany({
        where: {
          employeeId: request.employeeId,
          date: {
            gte: startDate,
            lte: endDate,
          },
          status: "LEAVE",
        },
      });
    }

    // 3. Fetch updated LeaveRequest record
    const updatedRequest = await tx.leaveRequest.findUniqueOrThrow({
      where: { id: leaveRequestId },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
          },
        },
      },
    });

    // 4. Log Audit Event
    await writeAudit(
      {
        actorUserId: adminUserId,
        actorEmail: adminEmail,
        app: "hris",
        action: "OVERRIDE",
        entityType: "LeaveRequest",
        entityId: request.id,
        before: {
          status: request.status,
          decisionNote: request.decisionNote,
          approverId: request.approverId,
        },
        after: {
          status: targetStatus,
          overrideReason: overrideReason.trim(),
          balanceDelta: impact.balanceDelta,
          employeeName: request.employee.fullName,
        },
      },
      tx,
    );

    const applicantEmail = resolveOutboxRecipientEmail({
      userEmail: request.employee.user?.email,
      workEmail: request.employee.workEmail,
      personalEmail: request.employee.personalEmail,
    });
    if (applicantEmail) {
      const statusLabel = LEAVE_OVERRIDE_STATUS_LABELS[targetStatus];
      await enqueueEmailOutbox(tx, {
        dedupeKey: `leave:${request.id}:override:${targetStatus}:${decidedAt.toISOString()}`,
        module: "LEAVE",
        eventType: "LEAVE_OVERRIDDEN",
        entityType: "LeaveRequest",
        entityId: request.id,
        expectedStatus: null,
        recipientUserId: request.employee.userId,
        recipientEmail: applicantEmail,
        recipientName: request.employee.fullName || "Rekan PSPK",
        subject: "Status pengajuan cuti Anda diperbarui oleh HR",
        payload: {
          summaryText: `Status pengajuan ${request.leaveType.name} Anda telah diperbarui oleh tim HR menjadi ${statusLabel}. Silakan cek rinciannya di Portal HRIS.`,
          actionPath: "/cuti",
          actionLabel: "Buka di HRIS",
          moduleLabel: "Status Cuti",
        },
      });
    }

    return updatedRequest;
  });

  return result;
}
