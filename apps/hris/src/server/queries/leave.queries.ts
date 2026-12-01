import { prisma, LeaveStatus } from "@pspk/db";

/**
 * Retrieves leave balances for an employee in a given year.
 */
export async function getEmployeeLeaveBalances(employeeId: string, year?: number) {
  const currentYear = year || new Date().getFullYear();

  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { gender: true },
  });

  const [activeLeaveTypes, existingBalances] = await Promise.all([
    prisma.leaveType.findMany({
      where: {
        isActive: true,
        ...(employee?.gender
          ? {
              OR: [{ applicableGender: null }, { applicableGender: employee.gender }],
            }
          : {}),
      },
      orderBy: { name: "asc" },
    }),
    prisma.leaveBalance.findMany({
      where: {
        employeeId,
        year: currentYear,
      },
      include: {
        leaveType: true,
      },
    }),
  ]);

  const balanceMap = new Map(existingBalances.map((b) => [b.leaveTypeId, b]));

  const mapped = activeLeaveTypes.map((lt) => {
    const existing = balanceMap.get(lt.id);
    const quota = existing ? existing.quotaDays : lt.defaultQuotaDays;
    const used = existing ? Number(existing.usedDays) : 0;
    const remaining = Math.max(0, quota - used);

    return {
      id: existing ? existing.id : `default-${lt.id}`,
      leaveTypeId: lt.id,
      year: currentYear,
      quotaDays: quota,
      usedDays: used,
      usedDaysNumber: used,
      remainingDays: remaining,
      usagePercentage: quota > 0 ? Math.round((used / quota) * 100) : 0,
      leaveType: {
        name: lt.name,
        isPaid: lt.isPaid,
        requiresAttachment: lt.requiresAttachment,
      },
    };
  });

  // Prioritize primary leaves: Cuti Tahunan first, followed by Cuti Sakit, then alphabetical
  return mapped.sort((a, b) => {
    const aName = a.leaveType.name.toLowerCase();
    const bName = b.leaveType.name.toLowerCase();
    const aIsAnnual = aName.includes("tahunan") || aName.includes("annual");
    const bIsAnnual = bName.includes("tahunan") || bName.includes("annual");
    if (aIsAnnual && !bIsAnnual) return -1;
    if (!aIsAnnual && bIsAnnual) return 1;

    const aIsSick = aName.includes("sakit") || aName.includes("sick");
    const bIsSick = bName.includes("sakit") || bName.includes("sick");
    if (aIsSick && !bIsSick) return -1;
    if (!aIsSick && bIsSick) return 1;

    return aName.localeCompare(bName);
  });
}

/**
 * Retrieves personal leave requests for an employee.
 * Membatasi riwayat pengambilan default ke 50 pengajuan terkini untuk efisiensi kueri.
 */
export async function getPersonalLeaveRequests(
  employeeId: string,
  status?: LeaveStatus,
  options?: { limit?: number },
) {
  const where: Record<string, unknown> = { employeeId };
  if (status) where.status = status;

  const requests = await prisma.leaveRequest.findMany({
    where,
    take: options?.limit ?? 50,
    include: {
      leaveType: { select: { name: true, isPaid: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return requests.map((r) => ({
    ...r,
    days: Number(r.days),
  }));
}

/**
 * Retrieves leave requests pending approval for a manager or Admin HR.
 */
export async function getPendingLeaveApprovals(options?: {
  managerId?: string;
  isSuperOrHr?: boolean;
}) {
  const where: Record<string, unknown> = {
    status: "PENDING",
  };

  // If not HR, only show requests from direct reports
  if (!options?.isSuperOrHr && options?.managerId) {
    where.employee = {
      managerId: options.managerId,
    };
  }

  const pendingRequests = await prisma.leaveRequest.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          fullName: true,
          employeeNo: true,
          workEmail: true,
          currentDepartment: { select: { name: true } },
          currentPosition: { select: { title: true } },
        },
      },
      leaveType: { select: { id: true, name: true, isPaid: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });

  return pendingRequests.map((r) => ({
    ...r,
    days: Number(r.days),
  }));
}

/**
 * Retrieves all leave requests for HR management table with filtering.
 * Mendukung pembatasan wewenang tim manajer (managerId & isSuperOrHr)
 * agar manajer hanya melihat riwayat cuti dari bawahan langsungnya.
 */
export async function getAllLeaveRequests(options?: {
  status?: LeaveStatus | "ALL";
  departmentId?: string;
  managerId?: string;
  isSuperOrHr?: boolean;
  page?: number;
  pageSize?: number;
}) {
  const {
    status = "ALL",
    departmentId,
    managerId,
    isSuperOrHr = false,
    page = 1,
    pageSize = 20,
  } = options || {};

  const where: Record<string, unknown> = {};

  if (status && status !== "ALL") {
    where.status = status;
  }

  const employeeWhere: Record<string, unknown> = {};

  if (departmentId && departmentId !== "ALL") {
    employeeWhere.currentDepartmentId = departmentId;
  }

  // Jika diakses oleh manajer non-HR, batasi hanya permohonan dari bawahan langsung
  if (!isSuperOrHr && managerId) {
    employeeWhere.managerId = managerId;
  }

  if (Object.keys(employeeWhere).length > 0) {
    where.employee = employeeWhere;
  }

  const [totalCount, requests] = await Promise.all([
    prisma.leaveRequest.count({ where }),
    prisma.leaveRequest.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
            currentDepartment: { select: { name: true } },
            currentPosition: { select: { title: true } },
          },
        },
        leaveType: { select: { id: true, name: true, isPaid: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    requests: requests.map((r) => ({
      ...r,
      days: Number(r.days),
    })),
    pagination: {
      totalCount,
      page,
      pageSize,
      totalPages: Math.ceil(totalCount / pageSize),
    },
  };
}

/**
 * Retrieves approved leaves and holidays for a given month calendar.
 */
export async function getLeaveCalendarEvents(year: number, month: number) {
  const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const [approvedLeaves, holidays] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
            currentDepartment: { select: { name: true } },
            currentPosition: { select: { title: true } },
          },
        },
        leaveType: { select: { name: true, isPaid: true } },
      },
      orderBy: { startDate: "asc" },
    }),
    prisma.holiday.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { date: "asc" },
    }),
  ]);

  return {
    approvedLeaves: approvedLeaves.map((l) => ({
      id: l.id,
      startDate: l.startDate,
      endDate: l.endDate,
      days: Number(l.days),
      reason: l.reason,
      attachmentKey: l.attachmentKey,
      status: l.status,
      decisionNote: l.decisionNote,
      decidedAt: l.decidedAt,
      employee: {
        id: l.employee.id,
        fullName: l.employee.fullName,
        employeeNo: l.employee.employeeNo,
        department: l.employee.currentDepartment?.name ?? null,
        position: l.employee.currentPosition?.title ?? null,
      },
      leaveType: {
        name: l.leaveType.name,
        isPaid: l.leaveType.isPaid,
      },
    })),
    holidays,
    period: { year, month, startDate, endDate },
  };
}

/**
 * Retrieves all leave types configured in the system.
 * If gender is provided, filters to leave types applicable to that gender (or all).
 */
export async function getLeaveTypes(gender?: "MALE" | "FEMALE" | null) {
  if (gender) {
    return prisma.leaveType.findMany({
      where: {
        isActive: true,
        OR: [{ applicableGender: null }, { applicableGender: gender }],
      },
      orderBy: { name: "asc" },
    });
  }

  return prisma.leaveType.findMany({
    orderBy: { name: "asc" },
  });
}

/**
 * Retrieves all holidays for a given year.
 */
export async function getHolidays(year: number = 2026) {
  const startDate = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

  return prisma.holiday.findMany({
    where: {
      date: {
        gte: startDate,
        lte: endDate,
      },
    },
    orderBy: { date: "asc" },
  });
}

export interface EmployeeLeaveBalanceOverview {
  employeeId: string;
  employeeNo: string;
  fullName: string;
  departmentName: string;
  positionTitle: string;
  balanceId: string | null;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
  quotaDays: number;
  usedDays: number;
  remainingDays: number;
}

/**
 * Retrieves leave balances for all active employees for a given year.
 */
export async function getAllEmployeeLeaveBalances(year: number = 2026): Promise<{
  balances: EmployeeLeaveBalanceOverview[];
  defaultLeaveType: { id: string; name: string } | null;
}> {
  const annualLeaveType =
    (await prisma.leaveType.findFirst({
      where: {
        OR: [
          { name: { contains: "Tahunan", mode: "insensitive" } },
          { name: { contains: "Annual", mode: "insensitive" } },
        ],
        isActive: true,
      },
    })) || (await prisma.leaveType.findFirst({ where: { isActive: true } }));

  const defaultLeaveTypeId = annualLeaveType?.id || "";
  const defaultLeaveTypeName = annualLeaveType?.name || "Cuti Tahunan";
  const defaultQuota = annualLeaveType?.defaultQuotaDays || 12;

  const employees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
    },
    include: {
      currentDepartment: { select: { name: true } },
      currentPosition: { select: { title: true } },
      leaveBalances: {
        where: {
          year,
          leaveTypeId: defaultLeaveTypeId,
        },
      },
    },
    orderBy: { fullName: "asc" },
  });

  const balances: EmployeeLeaveBalanceOverview[] = employees.map((emp) => {
    const b = emp.leaveBalances[0];
    const quotaDays = b ? b.quotaDays : defaultQuota;
    const usedDays = b ? Number(b.usedDays) : 0;
    const remainingDays = Math.max(0, quotaDays - usedDays);

    return {
      employeeId: emp.id,
      employeeNo: emp.employeeNo,
      fullName: emp.fullName,
      departmentName: emp.currentDepartment?.name || "Divisi Riset",
      positionTitle: emp.currentPosition?.title || "Staf Riset",
      balanceId: b?.id || null,
      leaveTypeId: defaultLeaveTypeId,
      leaveTypeName: defaultLeaveTypeName,
      year,
      quotaDays,
      usedDays,
      remainingDays,
    };
  });

  return {
    balances,
    defaultLeaveType: annualLeaveType
      ? { id: annualLeaveType.id, name: annualLeaveType.name }
      : null,
  };
}
