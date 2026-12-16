import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  deleteEmployee,
  generateSecureTemporaryPassword,
  reactivateEmployee,
  updateEmployee,
} from "./employee.service";
import { prisma } from "@pspk/db";

const mockTx = {
  employee: {
    update: vi.fn(),
  },
  employmentContract: {
    updateMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  session: {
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
    Religion: {},
    Citizenship: { WNI: "WNI", WNA: "WNA" },
    BloodType: {},
    AddressType: { KTP: "KTP", DOMICILE: "DOMICILE" },
    FamilyRelation: {},
    EducationLevel: {},
    Prisma: {},
  };
});

describe("employee.service.ts - Employee Lifecycle (Deactivate & Reactivate)", () => {
  const actor = {
    id: "user-actor-1",
    email: "hr.admin@pspk.id",
    ip: "127.0.0.1",
    userAgent: "Vitest/Test",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx.assetAssignment.findMany.mockResolvedValue([]);
    mockTx.credential.findMany.mockResolvedValue([]);
    mockTx.userRole.findMany.mockResolvedValue([]);
  });

  it("deleteEmployee harus mengubah status menjadi TERMINATED tanpa menghapus arsip (deletedAt tetap null)", async () => {
    const existingEmployee = {
      id: "emp-1",
      fullName: "Farhan Ramadhan",
      employeeNo: "PSPK-202610-007",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-1",
    };

    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(existingEmployee as never);
    mockTx.employee.update.mockResolvedValueOnce({
      ...existingEmployee,
      status: "TERMINATED",
      deletedAt: null,
    });

    const result = await deleteEmployee("emp-1", actor);

    // Verifikasi status menjadi TERMINATED dan deletedAt null
    expect(mockTx.employee.update).toHaveBeenCalledWith({
      where: { id: "emp-1" },
      data: {
        status: "TERMINATED",
        deletedAt: null,
      },
    });

    // Verifikasi kontrak aktif dihentikan
    expect(mockTx.employmentContract.updateMany).toHaveBeenCalledWith({
      where: { employeeId: "emp-1", status: "ACTIVE" },
      data: expect.objectContaining({
        status: "TERMINATED",
      }),
    });

    // Verifikasi akun user dinonaktifkan dan sesi aktif dicabut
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

    // Verifikasi status diubah menjadi ACTIVE
    expect(mockTx.employee.update).toHaveBeenCalledWith({
      where: { id: "emp-1" },
      data: {
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    // Verifikasi kontrak dipulihkan ke ACTIVE
    expect(mockTx.employmentContract.update).toHaveBeenCalledWith({
      where: { id: "contract-1" },
      data: {
        status: "ACTIVE",
        endDate: null,
      },
    });

    // Verifikasi akun user diaktifkan kembali
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { isActive: true },
    });

    expect(result.status).toBe("ACTIVE");
    expect(result.deletedAt).toBeNull();
  });

  it("deleteEmployee mengirim notifikasi ke admin_it bila pegawai masih memegang aset atau kredensial aktif", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce({
      id: "emp-2",
      fullName: "Siti Rahma",
      employeeNo: "PSPK-202610-008",
      status: "ACTIVE",
      deletedAt: null,
      userId: "user-2",
    } as never);
    mockTx.employee.update.mockResolvedValueOnce({
      id: "emp-2",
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

  it("updateEmployee tidak menimpa blokir user.isActive saat edit profil rutin, namun menonaktifkan & cabut sesi saat transisi ke RESIGNED", async () => {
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

    // 2. Transisi ACTIVE -> RESIGNED: user.isActive = false + cabut sesi
    vi.clearAllMocks();
    mockTx.assetAssignment.findMany.mockResolvedValue([]);
    mockTx.credential.findMany.mockResolvedValue([]);
    mockTx.userRole.findMany.mockResolvedValue([]);
    vi.mocked(prisma.employee.findUnique).mockResolvedValueOnce(baseEmployee as never);
    mockTx.user.findUnique.mockResolvedValueOnce({ id: "user-3", email: "dewi@pspk.id" });
    mockTx.employmentContract.findFirst.mockResolvedValueOnce({
      id: "ctr-3",
      startDate: new Date("2026-01-01"),
      notes: "",
      contractNo: null,
      documentKey: null,
    });
    mockTx.employee.update.mockResolvedValueOnce({ ...baseEmployee, status: "RESIGNED" });

    await updateEmployee({ ...basePayload, status: "RESIGNED" } as never, actor);
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-3" },
      data: { isActive: false },
    });
    expect(mockTx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-3" },
    });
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
