import { prisma } from "@pspk/db";
import { AuthContext, assertCan } from "@pspk/rbac";
import { toDateString } from "@pspk/shared";
import {
  getTodayOutOfOfficeData,
  type TodayOutOfOfficeData,
} from "./out-of-office.queries";
import { ACTIVE_OFFBOARDING_STATUSES } from "../../services/offboarding/exit.service";

export interface HrDashboardData {
  totalActiveEmployees: number;
  presentTodayCount: number;
  attendancePercentage: number;
  pendingLeavesCount: number;
  expiringContractsCount: number;
  expiringContracts: {
    id: string;
    employeeId: string;
    employeeName: string;
    employeeNo: string;
    position: string;
    department: string;
    endDate: Date;
    type: string;
    isOverdue: boolean;
    activeContractEndCaseId: string | null;
  }[];
  offboardingNeedsAttentionCount: number;
  offboardingNeedsAttention: {
    id: string;
    employeeId: string;
    employeeName: string;
    employeeNo: string;
    type: string;
    status: string;
    requestedLastDate: Date;
    exitAppliedAt: Date | null;
    isOverdue: boolean;
  }[];
  trendDays: {
    dateStr: string;
    dayLabel: string;
    present: number;
    late: number;
    leave: number;
    absent: number;
  }[];
  contractStats: {
    PERMANENT: number;
    FIXED_TERM: number;
    PART_TIME_PROJECT: number;
  };
  pendingLeavesLong: {
    id: string;
    employeeId: string;
    employeeName: string;
    employeeNo: string;
    leaveTypeName: string;
    createdAt: Date;
    days: number;
  }[];
  onLeaveTodayList: {
    id: string;
    employeeId: string;
    employeeName: string;
    employeeNo: string;
    position: string;
    department: string;
    leaveTypeName: string;
  }[];
  outOfOffice: TodayOutOfOfficeData;
}

export async function getHrDashboard(ctx: AuthContext): Promise<HrDashboardData> {
  // Layer 2 server authorization check
  assertCan(ctx, "hris.employee.read:all");
  assertCan(ctx, "hris.attendance.read:all");

  const todayStr = toDateString(new Date());
  const today = new Date(todayStr);

  const sixtyDaysFromNow = new Date(today);
  sixtyDaysFromNow.setUTCDate(today.getUTCDate() + 60);

  // Past 7 working days range
  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setUTCDate(today.getUTCDate() - 6);

  const [
    totalActiveEmployees,
    todayAttendances,
    pendingLeavesCount,
    expiringContracts,
    totalExpiringContracts,
    last7DaysAttendances,
    contractsByType,
    pendingLeavesLong,
    outOfOffice,
    offboardingAttentionRows,
    offboardingAttentionTotal,
  ] = await Promise.all([
    // 1. Total Active & Probation Employees (aktif bekerja di organisasi)
    prisma.employee.count({
      where: {
        status: { in: ["ACTIVE", "PROBATION"] },
        deletedAt: null,
      },
    }),

    // 2. Today attendances
    prisma.attendance.findMany({
      where: {
        date: today,
        employee: {
          status: { in: ["ACTIVE", "PROBATION"] },
          deletedAt: null,
        },
      },
    }),

    // 3. Pending leave requests across entire organization
    prisma.leaveRequest.count({
      where: { status: "PENDING" },
    }),

    // 4. Contracts expiring in <= 60 days OR already past endDate while employee still active
    prisma.employmentContract.findMany({
      where: {
        status: "ACTIVE",
        endDate: {
          lte: sixtyDaysFromNow,
        },
        employee: {
          status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
          deletedAt: null,
        },
      },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
            currentPosition: { select: { title: true } },
            currentDepartment: { select: { name: true } },
            offboardingCases: {
              where: {
                type: "CONTRACT_END",
                status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
              },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
      orderBy: { endDate: "asc" },
      take: 5,
    }),

    // Total hitungan kontrak berakhir <= 60 hari atau lewat (tanpa terpotong take 5)
    prisma.employmentContract.count({
      where: {
        status: "ACTIVE",
        endDate: {
          lte: sixtyDaysFromNow,
        },
        employee: {
          status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
          deletedAt: null,
        },
      },
    }),

    // 5. 7 days attendances for chart
    prisma.attendance.findMany({
      where: {
        date: {
          gte: sevenDaysAgo,
          lte: today,
        },
        employee: {
          status: { in: ["ACTIVE", "PROBATION"] },
          deletedAt: null,
        },
      },
      select: {
        date: true,
        status: true,
      },
    }),

    // 6. Contracts by type (Permanent, Fixed term, Project)
    prisma.employmentContract.groupBy({
      by: ["type"],
      where: { status: "ACTIVE" },
      _count: { id: true },
    }),

    // 7. Action items: pending leaves older than 2 days
    prisma.leaveRequest.findMany({
      where: {
        status: "PENDING",
        createdAt: {
          lte: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
      },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
          },
        },
        leaveType: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 5,
    }),

    // 8. Karyawan yang sedang cuti dan sedang perjalanan dinas hari ini lintas divisi
    getTodayOutOfOfficeData(today),

    // 9. Kasus offboarding yang memerlukan tindakan HR (lewat tanggal, akses dicabut, atau menunggu HR langsung)
    prisma.offboardingCase.findMany({
      where: {
        status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
        OR: [
          { requestedLastDate: { lt: today } },
          { exitAppliedAt: { not: null } },
          { status: "PENDING_HR" },
          { attentionNotifiedAt: { not: null } },
        ],
      },
      select: {
        id: true,
        employeeId: true,
        type: true,
        status: true,
        requestedLastDate: true,
        exitAppliedAt: true,
        employee: {
          select: { fullName: true, employeeNo: true },
        },
      },
      orderBy: { requestedLastDate: "asc" },
      take: 5,
    }),

    prisma.offboardingCase.count({
      where: {
        status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
        OR: [
          { requestedLastDate: { lt: today } },
          { exitAppliedAt: { not: null } },
          { status: "PENDING_HR" },
          { attentionNotifiedAt: { not: null } },
        ],
      },
    }),
  ]);

  // Calculations
  const presentTodayCount = todayAttendances.filter((a) =>
    ["PRESENT", "LATE", "WFH", "BUSINESS_TRIP"].includes(a.status),
  ).length;

  const attendancePercentage =
    totalActiveEmployees > 0 ? Math.round((presentTodayCount / totalActiveEmployees) * 100) : 0;

  // Process 7-day attendance trend
  const trendDays: {
    dateStr: string;
    dayLabel: string;
    present: number;
    late: number;
    leave: number;
    absent: number;
  }[] = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - i);
    const dateStr = toDateString(d);
    const dayLabel = d.toLocaleDateString("id-ID", {
      weekday: "short",
      day: "numeric",
      timeZone: "UTC",
    });

    const dayRecords = last7DaysAttendances.filter((r) => {
      const recDate = toDateString(r.date);
      return recDate === dateStr;
    });

    const present = dayRecords.filter(
      (r) => r.status === "PRESENT" || r.status === "WFH" || r.status === "BUSINESS_TRIP",
    ).length;
    const late = dayRecords.filter((r) => r.status === "LATE").length;
    const leave = dayRecords.filter((r) => r.status === "LEAVE").length;
    const absent = dayRecords.filter((r) => r.status === "ABSENT").length;

    trendDays.push({
      dateStr,
      dayLabel,
      present,
      late,
      leave,
      absent,
    });
  }

  // Contract composition
  const contractStats = {
    PERMANENT: contractsByType.find((c) => c.type === "PERMANENT")?._count.id || 0,
    FIXED_TERM: contractsByType.find((c) => c.type === "FIXED_TERM")?._count.id || 0,
    PART_TIME_PROJECT: contractsByType.find((c) => c.type === "PART_TIME_PROJECT")?._count.id || 0,
  };

  return {
    totalActiveEmployees,
    presentTodayCount,
    attendancePercentage,
    pendingLeavesCount,
    expiringContractsCount: totalExpiringContracts,
    expiringContracts: expiringContracts.map((c) => ({
      id: c.id,
      employeeId: c.employee.id,
      employeeName: c.employee.fullName,
      employeeNo: c.employee.employeeNo,
      position: c.employee.currentPosition?.title || "-",
      department: c.employee.currentDepartment?.name || "-",
      endDate: c.endDate!,
      type: c.type,
      isOverdue: c.endDate! < today,
      activeContractEndCaseId: c.employee.offboardingCases[0]?.id ?? null,
    })),
    offboardingNeedsAttentionCount: offboardingAttentionTotal,
    offboardingNeedsAttention: offboardingAttentionRows.map((o) => ({
      id: o.id,
      employeeId: o.employeeId,
      employeeName: o.employee.fullName,
      employeeNo: o.employee.employeeNo,
      type: o.type,
      status: o.status,
      requestedLastDate: o.requestedLastDate,
      exitAppliedAt: o.exitAppliedAt,
      isOverdue: o.requestedLastDate < today,
    })),
    trendDays,
    contractStats,
    pendingLeavesLong: pendingLeavesLong.map((pl) => ({
      id: pl.id,
      employeeId: pl.employee.id,
      employeeName: pl.employee.fullName,
      employeeNo: pl.employee.employeeNo,
      leaveTypeName: pl.leaveType.name,
      createdAt: pl.createdAt,
      days: Number(pl.days),
    })),
    onLeaveTodayList: outOfOffice.leaves.map((ol) => ({
      id: ol.id,
      employeeId: ol.employeeId,
      employeeName: ol.fullName,
      employeeNo: ol.employeeNo,
      position: ol.position,
      department: ol.department,
      leaveTypeName: ol.typeLabel,
    })),
    outOfOffice,
  };
}
