import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  prisma,
  getTimesheetConfig,
  getTodayDateStringInTimeZone,
  getAvailableTimesheetPeriods,
  diffCalendarDays,
} from "@pspk/db";
import { createNotification } from "@/server/services/notification.service";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: NextRequest, cronSecret: string): boolean {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return false;
  const expectedAuth = `Bearer ${cronSecret}`;
  const authBuf = Buffer.from(authHeader);
  const expBuf = Buffer.from(expectedAuth);
  if (authBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(authBuf, expBuf);
}

/**
 * Route handler cron pengingat pengumpulan timesheet H-2 sebelum tanggal cutoff bulanan.
 * Dilindungi header: Authorization: Bearer ${CRON_SECRET}
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET belum dikonfigurasi di server." },
      { status: 500 },
    );
  }

  if (!isAuthorizedCronRequest(req, cronSecret)) {
    return NextResponse.json(
      { error: "Akses ditolak: Secret cron tidak valid atau tidak disertakan." },
      { status: 401 },
    );
  }

  try {
    const force = req.nextUrl.searchParams.get("force") === "true";
    const config = await getTimesheetConfig(prisma);
    const todayStr = getTodayDateStringInTimeZone(config.timezone);
    const currentPeriod = getAvailableTimesheetPeriods(todayStr, config.cutoffDay, 1)[0];

    if (!currentPeriod) {
      return NextResponse.json({
        success: true,
        triggered: false,
        reason: "Periode aktif tidak ditemukan.",
        notifiedCount: 0,
        skippedCount: 0,
      });
    }

    const daysToCutoff = diffCalendarDays(todayStr, currentPeriod.end);
    if (!force && (daysToCutoff < 0 || daysToCutoff > 2)) {
      return NextResponse.json({
        success: true,
        triggered: false,
        reason: "Belum memasuki jendela pengingat H-2 sebelum batas periode.",
        todayStr,
        daysToCutoff,
        period: currentPeriod,
        notifiedCount: 0,
        skippedCount: 0,
      });
    }

    const hourlyEmployees = await prisma.employee.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        userId: { not: null },
        contracts: {
          some: { status: "ACTIVE", wageType: "HOURLY" },
        },
      },
      select: {
        id: true,
        userId: true,
        fullName: true,
      },
    });

    if (hourlyEmployees.length === 0) {
      return NextResponse.json({
        success: true,
        triggered: true,
        todayStr,
        daysToCutoff,
        period: currentPeriod,
        notifiedCount: 0,
        skippedCount: 0,
      });
    }

    const employeeIds = hourlyEmployees.map((e) => e.id);
    const userIds = hourlyEmployees
      .map((e) => e.userId)
      .filter((id): id is string => Boolean(id));

    const todayStartUtc = new Date(`${todayStr}T00:00:00.000Z`);

    const [submissions, sentTodayNotifications] = await Promise.all([
      prisma.timesheetSubmission.findMany({
        where: {
          employeeId: { in: employeeIds },
          periodYear: currentPeriod.payrollYear,
          periodMonth: currentPeriod.payrollMonth,
        },
        select: {
          employeeId: true,
          status: true,
        },
        orderBy: [{ submittedAt: "desc" }],
      }),
      prisma.notification.findMany({
        where: {
          userId: { in: userIds },
          link: "/timesheet",
          category: "ATTENDANCE",
          createdAt: { gte: todayStartUtc },
        },
        select: { userId: true },
      }),
    ]);

    const alreadyNotifiedUsers = new Set(sentTodayNotifications.map((n) => n.userId));
    const subStatusByEmp = new Map<string, string>();
    for (const s of submissions) {
      const prev = subStatusByEmp.get(s.employeeId);
      if (prev === "APPROVED") continue;
      if (
        !prev ||
        s.status === "APPROVED" ||
        s.status === "PENDING" ||
        s.status === "IN_REVIEW" ||
        s.status === "REVISION_REQUESTED"
      ) {
        subStatusByEmp.set(s.employeeId, s.status);
      }
    }

    const countdownText =
      daysToCutoff === 0
        ? "hari ini merupakan batas akhir periode pengumpulan timesheet"
        : `batas akhir periode pengumpulan timesheet tinggal ${daysToCutoff} hari lagi (${currentPeriod.end})`;

    let notifiedCount = 0;
    let skippedCount = 0;

    for (const emp of hourlyEmployees) {
      if (!emp.userId || alreadyNotifiedUsers.has(emp.userId)) {
        skippedCount++;
        continue;
      }

      const status = subStatusByEmp.get(emp.id);
      if (status === "APPROVED" || status === "PENDING" || status === "IN_REVIEW") {
        skippedCount++;
        continue;
      }

      if (status === "REVISION_REQUESTED") {
        await createNotification({
          userId: emp.userId,
          title: "Pengingat Revisi Timesheet",
          message: `Halo ${emp.fullName}, ${countdownText}. Mohon segera perbarui catatan kerja Anda yang memerlukan revisi dan ajukan ulang.`,
          type: "ACTION_REQUIRED",
          category: "ATTENDANCE",
          link: "/timesheet",
        });
      } else {
        await createNotification({
          userId: emp.userId,
          title: "Pengingat Pengajuan Timesheet",
          message: `Halo ${emp.fullName}, ${countdownText}. Mohon pastikan catatan jam kerja periode ini sudah dilengkapi dan diajukan kepada pimpinan penilai.`,
          type: "WARNING",
          category: "ATTENDANCE",
          link: "/timesheet",
        });
      }

      notifiedCount++;
    }

    return NextResponse.json({
      success: true,
      triggered: true,
      todayStr,
      daysToCutoff,
      period: currentPeriod,
      notifiedCount,
      skippedCount,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error("Gagal menjalankan cron timesheet-reminder:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat mengirim pengingat timesheet." },
      { status: 500 },
    );
  }
}
