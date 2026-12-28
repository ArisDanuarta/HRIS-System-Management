import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  deleteEmployee,
  generateSecureTemporaryPassword,
  reactivateEmployee,
  updateEmployee,
} from "./employee.service";
import { prisma, writeAudit } from "@pspk/db";

const mockTx = {
  employee: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  employmentContract: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  employmentHistory: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  offboardingCase: {
    findFirst: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  session: {
    deleteMany: vi.fn(),
  },
  verification: {
    deleteMany: vi.fn(),
  },
  assetAssignment: {
    findMany: vi.fn(),
  },
  credential: {
    findMany: vi.fn(),
  },
  userRole: {
    findMany: vi.fn(),
  },
  notification: {
    create: vi.fn(),
    createMany: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
};

vi.mock("@pspk/db", () => {
  return {
    prisma: {
      employee: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
      employmentContract: {
        updateMany: vi.fn(),
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      user: {
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
    },
    writeAudit: vi.fn(),
    getTodayDateStringInTimeZone: vi.fn(() => "2026-12-21"),
    Religion: {},
    Citizenship: { WNI: "WNI", WNA: "WNA" },
    BloodType: {},
    AddressType: { KTP: "KTP", DOMICILE: "DOMICILE" },
    FamilyRelation: {},
    EducationLevel: {},
    Prisma: {},
  };
});

describe("employee.service.ts - Employee Lifecycle (Deactivate, Reactivate & Offboarding Guards)", () => {
  const actor = {
    id: "user-actor-1",
    email: "hr.admin@pspk.id",
    ip: "127.0.0.1",
    userAgent: "Vitest/Test",
    isHr: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.assetAssignment.findMany.mockResolvedValue([]);
    mockTx.credential.findMany.mockResolvedValue([]);
    mockTx.userRole.findMany.mockResolvedValue([]);
    mockTx.offboardingCase.findFirst.mockResolvedValue(null);
  });

  it("deleteEmployee mengubah status menjadi TERMINATED via mesin bersama, mengisi endDate, menutup kontrak & riwayat jabatan, dan mencabut sesi", async () => {
    const existingEmployee = {
      id: "emp-1",
      fullName: "Farhan Ramadhan",
      employeeNo: "PSPK-202610-007",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-1",
    };

    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(existingEmployee as never);
    mockTx.employee.findUnique.mockResolvedValueOnce(existingEmployee);
    mockTx.employee.update.mockResolvedValueOnce({
      ...existingEmployee,
      status: "TERMINATED",
      deletedAt: null,
    });

    const result = await deleteEmployee("emp-1", actor);
    const expectedToday = new Date("2026-12-21T00:00:00.000Z");

    expect(mockTx.offboardingCase.findFirst).toHaveBeenCalledTimes(1);
    expect(mockTx.employee.update).toHaveBeenCalledWith({
      where: { id: "emp-1" },
      data: {
        status: "TERMINATED",
        endDate: expectedToday,
        deletedAt: null,
      },
    });
    expect(mockTx.employmentContract.updateMany).toHaveBeenCalledWith({
      where: { employeeId: "emp-1", status: "ACTIVE" },
      data: {
        status: "TERMINATED",
        endDate: expectedToday,
      },
    });
    expect(mockTx.employmentHistory.updateMany).toHaveBeenCalledWith({
      where: { employeeId: "emp-1", endDate: null },
      data: {
        endDate: expectedToday,
      },
    });
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { isActive: false },
    });
    expect(mockTx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });

    expect(result.status).toBe("TERMINATED");
    expect(result.deletedAt).toBeNull();
  });

  it("deleteEmployee ditolak apabila pegawai sedang memiliki kasus offboarding aktif", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce({
      id: "emp-active-case",
      fullName: "Budi Santoso",
      employeeNo: "PSPK-2026-011",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-11",
    } as never);
    mockTx.offboardingCase.findFirst.mockResolvedValueOnce({ id: "case-123" });

    await expect(deleteEmployee("emp-active-case", actor)).rejects.toThrow(
      /Ada proses offboarding berjalan.*\/offboarding\/case-123/,
    );
    expect(mockTx.employee.update).not.toHaveBeenCalled();
  });

  it("reactivateEmployee harus mengembalikan status menjadi ACTIVE dan mengaktifkan akun pengguna", async () => {
    const terminatedEmployee = {
      id: "emp-1",
      fullName: "Farhan Ramadhan",
      employeeNo: "PSPK-202610-007",
      status: "TERMINATED",
      deletedAt: null,
      userId: "user-1",
      user: { id: "user-1", isActive: false },
    };

    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(terminatedEmployee as never);
    mockTx.employee.update.mockResolvedValueOnce({
      ...terminatedEmployee,
      status: "ACTIVE",
      deletedAt: null,
    });

    mockTx.employmentContract.findFirst.mockResolvedValueOnce({
      id: "contract-1",
      employeeId: "emp-1",
      type: "PERMANENT",
      status: "TERMINATED",
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-10-19"),
    });

    const result = await reactivateEmployee("emp-1", actor);

    expect(mockTx.employee.update).toHaveBeenCalledWith({
      where: { id: "emp-1" },
      data: {
        status: "ACTIVE",
        deletedAt: null,
      },
    });
    expect(mockTx.employmentContract.update).toHaveBeenCalledWith({
      where: { id: "contract-1" },
      data: {
        status: "ACTIVE",
        endDate: null,
      },
    });
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { isActive: true },
    });

    expect(result.status).toBe("ACTIVE");
    expect(result.deletedAt).toBeNull();
  });

  it("deleteEmployee mengirim notifikasi ke admin_it bila pegawai masih memegang aset atau kredensial aktif", async () => {
    const emp2 = {
      id: "emp-2",
      fullName: "Siti Rahma",
      employeeNo: "PSPK-202610-008",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-2",
    };
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(emp2 as never);
    mockTx.employee.findUnique.mockResolvedValueOnce(emp2);
    mockTx.employee.update.mockResolvedValueOnce({
      ...emp2,
      status: "TERMINATED",
      deletedAt: null,
    });
    mockTx.assetAssignment.findMany.mockResolvedValueOnce([
      { asset: { assetTag: "PSPK-IT-2026-0001", name: "MacBook Pro" } },
    ]);
    mockTx.credential.findMany.mockResolvedValueOnce([{ title: "AWS Console" }]);
    mockTx.userRole.findMany.mockResolvedValueOnce([{ userId: "admin-it-1" }]);

    await deleteEmployee("emp-2", actor);

    expect(mockTx.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: "admin-it-1",
          type: "ACTION_REQUIRED",
          message: expect.stringContaining("MacBook Pro"),
        }),
      ],
    });
  });

  it("updateEmployee menjaga aturan entri historis (menolak tanggal kosong/hari ini/masa depan & kasus aktif; mengizinkan tanggal lampau oleh HR)", async () => {
    const baseEmployee = {
      id: "emp-3",
      employeeNo: "PSPK-2026-009",
      fullName: "Dewi Lestari",
      workEmail: "dewi@pspk.id",
      personalEmail: "dewi@gmail.com",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-3",
      currentDepartmentId: "dept-1",
      currentPositionId: "pos-1",
      managerId: null,
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      timesheetEnabled: false,
      nikEnc: null,
      npwpEnc: null,
      bankAccountEnc: null,
      passportKitasEnc: null,
      bpjsKesNoEnc: null,
      bpjsTkNoEnc: null,
      contracts: [],
    };

    const basePayload = {
      id: "emp-3",
      fullName: "Dewi Lestari",
      employeeNo: "PSPK-2026-009",
      workEmail: "dewi@pspk.id",
      personalEmail: "dewi@gmail.com",
      joinDate: "2026-01-01",
      status: "ACTIVE" as const,
      currentDepartmentId: "dept-1",
      currentPositionId: "pos-1",
      employmentType: "PERMANENT" as const,
      wageType: "MONTHLY" as const,
      ptkpStatus: "TK_0" as const,
      taxMethod: "GROSS" as const,
      citizenship: "WNI" as const,
      createUserAccount: false,
      accountRole: "staff" as const,
    };

    // 1. Edit profil rutin ACTIVE -> ACTIVE: user.isActive tidak boleh disentuh
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    mockTx.user.findUnique.mockResolvedValueOnce({ id: "user-3", email: "dewi@pspk.id" });
    mockTx.employmentContract.findFirst.mockResolvedValueOnce({
      id: "ctr-3",
      startDate: new Date("2026-01-01"),
      notes: "",
      contractNo: null,
      documentKey: null,
    });
    mockTx.employee.update.mockResolvedValueOnce({ ...baseEmployee });

    await updateEmployee(basePayload as never, actor);
    expect(mockTx.user.update).not.toHaveBeenCalled();

    // 2. Transisi ACTIVE -> RESIGNED tanpa endDate ditolak
    vi.clearAllMocks();
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    await expect(
      updateEmployee({ ...basePayload, status: "RESIGNED", endDate: "" } as never, actor),
    ).rejects.toThrow(/wajib diisi/i);

    // 3. Transisi ACTIVE -> RESIGNED dengan tanggal hari ini ditolak
    vi.clearAllMocks();
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    await expect(
      updateEmployee({ ...basePayload, status: "RESIGNED", endDate: "2026-12-21" } as never, actor),
    ).rejects.toThrow(/menu Offboarding/i);

    // 4. Transisi ACTIVE -> RESIGNED oleh bukan HR ditolak
    vi.clearAllMocks();
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    await expect(
      updateEmployee(
        { ...basePayload, status: "RESIGNED", endDate: "2026-12-10" } as never,
        { ...actor, isHr: false },
      ),
    ).rejects.toThrow(/hanya dapat dilakukan oleh HR/i);

    // 5. Transisi ACTIVE -> RESIGNED dengan tanggal lampau namun ada kasus offboarding aktif ditolak
    vi.clearAllMocks();
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    mockTx.offboardingCase.findFirst.mockResolvedValueOnce({ id: "case-aktif-3" });
    await expect(
      updateEmployee({ ...basePayload, status: "RESIGNED", endDate: "2026-12-10" } as never, actor),
    ).rejects.toThrow(/Ada proses offboarding berjalan.*\/offboarding\/case-aktif-3/);

    // 6. Transisi ACTIVE -> RESIGNED oleh HR dengan tanggal lampau dan tanpa kasus aktif (Entri historis) berhasil
    vi.clearAllMocks();
    mockTx.assetAssignment.findMany.mockResolvedValue([]);
    mockTx.credential.findMany.mockResolvedValue([]);
    mockTx.userRole.findMany.mockResolvedValue([]);
    mockTx.offboardingCase.findFirst.mockResolvedValue(null);
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    mockTx.user.findUnique.mockResolvedValueOnce({ id: "user-3", email: "dewi@pspk.id" });
    mockTx.employmentContract.findFirst.mockResolvedValueOnce({
      id: "ctr-3",
      startDate: new Date("2026-01-01"),
      notes: "",
      contractNo: null,
      documentKey: null,
    });
    mockTx.employee.update.mockResolvedValue({ ...baseEmployee, status: "RESIGNED" });
    mockTx.employee.findUnique.mockResolvedValueOnce({ ...baseEmployee, status: "RESIGNED" });

    await updateEmployee(
      { ...basePayload, status: "RESIGNED", endDate: "2026-12-10" } as never,
      actor,
    );

    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-3" },
      data: { isActive: false },
    });
    expect(mockTx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-3" },
    });
    expect(mockTx.employmentHistory.updateMany).toHaveBeenCalledWith({
      where: { employeeId: "emp-3", endDate: null },
      data: { endDate: new Date("2026-12-10") },
    });
    expect(writeAudit).toHaveBeenCalledTimes(1);
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.objectContaining({
          endDate: "2026-12-10",
          contractOutcome: "TERMINATED",
          reasonLabel: "Entri historis",
        }),
      }),
      mockTx,
    );
  });

  it("generateSecureTemporaryPassword HRIS memakai CSPRNG tanpa Math.random", () => {
    const mathRandomSpy = vi.spyOn(Math, "random");
    const pwd = generateSecureTemporaryPassword();

    expect(pwd).toMatch(/^Pspk/);
    expect(pwd.length).toBe(13);
    const body = pwd.slice(4);
    expect(body).toMatch(/[A-Z]/);
    expect(body).toMatch(/[a-z]/);
    expect(body).toMatch(/[2-9]/);
    expect(body).toMatch(/[!@#$*&]/);
    expect(mathRandomSpy).not.toHaveBeenCalled();

    mathRandomSpy.mockRestore();
  });
});
