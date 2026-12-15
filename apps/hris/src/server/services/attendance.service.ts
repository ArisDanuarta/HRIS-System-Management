import { prisma, writeAudit, Prisma } from "@pspk/db";
import { toDateString, getTimezoneAbbr, getTimezoneOffsetString } from "@pspk/shared";
import { CorrectAttendanceInput, BulkFillCheckOutInput } from "../schemas/attendance.schema";
import { getActiveWorkSchedule } from "./work-schedule.service";

/**
 * Records employee check-in using server timestamp.
 */
export async function recordCheckIn(employeeId: string, notes?: string, userId?: string) {
  const opTimezone = process.env.APP_TIMEZONE || "Asia/Jakarta";
  const tzAbbr = getTimezoneAbbr(opTimezone);
  const now = new Date();
  const todayDateStr = toDateString(now, opTimezone);
  const todayDate = new Date(todayDateStr);

  // Check if today attendance already exists
  const existing = await prisma.attendance.findUnique({
    where: {
      employeeId_date: {
        employeeId,
        date: todayDate,
      },
    },
  });

  if (existing?.status === "LEAVE") {
    throw new Error(
      "Anda sedang tercatat cuti yang telah disetujui pada hari ini sehingga tidak dapat melakukan check-in.",
    );
  }

  const approvedLeave = await prisma.leaveRequest.findFirst({
    where: {
      employeeId,
      status: "APPROVED",
      startDate: { lte: todayDate },
      endDate: { gte: todayDate },
    },
    select: { id: true },
  });

  if (approvedLeave) {
    throw new Error(
      "Anda sedang tercatat cuti yang telah disetujui pada hari ini sehingga tidak dapat melakukan check-in.",
    );
  }

  if (existing && existing.checkInAt) {
    const timeStr = existing.checkInAt.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: opTimezone,
    });
    throw new Error(`Anda sudah melakukan check-in hari ini pada pukul ${timeStr} ${tzAbbr}.`);
  }

  // Fetch employee department to determine active work schedule & tolerance
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { currentDepartmentId: true },
  });

  const schedule = await getActiveWorkSchedule(employee?.currentDepartmentId);

  // Extract current time in operational timezone
  const timeParts = new Intl.DateTimeFormat("en-US", {
    timeZone: opTimezone,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = parseInt(timeParts.find((p) => p.type === "hour")?.value ?? "0", 10);
  const minute = parseInt(timeParts.find((p) => p.type === "minute")?.value ?? "0", 10);

  // Calculate dynamic cutoff: workStartTime + gracePeriodMins
  const [startHourStr, startMinStr] = (schedule.workStartTime || "09:00").split(":");
  const startHour = parseInt(startHourStr || "9", 10);
  const startMin = parseInt(startMinStr || "0", 10);

  const startTotalMinutes = startHour * 60 + startMin;
  const cutoffTotalMinutes = startTotalMinutes + (schedule.gracePeriodMins || 0);
  const currentTotalMinutes = hour * 60 + minute;

  const isDinas = notes?.includes("[DINAS]") || notes?.includes("[BUSINESS_TRIP]");
  const isLate = !isDinas && !schedule.isFlexible && currentTotalMinutes > cutoffTotalMinutes;
  const status = isDinas ? "BUSINESS_TRIP" : isLate ? "LATE" : "PRESENT";

  const attendance = await prisma.$transaction(async (tx) => {
    const existingInTx = await tx.attendance.findUnique({
      where: {
        employeeId_date: {
          employeeId,
          date: todayDate,
        },
      },
      select: { id: true, checkInAt: true },
    });

    let record;
    if (existingInTx) {
      const claimed = await tx.attendance.updateMany({
        where: { id: existingInTx.id, checkInAt: null },
        data: {
          checkInAt: now,
          status,
          notes: notes || undefined,
        },
      });
      if (claimed.count !== 1) {
        throw new Error("Anda sudah melakukan check-in hari ini.");
      }
      record = await tx.attendance.findUniqueOrThrow({
        where: { id: existingInTx.id },
      });
    } else {
      try {
        record = await tx.attendance.create({
          data: {
            employeeId,
            date: todayDate,
            checkInAt: now,
            status,
            source: "WEB",
            notes,
          },
        });
      } catch (err: unknown) {
        if (
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code?: string }).code === "P2002"
        ) {
          throw new Error("Anda sudah melakukan check-in hari ini.");
        }
        throw err;
      }
    }

    if (userId) {
      await writeAudit(
        {
          actorUserId: userId,
          actorEmail: "employee@pspk.example",
          app: "hris",
          action: "ATTENDANCE_CHECKIN",
          entityType: "Attendance",
          entityId: record.id,
          after: {
            employeeId,
            date: todayDateStr,
            checkInAt: now.toISOString(),
            status,
          },
        },
        tx,
      );
    }

    return record;
  });

  return attendance;
}

/**
 * Records employee check-out using server timestamp.
 */
export async function recordCheckOut(employeeId: string, notes?: string, userId?: string) {
  const opTimezone = process.env.APP_TIMEZONE || "Asia/Jakarta";
  const tzAbbr = getTimezoneAbbr(opTimezone);
  const now = new Date();
  const todayDateStr = toDateString(now, opTimezone);
  const todayDate = new Date(todayDateStr);

  const existing = await prisma.attendance.findUnique({
    where: {
      employeeId_date: {
        employeeId,
        date: todayDate,
      },
    },
  });

  if (!existing || !existing.checkInAt) {
    throw new Error("Anda belum melakukan check-in hari ini.");
  }

  if (existing.checkOutAt) {
    const timeStr = existing.checkOutAt.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: opTimezone,
    });
    throw new Error(`Anda sudah melakukan check-out hari ini pada pukul ${timeStr} ${tzAbbr}.`);
  }

  const attendance = await prisma.$transaction(async (tx) => {
    const claimed = await tx.attendance.updateMany({
      where: { id: existing.id, checkOutAt: null },
      data: {
        checkOutAt: now,
        notes: notes ? `${existing.notes || ""} [Out: ${notes}]`.trim() : undefined,
      },
    });
    if (claimed.count !== 1) {
      throw new Error("Anda sudah melakukan check-out hari ini.");
    }
    const record = await tx.attendance.findUniqueOrThrow({
      where: { id: existing.id },
    });

    if (userId) {
      await writeAudit(
        {
          actorUserId: userId,
          actorEmail: "employee@pspk.example",
          app: "hris",
          action: "ATTENDANCE_CHECKOUT",
          entityType: "Attendance",
          entityId: record.id,
          after: {
            employeeId,
            date: todayDateStr,
            checkOutAt: now.toISOString(),
          },
        },
        tx,
      );
    }

    return record;
  });

  return attendance;
}

/**
 * Performs administrative attendance correction by HR with mandatory reason and audit log.
 */
export async function correctAttendance(input: CorrectAttendanceInput, adminUserId: string) {
  const targetDate = new Date(input.date);

  const existing = await prisma.attendance.findUnique({
    where: {
      employeeId_date: {
        employeeId: input.employeeId,
        date: targetDate,
      },
    },
  });

  const checkInDate = input.checkInAt ? new Date(input.checkInAt) : null;
  const checkOutDate = input.checkOutAt ? new Date(input.checkOutAt) : null;

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.attendance.upsert({
      where: {
        employeeId_date: {
          employeeId: input.employeeId,
          date: targetDate,
        },
      },
      update: {
        checkInAt: checkInDate,
        checkOutAt: checkOutDate,
        status: input.status,
        correctedById: adminUserId,
        correctionReason: input.correctionReason,
      },
      create: {
        employeeId: input.employeeId,
        date: targetDate,
        checkInAt: checkInDate,
        checkOutAt: checkOutDate,
        status: input.status,
        source: "MANUAL_HR",
        correctedById: adminUserId,
        correctionReason: input.correctionReason,
      },
    });

    await writeAudit(
      {
        actorUserId: adminUserId,
        actorEmail: "admin@pspk.example",
        app: "hris",
        action: "ATTENDANCE_CORRECT",
        entityType: "Attendance",
        entityId: updated.id,
        before: existing
          ? {
              status: existing.status,
              checkInAt: existing.checkInAt?.toISOString(),
              checkOutAt: existing.checkOutAt?.toISOString(),
            }
          : undefined,
        after: {
          employeeId: input.employeeId,
          date: input.date,
          status: input.status,
          checkInAt: checkInDate?.toISOString(),
          checkOutAt: checkOutDate?.toISOString(),
          correctionReason: input.correctionReason,
        },
      },
      tx,
    );

    return updated;
  });

  return result;
}

/**
 * Counts uncompleted attendance records (checked-in but missing check-out) strictly for past dates (date < today).
 */
export async function getMissedCheckOutCount(filters: {
  year: number;
  month: number;
  departmentId?: string;
}) {
  const opTimezone = process.env.APP_TIMEZONE || "Asia/Jakarta";
  const todayDateStr = toDateString(new Date(), opTimezone);
  const todayDate = new Date(todayDateStr);

  const startDate = new Date(Date.UTC(filters.year, filters.month - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(filters.year, filters.month, 0, 23, 59, 59, 999));

  const where: Prisma.AttendanceWhereInput = {
    date: {
      gte: startDate,
      lte: endDate,
      lt: todayDate,
    },
    checkInAt: { not: null },
    checkOutAt: null,
    status: { in: ["PRESENT", "LATE", "WFH", "BUSINESS_TRIP"] },
  };

  if (filters.departmentId && filters.departmentId !== "ALL") {
    where.employee = {
      currentDepartmentId: filters.departmentId,
      deletedAt: null,
    };
  }

  const count = await prisma.attendance.count({ where });
  return count;
}

/**
 * Bulk fills missing checkout timestamps for uncompleted past attendance records.
 * Strictly limited to date < today and generates audit logs.
 */
export async function bulkFillMissedCheckOut(
  input: BulkFillCheckOutInput,
  adminUserId: string,
  adminEmail: string = "admin@pspk.example",
) {
  const opTimezone = process.env.APP_TIMEZONE || "Asia/Jakarta";
  const todayDateStr = toDateString(new Date(), opTimezone);
  const todayDate = new Date(todayDateStr);

  const startDate = new Date(Date.UTC(input.year, input.month - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(input.year, input.month, 0, 23, 59, 59, 999));

  const where: Prisma.AttendanceWhereInput = {
    date: {
      gte: startDate,
      lte: endDate,
      lt: todayDate,
    },
    checkInAt: { not: null },
    checkOutAt: null,
    status: { in: ["PRESENT", "LATE", "WFH", "BUSINESS_TRIP"] },
  };

  if (input.departmentId && input.departmentId !== "ALL") {
    where.employee = {
      currentDepartmentId: input.departmentId,
      deletedAt: null,
    };
  }

  const records = await prisma.attendance.findMany({
    where,
    select: {
      id: true,
      employeeId: true,
      date: true,
      checkInAt: true,
      notes: true,
    },
    orderBy: { date: "asc" },
  });

  if (records.length === 0) {
    return {
      count: 0,
      skipped: 0,
      message: "Tidak ada data presensi tanpa check-out pada periode yang dipilih.",
    };
  }

  let updatedCount = 0;
  let skippedCount = 0;
  const updatedIds: string[] = [];

  await prisma.$transaction(async (tx) => {
    for (const rec of records) {
      if (!rec.checkInAt) {
        skippedCount++;
        continue;
      }

      // Format record date to YYYY-MM-DD in operational timezone
      const recDateStr = toDateString(rec.date, opTimezone);
      const offset = getTimezoneOffsetString(opTimezone, rec.date);
      const checkOutDate = new Date(`${recDateStr}T${input.checkOutTime}:00${offset}`);

      // Safety check: ensure check-out timestamp is chronologically after check-in timestamp
      if (checkOutDate.getTime() <= rec.checkInAt.getTime()) {
        skippedCount++;
        continue;
      }

      const autoNote = `[Auto-Out HR: ${input.checkOutTime}] ${input.reason}`;
      const newNotes = rec.notes ? `${rec.notes} | ${autoNote}` : autoNote;

      await tx.attendance.update({
        where: { id: rec.id },
        data: {
          checkOutAt: checkOutDate,
          notes: newNotes,
          correctedById: adminUserId,
          correctionReason: input.reason,
          source: "MANUAL_HR",
        },
      });

      updatedIds.push(rec.id);
      updatedCount++;
    }

    if (updatedCount > 0) {
      await writeAudit(
        {
          actorUserId: adminUserId,
          actorEmail: adminEmail,
          app: "hris",
          action: "ATTENDANCE_BULK_CHECKOUT",
          entityType: "Attendance",
          after: {
            affectedCount: updatedCount,
            skippedCount,
            affectedIds: updatedIds,
            year: input.year,
            month: input.month,
            departmentId: input.departmentId || "ALL",
            checkOutTime: input.checkOutTime,
            reason: input.reason,
          },
        },
        tx,
      );
    }
  });

  const skippedMsg =
    skippedCount > 0
      ? ` (${skippedCount} data dilewati karena waktu check-in melampaui jam check-out yang ditentukan)`
      : "";

  return {
    count: updatedCount,
    skipped: skippedCount,
    message: `Berhasil melengkapi ${updatedCount} data check-out yang kosong${skippedMsg}.`,
  };
}
