import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockEmpFindUnique,
  mockEmpCreate,
  mockEmpUpdate,
  mockContractCreate,
  mockContractUpdate,
  mockEmpHistoryCreate,
  mockEmpHistoryFindFirst,
  mockSalaryCompFindMany,
  mockEmpSalaryCompFindMany,
  mockEmpSalaryCompCreate,
  mockEmpSalaryCompUpdate,
  mockEmpSalaryCompDelete,
  mockTransaction,
} = vi.hoisted(() => ({
  mockEmpFindUnique: vi.fn(),
  mockEmpCreate: vi.fn(),
  mockEmpUpdate: vi.fn(),
  mockContractCreate: vi.fn(),
  mockContractUpdate: vi.fn(),
  mockEmpHistoryCreate: vi.fn(),
  mockEmpHistoryFindFirst: vi.fn(),
  mockSalaryCompFindMany: vi.fn(),
  mockEmpSalaryCompFindMany: vi.fn(),
  mockEmpSalaryCompCreate: vi.fn(),
  mockEmpSalaryCompUpdate: vi.fn(),
  mockEmpSalaryCompDelete: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findUnique: mockEmpFindUnique },
    $transaction: mockTransaction,
  },
  writeAudit: vi.fn(async () => {}),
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
  };
});

vi.mock("@pspk/auth", () => ({
  hashPassword: vi.fn(async () => "hashed-pwd"),
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    getBuffer: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(async () => {}),
  }),
}));

vi.mock("./email.service", () => ({
  sendEmployeeCredentialsEmail: vi.fn(async () => ({
    success: true,
    simulated: true,
    message: "ok",
  })),
}));

import { createEmployee, updateEmployee } from "./employee.service";
import { createEmployeeSchema, updateEmployeeSchema } from "../schemas/employee.schema";

const ACTOR = { id: "user-hr", email: "hr@pspk.id" };

function buildCreatePayload(overrides?: Record<string, unknown>) {
  return {
    fullName: "Andi Pratama",
    workEmail: "andi@pspk.id",
    personalEmail: "andi@gmail.com",
    employeeNo: "PSPK-2026-101",
    currentDepartmentId: "dept-1",
    currentPositionId: "pos-1",
    joinDate: "2026-12-01",
    status: "ACTIVE" as const,
    employmentType: "PERMANENT" as const,
    wageType: "MONTHLY" as const,
    contractStartDate: "2026-12-01",
    baseSalary: 8000000,
    ptkpStatus: "TK_0" as const,
    taxMethod: "GROSS" as const,
    createUserAccount: false,
    gradeOverrideId: "grade-2",
    dynamicSalaryComponents: [
      {
        componentId: "comp-daily",
        valueType: "AMOUNT" as const,
        amount: 500000,
        effectiveFrom: "2026-12-01",
        effectiveTo: null,
        note: "Tunjangan makan & transport harian",
      },
      {
        componentId: "comp-coop",
        valueType: "AMOUNT" as const,
        amount: 150000,
        effectiveFrom: "2026-12-01",
        effectiveTo: "2026-12-31",
        note: "Cicilan koperasi Desember",
      },
    ],
    ...overrides,
  };
}

describe("Sinkronisasi Komponen Gaji Dinamis & Grade pada createEmployee / updateEmployee", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEmpFindUnique.mockResolvedValue(null);
    mockSalaryCompFindMany.mockResolvedValue([
      { id: "comp-daily", code: "ALW_DAILY" },
      { id: "comp-coop", code: "DED_KOPERASI" },
    ]);
    mockEmpCreate.mockResolvedValue({
      id: "emp-new",
      employeeNo: "PSPK-2026-101",
      fullName: "Andi Pratama",
      workEmail: "andi@pspk.id",
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      gradeOverrideId: "grade-2",
    });
    mockEmpUpdate.mockResolvedValue({
      id: "emp-1",
      employeeNo: "PSPK-2026-101",
      fullName: "Andi Pratama",
      workEmail: "andi@pspk.id",
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      gradeOverrideId: "grade-2",
    });
    mockContractCreate.mockResolvedValue({ id: "ctr-1" });
    mockContractUpdate.mockResolvedValue({ id: "ctr-1" });
    mockEmpHistoryCreate.mockResolvedValue({ id: "hist-1" });
    mockEmpHistoryFindFirst.mockResolvedValue(null);

    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        employee: {
          create: mockEmpCreate,
          update: mockEmpUpdate,
        },
        employmentContract: {
          create: mockContractCreate,
          update: mockContractUpdate,
          findFirst: vi.fn().mockResolvedValue({
            id: "ctr-1",
            type: "PERMANENT",
            startDate: new Date("2026-01-01"),
            documentKey: null,
            notes: null,
            status: "ACTIVE",
          }),
        },
        salaryComponent: {
          findMany: mockSalaryCompFindMany,
        },
        employeeSalaryComponent: {
          findMany: mockEmpSalaryCompFindMany,
          create: mockEmpSalaryCompCreate,
          update: mockEmpSalaryCompUpdate,
          delete: mockEmpSalaryCompDelete,
        },
        employmentHistory: {
          create: mockEmpHistoryCreate,
          findFirst: mockEmpHistoryFindFirst,
          update: vi.fn(),
        },
        employeeAddress: { upsert: vi.fn() },
        employeeFamilyMember: { deleteMany: vi.fn(), createMany: vi.fn() },
        employeeEducation: { deleteMany: vi.fn(), createMany: vi.fn() },
        employeeTraining: { deleteMany: vi.fn(), createMany: vi.fn() },
        employeeWorkExperience: { deleteMany: vi.fn(), createMany: vi.fn() },
        employeeDocument: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
        notification: { create: vi.fn() },
      }),
    );
  });

  it("createEmployeeSchema dan createEmployee menyimpan gradeOverrideId serta komponen dinamis dengan note & tanggal", async () => {
    const parsed = createEmployeeSchema.parse(buildCreatePayload());
    await createEmployee(parsed, ACTOR);

    expect(mockEmpCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          gradeOverrideId: "grade-2",
        }),
      }),
    );

    expect(mockEmpSalaryCompCreate).toHaveBeenCalledTimes(2);
    expect(mockEmpSalaryCompCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        employeeId: "emp-new",
        componentId: "comp-daily",
        valueType: "AMOUNT",
        amount: 500000,
        note: "Tunjangan makan & transport harian",
      }),
    });
  });

  it("updateEmployee dengan syncSalaryComponents=false tidak menghapus atau menimpa komponen gaji existing", async () => {
    mockEmpFindUnique.mockResolvedValue({
      id: "emp-1",
      deletedAt: null,
      workEmail: "andi@pspk.id",
      employeeNo: "PSPK-2026-101",
      fullName: "Andi Pratama",
      currentDepartmentId: "dept-1",
      currentPositionId: "pos-1",
      managerId: null,
      gradeOverrideId: "grade-1",
      status: "ACTIVE",
      contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
    });

    const parsed = updateEmployeeSchema.parse(
      buildCreatePayload({
        id: "emp-1",
        syncSalaryComponents: false,
      }),
    );
    await updateEmployee(parsed, ACTOR);

    expect(mockEmpSalaryCompCreate).not.toHaveBeenCalled();
    expect(mockEmpSalaryCompUpdate).not.toHaveBeenCalled();
    expect(mockEmpSalaryCompDelete).not.toHaveBeenCalled();
  });

  it("updateEmployee dengan syncSalaryComponents=true menyinkronkan tambah, ubah, dan hapus komponen dinamis", async () => {
    mockEmpFindUnique.mockResolvedValue({
      id: "emp-1",
      deletedAt: null,
      workEmail: "andi@pspk.id",
      employeeNo: "PSPK-2026-101",
      fullName: "Andi Pratama",
      currentDepartmentId: "dept-1",
      currentPositionId: "pos-1",
      managerId: null,
      gradeOverrideId: "grade-1",
      status: "ACTIVE",
      contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
    });
    mockEmpSalaryCompFindMany.mockResolvedValue([
      { id: "esc-keep", componentId: "comp-daily" },
      { id: "esc-old", componentId: "comp-removed" },
    ]);

    const parsed = updateEmployeeSchema.parse(
      buildCreatePayload({
        id: "emp-1",
        syncSalaryComponents: true,
        dynamicSalaryComponents: [
          {
            id: "esc-keep",
            componentId: "comp-daily",
            valueType: "AMOUNT",
            amount: 650000,
            effectiveFrom: "2026-12-01",
            effectiveTo: null,
            note: "Dinaikkan per Desember",
          },
          {
            componentId: "comp-coop",
            valueType: "AMOUNT",
            amount: 150000,
            effectiveFrom: "2026-12-01",
            effectiveTo: "2026-12-31",
            note: "Cicilan baru",
          },
        ],
      }),
    );
    await updateEmployee(parsed, ACTOR);

    expect(mockEmpSalaryCompUpdate).toHaveBeenCalledWith({
      where: { id: "esc-keep" },
      data: expect.objectContaining({
        amount: 650000,
        note: "Dinaikkan per Desember",
      }),
    });
    expect(mockEmpSalaryCompCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        employeeId: "emp-1",
        componentId: "comp-coop",
        amount: 150000,
      }),
    });
    expect(mockEmpSalaryCompDelete).toHaveBeenCalledWith({
      where: { id: "esc-old" },
    });
  });

  it("updateEmployee mempertahankan override nominal 0 (tidak menghapus baris penyesuaian khusus)", async () => {
    mockEmpFindUnique.mockResolvedValue({
      id: "emp-1",
      deletedAt: null,
      workEmail: "andi@pspk.id",
      employeeNo: "PSPK-2026-101",
      fullName: "Andi Pratama",
      currentDepartmentId: "dept-1",
      currentPositionId: "pos-1",
      managerId: null,
      gradeOverrideId: "grade-1",
      status: "ACTIVE",
      contracts: [{ id: "ctr-1", startDate: new Date("2026-01-01"), status: "ACTIVE" }],
    });
    mockEmpSalaryCompFindMany.mockResolvedValue([
      { id: "esc-zero", componentId: "comp-daily" },
    ]);

    const parsed = updateEmployeeSchema.parse(
      buildCreatePayload({
        id: "emp-1",
        syncSalaryComponents: true,
        dynamicSalaryComponents: [
          {
            id: "esc-zero",
            componentId: "comp-daily",
            valueType: "AMOUNT",
            amount: 0,
            effectiveFrom: "2026-12-01",
            effectiveTo: null,
            note: "Dikecualikan dari template",
          },
        ],
      }),
    );
    await updateEmployee(parsed, ACTOR);

    expect(mockEmpSalaryCompUpdate).toHaveBeenCalledWith({
      where: { id: "esc-zero" },
      data: expect.objectContaining({
        amount: 0,
        note: "Dikecualikan dari template",
      }),
    });
    expect(mockEmpSalaryCompDelete).not.toHaveBeenCalled();
  });
});
