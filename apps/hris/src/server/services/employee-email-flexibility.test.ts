import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockWriteAudit,
  mockSendCredentialsEmail,
  mockGetSession,
  mockGetAuthContext,
  mockAssertCan,
  mockEmpFindUnique,
  mockEmpFindFirst,
  mockRoleFindUnique,
  mockDeptFindMany,
  mockEmpTypeFindMany,
  mockTransaction,
  mockTx,
} = vi.hoisted(() => {
  const tx = {
    employee: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    account: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    role: {
      findUnique: vi.fn(),
    },
    userRole: {
      create: vi.fn(),
      upsert: vi.fn(),
    },
    department: {
      create: vi.fn(),
    },
    position: {
      create: vi.fn(),
    },
    employmentContract: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    employmentHistory: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    salaryComponent: {
      findMany: vi.fn(),
    },
    employeeSalaryComponent: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    employeeDocument: {
      findFirst: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    notification: {
      create: vi.fn(),
    },
  };

  return {
    mockWriteAudit: vi.fn(async () => {}),
    mockSendCredentialsEmail: vi.fn(async () => ({
      success: true,
      simulated: false,
      message: "Terkirim",
    })),
    mockGetSession: vi.fn(),
    mockGetAuthContext: vi.fn(),
    mockAssertCan: vi.fn(),
    mockEmpFindUnique: vi.fn(),
    mockEmpFindFirst: vi.fn(),
    mockRoleFindUnique: vi.fn(),
    mockDeptFindMany: vi.fn(),
    mockEmpTypeFindMany: vi.fn(),
    mockTransaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    mockTx: tx,
  };
});

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: {
      findUnique: mockEmpFindUnique,
      findFirst: mockEmpFindFirst,
    },
    role: {
      findUnique: mockRoleFindUnique,
    },
    department: {
      findMany: mockDeptFindMany,
    },
    employmentTypeMaster: {
      findMany: mockEmpTypeFindMany,
    },
    $transaction: mockTransaction,
  },
  writeAudit: mockWriteAudit,
  Religion: {},
  Citizenship: { WNI: "WNI", WNA: "WNA" },
  BloodType: {},
  AddressType: { KTP: "KTP", DOMICILE: "DOMICILE" },
  FamilyRelation: {},
  EducationLevel: {},
  Prisma: {},
}));

vi.mock("@pspk/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pspk/shared")>();
  return {
    ...actual,
    encryptField: vi.fn((v: string) => `enc:${v}`),
    decryptField: vi.fn((v: string) => v),
    extractClientIp: vi.fn(() => "127.0.0.1"),
  };
});

vi.mock("@pspk/auth", () => ({
  hashPassword: vi.fn(async () => "hashed-pwd"),
  getSession: mockGetSession,
  getAuthContext: mockGetAuthContext,
}));

vi.mock("@pspk/rbac", () => ({
  assertCan: mockAssertCan,
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    getBuffer: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(async () => {}),
  }),
}));

vi.mock("./email.service", () => ({
  sendEmployeeCredentialsEmail: mockSendCredentialsEmail,
}));

import { createEmployee, updateEmployee } from "./employee.service";
import { createEmployeeLoginAccountAction } from "../actions/user-role.actions";
import { importEmployeesBatchAction } from "../actions/employee.actions";
import type { CreateEmployeeInput, UpdateEmployeeInput } from "../schemas/employee.schema";

const ACTOR = { id: "user-hr", email: "hr@pspk.id", ip: "127.0.0.1", userAgent: "vitest" };

function buildCreateInput(overrides?: Partial<CreateEmployeeInput>): CreateEmployeeInput {
  return {
    fullName: "Nadia Kontrak",
    workEmail: "",
    personalEmail: "kontrak@gmail.com",
    employeeNo: "PSPK-2026-201",
    currentDepartmentId: "dept-1",
    currentPositionId: "pos-1",
    joinDate: "2026-12-01",
    status: "ACTIVE",
    employmentType: "FIXED_TERM",
    wageType: "MONTHLY",
    contractStartDate: "2026-12-01",
    baseSalary: 7000000,
    ptkpStatus: "TK_0",
    taxMethod: "GROSS",
    familyMembers: [],
    educations: [],
    trainings: [],
    workExperiences: [],
    createUserAccount: true,
    accountRole: "staff",
    ...overrides,
  } as CreateEmployeeInput;
}

function buildUpdateInput(overrides?: Partial<UpdateEmployeeInput>): UpdateEmployeeInput {
  return {
    id: "emp-1",
    fullName: "Aris Danuarta",
    workEmail: "",
    personalEmail: "aris@gmail.com",
    employeeNo: "PSPK-2026-001",
    currentDepartmentId: "dept-1",
    currentPositionId: "pos-1",
    joinDate: "2026-01-01",
    status: "ACTIVE",
    employmentType: "PERMANENT",
    wageType: "MONTHLY",
    contractStartDate: "2026-01-01",
    baseSalary: 10000000,
    ptkpStatus: "TK_0",
    taxMethod: "GROSS",
    familyMembers: [],
    educations: [],
    trainings: [],
    workExperiences: [],
    ...overrides,
  } as UpdateEmployeeInput;
}

describe("Fleksibilitas Email Pegawai, Handover Akun, & Impor", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockEmpFindUnique.mockResolvedValue(null);
    mockEmpFindFirst.mockResolvedValue(null);
    mockGetSession.mockResolvedValue({ user: { id: "user-hr", email: "hr@pspk.id" } });
    mockGetAuthContext.mockResolvedValue({
      userId: "user-hr",
      roles: ["admin_hr"],
      permissions: new Set(["hris.employee.write:all", "hris.employee.import:all"]),
    });

    mockTx.user.findUnique.mockResolvedValue(null);
    mockTx.user.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "user-new-1",
      ...data,
    }));
    mockTx.user.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "user-updated-1",
      ...data,
    }));
    mockTx.role.findUnique.mockResolvedValue({ id: "role-staff", key: "staff", name: "Karyawan (Staff)" });
    mockRoleFindUnique.mockResolvedValue({ id: "role-staff", key: "staff", name: "Karyawan (Staff)" });
    mockTx.account.findFirst.mockResolvedValue(null);
    mockTx.employee.findFirst.mockResolvedValue(null);
    mockTx.employee.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "emp-new-1",
      ...data,
    }));
    mockTx.employee.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: "emp-1",
      ...data,
    }));
    mockTx.employmentContract.create.mockResolvedValue({ id: "ctr-1", type: "FIXED_TERM" });
    mockTx.employmentContract.findFirst.mockResolvedValue({
      id: "ctr-1",
      startDate: new Date("2026-01-01"),
      status: "ACTIVE",
      notes: "",
    });
    mockTx.employmentContract.update.mockResolvedValue({ id: "ctr-1" });
    mockTx.salaryComponent.findMany.mockResolvedValue([]);
  });

  describe("createEmployee", () => {
    it("menyimpan workEmail: null, membuat core.users dengan personalEmail, dan mengirim kredensial ke personalEmail", async () => {
      const res = await createEmployee(buildCreateInput(), ACTOR);

      expect(mockTx.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: "kontrak@gmail.com",
          name: "Nadia Kontrak",
        }),
      });
      expect(mockTx.employee.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workEmail: null,
          personalEmail: "kontrak@gmail.com",
          userId: "user-new-1",
        }),
      });
      expect(mockSendCredentialsEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "kontrak@gmail.com",
          workEmail: "kontrak@gmail.com",
        }),
      );
      expect(res.credentials?.workEmail).toBe("kontrak@gmail.com");
    });

    it("mengizinkan pembuatan dua pegawai berturut-turut tanpa workEmail sebagai null tanpa pengecekan unik workEmail", async () => {
      await createEmployee(buildCreateInput({ employeeNo: "PSPK-2026-201", personalEmail: "satu@gmail.com" }), ACTOR);
      await createEmployee(buildCreateInput({ employeeNo: "PSPK-2026-202", personalEmail: "dua@gmail.com" }), ACTOR);

      const workEmailQueries = mockEmpFindUnique.mock.calls.filter(
        ([arg]) => arg?.where && "workEmail" in arg.where,
      );
      expect(workEmailQueries).toHaveLength(0);
      expect(mockTx.employee.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ data: expect.objectContaining({ workEmail: null }) }),
      );
      expect(mockTx.employee.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ data: expect.objectContaining({ workEmail: null }) }),
      );
    });

    it("menolak createUserAccount jika loginEmail sudah terhubung dengan pegawai aktif lain", async () => {
      mockTx.user.findUnique.mockResolvedValueOnce({
        id: "user-existing",
        email: "kontrak@gmail.com",
        employee: { id: "emp-other", fullName: "Pegawai Lain", deletedAt: null },
      });

      await expect(createEmployee(buildCreateInput(), ACTOR)).rejects.toThrow(
        /Pegawai Lain|sudah terhubung/i,
      );
      expect(mockTx.user.update).not.toHaveBeenCalled();
    });
  });

  describe("updateEmployee (handover & sinkronisasi email login)", () => {
    it("melakukan handover: saat workEmail dilepas ke kosong, tx.user.email otomatis beralih ke personalEmail dan tercatat di audit log", async () => {
      mockEmpFindUnique.mockResolvedValueOnce({
        id: "emp-1",
        deletedAt: null,
        employeeNo: "PSPK-2026-001",
        fullName: "Aris Danuarta",
        workEmail: "it@pspk.id",
        personalEmail: "aris@gmail.com",
        userId: "user-aris",
        currentDepartmentId: "dept-1",
        currentPositionId: "pos-1",
        managerId: null,
        status: "ACTIVE",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
      });

      mockTx.user.findUnique
        .mockResolvedValueOnce({ id: "user-aris", email: "it@pspk.id" })
        .mockResolvedValueOnce(null);

      await updateEmployee(
        buildUpdateInput({ id: "emp-1", workEmail: "", personalEmail: "aris@gmail.com" }),
        ACTOR,
      );

      expect(mockTx.employee.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "emp-1" },
          data: expect.objectContaining({
            workEmail: null,
            personalEmail: "aris@gmail.com",
          }),
        }),
      );
      expect(mockTx.user.update).toHaveBeenCalledWith({
        where: { id: "user-aris" },
        data: { email: "aris@gmail.com" },
      });
      expect(mockWriteAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          before: expect.objectContaining({ loginEmail: "it@pspk.id" }),
          after: expect.objectContaining({ loginEmail: "aris@gmail.com" }),
        }),
        mockTx,
      );
    });

    it("sinkronisasi maju: saat pegawai kontrak mendapat @pspk.id baru, tx.user.email otomatis beralih ke @pspk.id", async () => {
      mockEmpFindUnique.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => {
        if (where.id === "emp-2") {
          return {
            id: "emp-2",
            deletedAt: null,
            employeeNo: "PSPK-2026-202",
            fullName: "Staf Kontrak",
            workEmail: null,
            personalEmail: "kontrak@gmail.com",
            userId: "user-kontrak",
            currentDepartmentId: "dept-1",
            currentPositionId: "pos-1",
            managerId: null,
            status: "ACTIVE",
            ptkpStatus: "TK_0",
            taxMethod: "GROSS",
            contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
          };
        }
        return null;
      });

      mockTx.user.findUnique
        .mockResolvedValueOnce({ id: "user-kontrak", email: "kontrak@gmail.com" })
        .mockResolvedValueOnce(null);

      await updateEmployee(
        buildUpdateInput({
          id: "emp-2",
          fullName: "Staf Kontrak",
          workEmail: "kontrak.baru@pspk.id",
          personalEmail: "kontrak@gmail.com",
        }),
        ACTOR,
      );

      expect(mockTx.employee.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "emp-2" },
          data: expect.objectContaining({
            workEmail: "kontrak.baru@pspk.id",
            personalEmail: "kontrak@gmail.com",
          }),
        }),
      );
      expect(mockTx.user.update).toHaveBeenCalledWith({
        where: { id: "user-kontrak" },
        data: { email: "kontrak.baru@pspk.id" },
      });
      expect(mockWriteAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          before: expect.objectContaining({ loginEmail: "kontrak@gmail.com" }),
          after: expect.objectContaining({ loginEmail: "kontrak.baru@pspk.id" }),
        }),
        mockTx,
      );
    });

    it("menolak pelepasan @pspk.id jika akun login aktif tetapi personalEmail kosong", async () => {
      mockEmpFindUnique.mockResolvedValueOnce({
        id: "emp-1",
        deletedAt: null,
        employeeNo: "PSPK-2026-001",
        fullName: "Aris Danuarta",
        workEmail: "it@pspk.id",
        personalEmail: null,
        userId: "user-aris",
        currentDepartmentId: "dept-1",
        currentPositionId: "pos-1",
        managerId: null,
        status: "ACTIVE",
        contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
      });

      await expect(
        updateEmployee(buildUpdateInput({ id: "emp-1", workEmail: "", personalEmail: "" }), ACTOR),
      ).rejects.toThrow("Pegawai ini memiliki akun login aktif; isi Email Pribadi sebelum melepaskan Email @pspk.id.");
    });

    it("menolak handover jika nextLoginEmail sudah dipakai oleh user lain di core.users", async () => {
      mockEmpFindUnique.mockResolvedValueOnce({
        id: "emp-1",
        deletedAt: null,
        employeeNo: "PSPK-2026-001",
        fullName: "Aris Danuarta",
        workEmail: "it@pspk.id",
        personalEmail: "aris@gmail.com",
        userId: "user-aris",
        currentDepartmentId: "dept-1",
        currentPositionId: "pos-1",
        managerId: null,
        status: "ACTIVE",
        contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
      });

      mockTx.user.findUnique
        .mockResolvedValueOnce({ id: "user-aris", email: "it@pspk.id" })
        .mockResolvedValueOnce({ id: "user-lain", email: "aris@gmail.com" });

      await expect(
        updateEmployee(
          buildUpdateInput({ id: "emp-1", workEmail: "", personalEmail: "aris@gmail.com" }),
          ACTOR,
        ),
      ).rejects.toThrow(/digunakan/i);
    });
  });

  describe("createEmployeeLoginAccountAction", () => {
    it("membuat akun memakai personalEmail ketika pegawai belum memiliki workEmail", async () => {
      mockEmpFindUnique.mockResolvedValueOnce({
        id: "emp-kontrak",
        deletedAt: null,
        fullName: "Rani Kontrak",
        workEmail: null,
        personalEmail: "rani.kontrak@gmail.com",
        userId: null,
        user: null,
      });

      const res = await createEmployeeLoginAccountAction({
        employeeId: "emp-kontrak",
        roleKey: "staff",
      });

      expect(res.ok).toBe(true);
      expect(mockTx.user.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          email: "rani.kontrak@gmail.com",
        }),
      });
      expect(mockSendCredentialsEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: "rani.kontrak@gmail.com",
          workEmail: "rani.kontrak@gmail.com",
        }),
      );
      if (res.ok) {
        expect(res.credentials.workEmail).toBe("rani.kontrak@gmail.com");
      }
    });

    it("mengembalikan pesan error jika workEmail dan personalEmail sama-sama kosong", async () => {
      mockEmpFindUnique.mockResolvedValueOnce({
        id: "emp-no-email",
        deletedAt: null,
        fullName: "Tanpa Email",
        workEmail: null,
        personalEmail: null,
        userId: null,
        user: null,
      });

      const res = await createEmployeeLoginAccountAction({
        employeeId: "emp-no-email",
        roleKey: "staff",
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toMatch(/Email Pribadi/i);
      }
    });
  });

  describe("importEmployeesBatchAction", () => {
    beforeEach(() => {
      mockDeptFindMany.mockResolvedValue([
        {
          id: "dept-1",
          name: "Divisi Riset",
          positions: [{ id: "pos-1", title: "Peneliti" }],
        },
      ]);
      mockEmpTypeFindMany.mockResolvedValue([]);
    });

    it("menerima baris impor tanpa workEmail selama personalEmail valid dan tidak mencari duplikasi workEmail kosong", async () => {
      const res = await importEmployeesBatchAction([
        {
          fullName: "Staf Proyek Satu",
          employeeNo: "PSPK-2026-301",
          workEmail: "",
          personalEmail: "ProyekSatu@Gmail.com",
          departmentName: "Divisi Riset",
          positionTitle: "Peneliti",
          joinDate: "2026-12-01",
        },
      ]);

      expect(res.ok).toBe(true);
      if (res.ok && res.data) {
        expect(res.data.importedCount).toBe(1);
        expect(res.data.failedRows).toHaveLength(0);
      }
      expect(mockTx.employee.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [{ employeeNo: "PSPK-2026-301" }],
        },
      });
      expect(mockTx.employee.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workEmail: null,
          personalEmail: "proyeksatu@gmail.com",
        }),
      });
    });

    it("menolak baris impor jika workEmail dan personalEmail sama-sama kosong atau personalEmail memakai @pspk.id", async () => {
      const res = await importEmployeesBatchAction([
        {
          fullName: "Kosong Semua",
          employeeNo: "PSPK-2026-302",
          workEmail: "",
          personalEmail: "",
          departmentName: "Divisi Riset",
          positionTitle: "Peneliti",
          joinDate: "2026-12-01",
        },
        {
          fullName: "Personal Pakai PSPK",
          employeeNo: "PSPK-2026-303",
          workEmail: "",
          personalEmail: "bukanpribadi@pspk.id",
          departmentName: "Divisi Riset",
          positionTitle: "Peneliti",
          joinDate: "2026-12-01",
        },
      ]);

      expect(res.ok).toBe(true);
      if (res.ok && res.data) {
        expect(res.data.importedCount).toBe(0);
        expect(res.data.failedRows).toHaveLength(2);
      }
      expect(mockTx.employee.create).not.toHaveBeenCalled();
    });
  });
});
