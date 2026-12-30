import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockHolidayFindMany,
  mockLeaveRequestFindMany,
  mockLeaveRequestFindUnique,
  mockLeaveRequestFindUniqueOrThrow,
  mockLeaveRequestUpdateMany,
  mockLeaveRequestFindFirst,
  mockLeaveTypeFindUnique,
  mockEmployeeFindUnique,
  mockLeaveBalanceFindUnique,
  mockLeaveBalanceUpsert,
  mockLeaveBalanceUpdateMany,
  mockAttendanceUpsert,
  mockAttendanceDeleteMany,
  mockLeaveRequestCreate,
  mockEmailOutboxCreateMany,
  mockUserRoleFindMany,
  mockWriteAudit,
} = vi.hoisted(() => ({
  mockHolidayFindMany: vi.fn(),
  mockLeaveRequestFindMany: vi.fn(),
  mockLeaveRequestFindUnique: vi.fn(),
  mockLeaveRequestFindUniqueOrThrow: vi.fn(),
  mockLeaveRequestUpdateMany: vi.fn(),
  mockLeaveRequestFindFirst: vi.fn(),
  mockLeaveTypeFindUnique: vi.fn(),
  mockEmployeeFindUnique: vi.fn(),
  mockLeaveBalanceFindUnique: vi.fn(),
  mockLeaveBalanceUpsert: vi.fn(),
  mockLeaveBalanceUpdateMany: vi.fn(),
  mockAttendanceUpsert: vi.fn(),
  mockAttendanceDeleteMany: vi.fn(),
  mockLeaveRequestCreate: vi.fn(),
  mockEmailOutboxCreateMany: vi.fn().mockResolvedValue({ count: 1 }),
  mockUserRoleFindMany: vi.fn().mockResolvedValue([]),
  mockWriteAudit: vi.fn(),
}));

vi.mock("@pspk/db", () => {
  const prismaMock: Record<string, unknown> = {
    holiday: {
      findMany: (...args: unknown[]) => mockHolidayFindMany(...args),
    },
    leaveRequest: {
      findMany: (...args: unknown[]) => mockLeaveRequestFindMany(...args),
      findUnique: (...args: unknown[]) => mockLeaveRequestFindUnique(...args),
      findUniqueOrThrow: (...args: unknown[]) => mockLeaveRequestFindUniqueOrThrow(...args),
      findFirst: (...args: unknown[]) => mockLeaveRequestFindFirst(...args),
      create: (...args: unknown[]) => mockLeaveRequestCreate(...args),
      updateMany: (...args: unknown[]) => mockLeaveRequestUpdateMany(...args),
    },
    leaveType: {
      findUnique: (...args: unknown[]) => mockLeaveTypeFindUnique(...args),
    },
    employee: {
      findUnique: (...args: unknown[]) => mockEmployeeFindUnique(...args),
    },
    leaveBalance: {
      findUnique: (...args: unknown[]) => mockLeaveBalanceFindUnique(...args),
      upsert: (...args: unknown[]) => mockLeaveBalanceUpsert(...args),
      updateMany: (...args: unknown[]) => mockLeaveBalanceUpdateMany(...args),
    },
    attendance: {
      upsert: (...args: unknown[]) => mockAttendanceUpsert(...args),
      deleteMany: (...args: unknown[]) => mockAttendanceDeleteMany(...args),
    },
    emailOutbox: {
      createMany: (...args: unknown[]) => mockEmailOutboxCreateMany(...args),
    },
    userRole: {
      findMany: (...args: unknown[]) => mockUserRoleFindMany(...args),
    },
  };
  prismaMock.$transaction = vi.fn(async (cb: unknown) =>
    typeof cb === "function" ? (cb as (tx: unknown) => unknown)(prismaMock) : Promise.all(cb as unknown[]),
  );

  return {
    prisma: prismaMock,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

import {
  submitLeaveRequest,
  approveLeaveRequest,
  rejectLeaveRequest,
  cancelLeaveRequest,
  overrideLeaveDecision,
} from "./leave.service";

describe("submitLeaveRequest - Gender Restriction Scenarios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHolidayFindMany.mockResolvedValue([]);
    mockLeaveRequestFindMany.mockResolvedValue([]);
  });

  it("menolak jika pegawai pria mencoba mengajukan cuti khusus wanita (misal: Cuti Melahirkan)", async () => {
    mockLeaveTypeFindUnique.mockResolvedValue({
      id: "lt-maternity",
      name: "Cuti Melahirkan",
      isActive: true,
      applicableGender: "FEMALE",
      requiresAttachment: false,
      defaultQuotaDays: 90,
    });

    // Pegawai pria
    mockEmployeeFindUnique.mockResolvedValue({
      gender: "MALE",
    });

    await expect(
      submitLeaveRequest(
        "emp-male-1",
        {
          leaveTypeId: "lt-maternity",
          startDate: "2026-11-02", // Monday
          endDate: "2026-11-06",   // Friday
          reason: "Permohonan melahirkan",
        },
        "user-1",
      ),
    ).rejects.toThrow("khusus diperuntukkan bagi pegawai perempuan (wanita)");
  });

  it("mengizinkan jika pegawai wanita mengajukan cuti khusus wanita (Cuti Melahirkan)", async () => {
    mockLeaveTypeFindUnique.mockResolvedValue({
      id: "lt-maternity",
      name: "Cuti Melahirkan",
      isActive: true,
      applicableGender: "FEMALE",
      requiresAttachment: false,
      defaultQuotaDays: 90,
    });

    // Pegawai wanita
    mockEmployeeFindUnique.mockResolvedValue({
      gender: "FEMALE",
    });

    mockLeaveBalanceFindUnique.mockResolvedValue({
      quotaDays: 90,
      usedDays: 0,
    });

    mockLeaveRequestCreate.mockResolvedValue({
      id: "lr-new-1",
      employeeId: "emp-female-1",
      leaveTypeId: "lt-maternity",
      days: 5,
      status: "PENDING",
    });

    const res = await submitLeaveRequest(
      "emp-female-1",
      {
        leaveTypeId: "lt-maternity",
        startDate: "2026-11-02",
        endDate: "2026-11-06",
        reason: "Cuti melahirkan anak pertama",
      },
      "user-2",
    );

    expect(res).toBeDefined();
    expect(res.id).toBe("lr-new-1");
  });

  it("menolak jika pegawai wanita mencoba mengajukan cuti khusus pria (misal: Cuti Istri Melahirkan)", async () => {
    mockLeaveTypeFindUnique.mockResolvedValue({
      id: "lt-paternity",
      name: "Cuti Istri Melahirkan",
      isActive: true,
      applicableGender: "MALE",
      requiresAttachment: false,
      defaultQuotaDays: 2,
    });

    mockEmployeeFindUnique.mockResolvedValue({
      gender: "FEMALE",
    });

    await expect(
      submitLeaveRequest(
        "emp-female-1",
        {
          leaveTypeId: "lt-paternity",
          startDate: "2026-11-02",
          endDate: "2026-11-03",
          reason: "Pendampingan istri",
        },
        "user-2",
      ),
    ).rejects.toThrow("khusus diperuntukkan bagi pegawai laki-laki (pria)");
  });

  it("menolak pembatalan cuti milik pegawai lain jika bukan pemilik dan bukan admin", async () => {
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-other-1",
      employeeId: "emp-owner",
      status: "PENDING",
      startDate: new Date("2026-11-10"),
      endDate: new Date("2026-11-11"),
    });

    await expect(
      cancelLeaveRequest("lr-other-1", "user-attacker", "Tes", {
        actorEmployeeId: "emp-attacker",
        allowAnyOwner: false,
      }),
    ).rejects.toThrow("tidak memiliki izin untuk membatalkan permohonan cuti pegawai lain");
  });
});

describe("Leave Service - Transactional EmailOutbox Integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHolidayFindMany.mockResolvedValue([]);
    mockLeaveRequestFindMany.mockResolvedValue([]);
    mockEmailOutboxCreateMany.mockResolvedValue({ count: 1 });
    mockUserRoleFindMany.mockResolvedValue([]);
  });

  it("submitLeaveRequest menulis EmailOutbox ke atasan langsung tanpa membocorkan alasan cuti", async () => {
    mockLeaveTypeFindUnique.mockResolvedValue({
      id: "lt-annual",
      name: "Cuti Tahunan",
      isActive: true,
      applicableGender: null,
      requiresAttachment: false,
      defaultQuotaDays: 12,
    });
    mockEmployeeFindUnique.mockResolvedValue({
      id: "emp-1",
      fullName: "Budi Santoso",
      gender: "MALE",
      userId: "user-budi",
      manager: {
        fullName: "Dian Manajer",
        workEmail: "dian@pspk.id",
        personalEmail: null,
        userId: "user-dian",
        user: { email: "dian@pspk.id", isActive: true },
      },
    });
    mockLeaveBalanceFindUnique.mockResolvedValue({ quotaDays: 12, usedDays: 2 });
    mockLeaveRequestCreate.mockResolvedValue({
      id: "lr-101",
      employeeId: "emp-1",
      leaveTypeId: "lt-annual",
      days: 2,
      status: "PENDING",
    });

    await submitLeaveRequest(
      "emp-1",
      {
        leaveTypeId: "lt-annual",
        startDate: "2026-11-02",
        endDate: "2026-11-03",
        reason: "RAHASIA_KONSULTASI_MEDIS_PRIBADI",
      },
      "user-budi",
    );

    expect(mockEmailOutboxCreateMany).toHaveBeenCalledTimes(1);
    const callArg = mockEmailOutboxCreateMany.mock.calls[0]?.[0];
    expect(callArg.skipDuplicates).toBe(true);
    expect(callArg.data).toHaveLength(1);
    expect(callArg.data[0]).toMatchObject({
      dedupeKey: "leave:lr-101:submitted:user-dian",
      module: "LEAVE",
      eventType: "LEAVE_SUBMITTED",
      entityType: "LeaveRequest",
      entityId: "lr-101",
      expectedStatus: "PENDING",
      recipientEmail: "dian@pspk.id",
      recipientName: "Dian Manajer",
    });
    expect(JSON.stringify(callArg.data[0])).not.toContain("RAHASIA_KONSULTASI_MEDIS_PRIBADI");
  });

  it("submitLeaveRequest fallback ke Admin HR aktif bila pegawai tidak memiliki atasan langsung", async () => {
    mockLeaveTypeFindUnique.mockResolvedValue({
      id: "lt-annual",
      name: "Cuti Tahunan",
      isActive: true,
      applicableGender: null,
      requiresAttachment: false,
      defaultQuotaDays: 12,
    });
    mockEmployeeFindUnique.mockResolvedValue({
      id: "emp-dir",
      fullName: "Rina Pimpinan",
      gender: "FEMALE",
      userId: "user-rina",
      manager: null,
    });
    mockLeaveBalanceFindUnique.mockResolvedValue({ quotaDays: 12, usedDays: 0 });
    mockLeaveRequestCreate.mockResolvedValue({
      id: "lr-102",
      employeeId: "emp-dir",
      leaveTypeId: "lt-annual",
      days: 1,
      status: "PENDING",
    });
    mockUserRoleFindMany.mockResolvedValue([
      {
        userId: "user-hr-1",
        user: {
          name: "Siti HR",
          email: "hr@pspk.id",
          employee: { fullName: "Siti HR", workEmail: "hr@pspk.id", personalEmail: null },
        },
      },
      {
        // Pemohon sendiri tidak boleh dikirimi email persetujuan
        userId: "user-rina",
        user: {
          name: "Rina Pimpinan",
          email: "rina@pspk.id",
          employee: { fullName: "Rina Pimpinan", workEmail: "rina@pspk.id", personalEmail: null },
        },
      },
    ]);

    await submitLeaveRequest(
      "emp-dir",
      {
        leaveTypeId: "lt-annual",
        startDate: "2026-11-02",
        endDate: "2026-11-02",
        reason: "Keperluan keluarga",
      },
      "user-rina",
    );

    const callArg = mockEmailOutboxCreateMany.mock.calls[0]?.[0];
    expect(callArg.data).toHaveLength(1);
    expect(callArg.data[0].recipientEmail).toBe("hr@pspk.id");
    expect(callArg.data[0].expectedStatus).toBe("PENDING");
  });

  it("approveLeaveRequest menulis EmailOutbox LEAVE_APPROVED ke pegawai pemohon", async () => {
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-201",
      employeeId: "emp-1",
      leaveTypeId: "lt-annual",
      startDate: new Date("2026-11-02"),
      endDate: new Date("2026-11-02"),
      days: 1,
      status: "PENDING",
      employee: {
        id: "emp-1",
        fullName: "Budi Santoso",
        managerId: "emp-mgr-1",
        userId: "user-budi",
        workEmail: "budi@pspk.id",
        personalEmail: null,
        user: { email: "budi@pspk.id", isActive: true },
      },
      leaveType: { name: "Cuti Tahunan", defaultQuotaDays: 12 },
    });
    mockLeaveRequestUpdateMany.mockResolvedValueOnce({ count: 1 });
    mockLeaveRequestFindUniqueOrThrow.mockResolvedValueOnce({
      id: "lr-201",
      days: 1,
      status: "APPROVED",
    });

    await approveLeaveRequest("lr-201", "user-mgr-1", "emp-mgr-1", "Disetujui");

    expect(mockEmailOutboxCreateMany).toHaveBeenCalledTimes(1);
    const row = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(row).toMatchObject({
      eventType: "LEAVE_APPROVED",
      entityId: "lr-201",
      expectedStatus: null,
      recipientEmail: "budi@pspk.id",
    });
  });

  it("rejectLeaveRequest menulis EmailOutbox LEAVE_REJECTED tanpa menyertakan catatan penolakan", async () => {
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-202",
      employeeId: "emp-1",
      status: "PENDING",
      employee: {
        id: "emp-1",
        fullName: "Budi Santoso",
        managerId: "emp-mgr-1",
        userId: "user-budi",
        workEmail: "budi@pspk.id",
        personalEmail: null,
        user: { email: "budi@pspk.id" },
      },
      leaveType: { name: "Cuti Tahunan" },
    });
    mockLeaveRequestUpdateMany.mockResolvedValueOnce({ count: 1 });
    mockLeaveRequestFindUniqueOrThrow.mockResolvedValueOnce({
      id: "lr-202",
      days: 2,
      status: "REJECTED",
    });

    await rejectLeaveRequest(
      "lr-202",
      "user-mgr-1",
      "emp-mgr-1",
      "CATATAN_INTERNAL_DEADLINE_PROYEK",
    );

    const row = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(row).toMatchObject({
      eventType: "LEAVE_REJECTED",
      entityId: "lr-202",
      recipientEmail: "budi@pspk.id",
    });
    expect(JSON.stringify(row)).not.toContain("CATATAN_INTERNAL_DEADLINE_PROYEK");
  });

  it("overrideLeaveDecision menulis EmailOutbox LEAVE_OVERRIDDEN tanpa alasan koreksi HR", async () => {
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-203",
      employeeId: "emp-1",
      leaveTypeId: "lt-annual",
      startDate: new Date("2026-11-02"),
      endDate: new Date("2026-11-02"),
      days: 1,
      status: "APPROVED",
      decisionNote: "Disetujui",
      approverId: "emp-mgr-1",
      employee: {
        id: "emp-1",
        fullName: "Budi Santoso",
        employeeNo: "PSPK-001",
        userId: "user-budi",
        workEmail: "budi@pspk.id",
        personalEmail: null,
        user: { email: "budi@pspk.id" },
      },
      leaveType: { name: "Cuti Tahunan", defaultQuotaDays: 12 },
    });
    mockLeaveRequestUpdateMany.mockResolvedValueOnce({ count: 1 });
    mockLeaveRequestFindUniqueOrThrow.mockResolvedValueOnce({
      id: "lr-203",
      days: 1,
      status: "CANCELLED",
      employee: { id: "emp-1", fullName: "Budi Santoso", employeeNo: "PSPK-001" },
    });

    await overrideLeaveDecision({
      leaveRequestId: "lr-203",
      targetStatus: "CANCELLED",
      overrideReason: "ALASAN_KOREKSI_RAHASIA_HR",
      adminUserId: "user-hr-1",
      adminEmail: "hr@pspk.id",
      adminEmployeeId: "emp-hr-1",
    });

    const row = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(row).toMatchObject({
      eventType: "LEAVE_OVERRIDDEN",
      entityId: "lr-203",
      recipientEmail: "budi@pspk.id",
    });
    expect(row.payload.summaryText).toContain("Dibatalkan");
    expect(JSON.stringify(row)).not.toContain("ALASAN_KOREKSI_RAHASIA_HR");
  });

  it("cancelLeaveRequest hanya menulis EmailOutbox ke atasan bila status sebelumnya APPROVED (bukan PENDING)", async () => {
    // 1. Batalkan cuti PENDING -> tidak kirim email baru
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-pending-1",
      employeeId: "emp-1",
      leaveTypeId: "lt-annual",
      startDate: new Date("2026-11-10"),
      endDate: new Date("2026-11-10"),
      days: 1,
      status: "PENDING",
      leaveType: { name: "Cuti Tahunan" },
      employee: {
        id: "emp-1",
        fullName: "Budi Santoso",
        userId: "user-budi",
        manager: {
          fullName: "Dian Manajer",
          workEmail: "dian@pspk.id",
          personalEmail: null,
          userId: "user-dian",
          user: { email: "dian@pspk.id", isActive: true },
        },
      },
    });
    mockLeaveRequestUpdateMany.mockResolvedValueOnce({ count: 1 });
    mockLeaveRequestFindUniqueOrThrow.mockResolvedValueOnce({
      id: "lr-pending-1",
      days: 1,
      status: "CANCELLED",
    });

    await cancelLeaveRequest("lr-pending-1", "user-budi", "Tidak jadi", {
      actorEmployeeId: "emp-1",
    });
    expect(mockEmailOutboxCreateMany).not.toHaveBeenCalled();

    // 2. Batalkan cuti APPROVED -> kirim email LEAVE_APPROVED_CANCELLED ke atasan
    mockLeaveRequestFindUnique.mockResolvedValueOnce({
      id: "lr-approved-1",
      employeeId: "emp-1",
      leaveTypeId: "lt-annual",
      startDate: new Date("2026-11-12"),
      endDate: new Date("2026-11-12"),
      days: 1,
      status: "APPROVED",
      leaveType: { name: "Cuti Tahunan" },
      employee: {
        id: "emp-1",
        fullName: "Budi Santoso",
        userId: "user-budi",
        manager: {
          fullName: "Dian Manajer",
          workEmail: "dian@pspk.id",
          personalEmail: null,
          userId: "user-dian",
          user: { email: "dian@pspk.id", isActive: true },
        },
      },
    });
    mockLeaveRequestUpdateMany.mockResolvedValueOnce({ count: 1 });
    mockLeaveRequestFindUniqueOrThrow.mockResolvedValueOnce({
      id: "lr-approved-1",
      days: 1,
      status: "CANCELLED",
    });

    await cancelLeaveRequest("lr-approved-1", "user-budi", "ALASAN_BATAL_PRIBADI", {
      actorEmployeeId: "emp-1",
    });
    expect(mockEmailOutboxCreateMany).toHaveBeenCalledTimes(1);
    const row = mockEmailOutboxCreateMany.mock.calls[0]?.[0]?.data?.[0];
    expect(row).toMatchObject({
      eventType: "LEAVE_APPROVED_CANCELLED",
      entityId: "lr-approved-1",
      recipientEmail: "dian@pspk.id",
    });
    expect(JSON.stringify(row)).not.toContain("ALASAN_BATAL_PRIBADI");
  });
});
