import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveStatutorySourceUrl } from "@pspk/shared";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const mockGetPayrollDb = vi.fn();
vi.mock("@/server/queries/payroll-settings.queries", () => ({
  getPayrollDb: (...args: unknown[]) => mockGetPayrollDb(...args),
}));

vi.mock("@/lib/payroll-export", () => ({
  generatePayrollExcelExport: vi.fn(async () => ({
    fileName: "payroll.xlsx",
    base64: "AAAA",
  })),
}));

vi.mock("../services/payroll.service", () => ({
  calculatePeriodPayroll: vi.fn(),
  approvePeriodPayroll: vi.fn(),
  publishPeriodPayroll: vi.fn(),
  lockPeriodPayroll: vi.fn(),
  revertPayrollPeriod: vi.fn(),
  generatePayrollBankExport: vi.fn(),
  updatePayslipTimesheet: vi.fn(),
}));

const mockGetSession = vi.fn();
const mockGetUserProfile = vi.fn();
const mockGetAuthContext = vi.fn();
vi.mock("@pspk/auth", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
  getUserProfile: (...args: unknown[]) => mockGetUserProfile(...args),
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
}));

const mockFindFirst = vi.fn();
const mockFindMany = vi.fn();
const mockFindUnique = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockWriteAudit = vi.fn();
const mockPayrollSettingFindFirst = vi.fn();
const mockPayrollSettingUpdate = vi.fn();
const mockSalaryComponentFindFirst = vi.fn();
const mockSalaryComponentCreate = vi.fn();
const mockPayrollPeriodFindUnique = vi.fn();
const mockEmpSalaryCompFindFirst = vi.fn();
const mockEmpSalaryCompFindMany = vi.fn();
const mockEmpSalaryCompCreate = vi.fn();
const mockEmpSalaryCompUpdate = vi.fn();
const mockEmpSalaryCompDelete = vi.fn();

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  const prismaObj = {
    statutoryRate: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
      findMany: (...args: unknown[]) => mockFindMany(...args),
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      create: (...args: unknown[]) => mockCreate(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
      delete: (...args: unknown[]) => mockDelete(...args),
    },
    salaryComponent: {
      findFirst: (...args: unknown[]) => mockSalaryComponentFindFirst(...args),
      findUnique: vi.fn().mockResolvedValue(null),
      create: (...args: unknown[]) => mockSalaryComponentCreate(...args),
    },
    payrollPeriod: {
      findUnique: (...args: unknown[]) => mockPayrollPeriodFindUnique(...args),
    },
    employeeSalaryComponent: {
      findFirst: (...args: unknown[]) => mockEmpSalaryCompFindFirst(...args),
      findMany: (...args: unknown[]) => mockEmpSalaryCompFindMany(...args),
      create: (...args: unknown[]) => mockEmpSalaryCompCreate(...args),
      update: (...args: unknown[]) => mockEmpSalaryCompUpdate(...args),
      delete: (...args: unknown[]) => mockEmpSalaryCompDelete(...args),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaObj)),
  };
  return {
    ...actual,
    prisma: prismaObj,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

import {
  updatePayrollSettingsAction,
  createStatutoryRateAction,
  updateStatutoryRateAction,
  deleteStatutoryRateAction,
  previewStatutoryRateImpactAction,
} from "./payroll-settings.actions";
import {
  createOrUpdateSalaryComponentAction,
  exportPayrollExcelAction,
  batchUpsertEmployeeSalaryMatrixAction,
} from "./payroll.actions";

describe("payroll-settings.actions.ts — CRUD StatutoryRate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
    mockGetSession.mockResolvedValue({
      user: { id: "user-hr-1", email: "hr@pspk.id" },
    });
    mockGetUserProfile.mockResolvedValue({
      roles: [{ role: { key: "super_admin" } }],
    });
    mockGetAuthContext.mockResolvedValue({
      userId: "user-hr-1",
      employeeId: "emp-1",
      roles: ["super_admin"],
      permissions: new Set([
        "hris.payroll.read:all",
        "hris.payroll.manage:all",
        "hris.payroll.regulation:manage",
      ]),
    });
    mockGetPayrollDb.mockReturnValue({
      payrollSetting: {
        findFirst: mockPayrollSettingFindFirst,
        update: mockPayrollSettingUpdate,
        upsert: vi.fn().mockResolvedValue({ id: "set-1" }),
        create: vi.fn(),
      },
    });
  });

  it("menolak create StatutoryRate jika user tidak memiliki hris.payroll.regulation:manage", async () => {
    mockGetUserProfile.mockResolvedValue({
      roles: [{ role: { key: "staff" } }],
    });
    mockGetAuthContext.mockResolvedValue({
      userId: "user-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["hris.payslip.read:own"]),
    });

    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
    });

    expect(res.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("menolak jika tanggal berakhir lebih awal dari tanggal mulai berlaku", async () => {
    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      effectiveTo: "2026-02-28",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("Tanggal berakhir berlaku");
    }
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("menutup otomatis versi terbuka sebelumnya (H-1) saat autoClosePrevious aktif", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockFindMany.mockResolvedValue([{ id: "prev-jp-2025" }]);
    mockUpdate.mockResolvedValue({});
    mockCreate.mockResolvedValue({
      id: "new-jp-2026",
      program: "JP",
      party: "EMPLOYEE",
      riskClass: null,
      rate: 0.01,
      wageCap: 11086300,
      effectiveFrom: new Date("2026-03-01T00:00:00.000Z"),
      effectiveTo: null,
      note: "JP 2026",
      sourceRef: "Surat BPJS TK",
    });

    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      note: "JP 2026",
      sourceRef: "Surat BPJS TK",
      autoClosePrevious: true,
    });

    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "prev-jp-2025" },
      data: { effectiveTo: new Date("2026-02-28T00:00:00.000Z") },
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "CREATE", entityType: "StatutoryRate" }),
      expect.anything(),
    );
  });

  it("menjaga riskClass hanya untuk JKK dan menulis audit UPDATE", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const existingRow = {
      id,
      program: "JKK",
      party: "EMPLOYER",
      riskClass: "VERY_LOW",
      rate: 0.0024,
      wageCap: null,
      effectiveFrom: new Date("2015-07-01T00:00:00.000Z"),
      effectiveTo: null,
      note: "Lama",
      sourceRef: "PP 44/2015",
    };
    mockFindUnique.mockResolvedValue(existingRow);
    mockFindFirst.mockResolvedValue(null);
    mockUpdate.mockResolvedValue({
      ...existingRow,
      riskClass: "LOW",
      rate: 0.0054,
      effectiveTo: new Date("2026-12-31T00:00:00.000Z"),
    });

    const res = await updateStatutoryRateAction({
      id,
      program: "JKK",
      party: "EMPLOYER",
      riskClass: "LOW",
      ratePercent: 0.54,
      wageCap: null,
      effectiveFrom: "2015-07-01",
      effectiveTo: "2026-12-31",
      note: "Ditutup akhir tahun",
      sourceRef: "PP 44/2015",
    });

    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id },
        data: expect.objectContaining({
          riskClass: "LOW",
          rate: 0.0054,
          effectiveTo: new Date("2026-12-31T00:00:00.000Z"),
        }),
      }),
    );
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "UPDATE", entityType: "StatutoryRate", entityId: id }),
    );
  });

  it("menghapus baris tarif dan mencatat audit DELETE", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    mockFindUnique.mockResolvedValue({
      id,
      program: "JKM",
      party: "EMPLOYER",
      riskClass: null,
      rate: 0.003,
      wageCap: null,
      effectiveFrom: new Date("2015-07-01T00:00:00.000Z"),
      effectiveTo: null,
      note: null,
      sourceRef: "PP 44/2015",
    });
    mockDelete.mockResolvedValue({});

    const res = await deleteStatutoryRateAction(id);

    expect(res.ok).toBe(true);
    expect(mockDelete).toHaveBeenCalledWith({ where: { id } });
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DELETE", entityType: "StatutoryRate", entityId: id }),
    );
  });

  it("menolak sourceUrl tidak aman (non-http/https) dan otomatis mengisi URL JDIH BPK bila sourceUrl kosong", async () => {
    const badRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      sourceRef: "PP 45/2015",
      sourceUrl: "javascript:alert(1)",
    });

    expect(badRes.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();

    expect(resolveStatutorySourceUrl(null, "PP 45/2015")).toBe(
      "https://peraturan.bpk.go.id/Details/5715/pp-no-45-tahun-2015",
    );
    expect(resolveStatutorySourceUrl("https://contoh.pspk.id/edaran.pdf", "PP 45/2015")).toBe(
      "https://contoh.pspk.id/edaran.pdf",
    );
  });
});

describe("RBAC Otorisasi Pengaturan Payroll & Regulasi", () => {
  const validSettingsInput = {
    institutionName: "Yayasan PSPK",
    subHeader: "Pusat Studi Pendidikan dan Kebijakan",
    addressLine: "Jakarta",
    borderStyle: "NAVY_SOLID" as const,
    disclaimerText: "Slip gaji ini diterbitkan secara elektronik dan sah.",
    senderBankName: "Bank Mandiri",
    senderBankAccount: "1234567890",
    senderAccountName: "Yayasan PSPK",
    payrollTransferNote: "Gaji Bulanan PSPK",
    jkkRiskClass: "VERY_LOW" as const,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockFindMany.mockResolvedValue([]);
    process.env.DATA_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
    mockGetSession.mockResolvedValue({
      user: { id: "user-1", email: "user@pspk.id" },
    });
    mockGetPayrollDb.mockReturnValue({
      payrollSetting: {
        findFirst: mockPayrollSettingFindFirst,
        update: mockPayrollSettingUpdate,
        upsert: vi.fn().mockResolvedValue({ id: "set-1" }),
        create: vi.fn(),
      },
    });
  });

  it("peran kustom dengan hris.payroll.read:all bisa membaca/ekspor tetapi ditolak mutasi", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["payroll_auditor"],
      permissions: new Set(["hris.payroll.read:all"]),
    });

    mockPayrollPeriodFindUnique.mockResolvedValue({
      id: "period-1",
      year: 2026,
      month: 4,
      kind: "REGULAR",
      payslips: [],
    });

    const readRes = await exportPayrollExcelAction({ periodId: "period-1" });
    expect(readRes.ok).toBe(true);

    const settingsRes = await updatePayrollSettingsAction(validSettingsInput);
    expect(settingsRes.ok).toBe(false);
    expect(mockPayrollSettingUpdate).not.toHaveBeenCalled();

    const compRes = await createOrUpdateSalaryComponentAction({
      code: "ALW_CUSTOM",
      name: "Tunjangan Khusus",
      type: "EARNING",
      calcType: "FIXED",
      defaultValue: 500_000,
      isActive: true,
    });
    expect(compRes.ok).toBe(false);
    expect(mockSalaryComponentCreate).not.toHaveBeenCalled();

    const rateRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-01",
    });
    expect(rateRes.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("admin_hr dengan hris.payroll.manage:all bisa ubah pengaturan & komponen tetapi ditolak ubah StatutoryRate", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.read:all", "hris.payroll.manage:all"]),
    });

    mockPayrollSettingFindFirst.mockResolvedValue({
      id: "set-1",
      institutionName: "PSPK",
      senderBankAccountEncrypted: null,
    });
    mockPayrollSettingUpdate.mockResolvedValue({ id: "set-1" });
    mockSalaryComponentFindFirst.mockResolvedValue(null);
    mockSalaryComponentCreate.mockResolvedValue({ id: "comp-1", code: "ALW_CUSTOM" });

    const settingsRes = await updatePayrollSettingsAction(validSettingsInput);
    expect(settingsRes.ok).toBe(true);

    const compRes = await createOrUpdateSalaryComponentAction({
      code: "ALW_CUSTOM",
      name: "Tunjangan Khusus",
      type: "EARNING",
      calcType: "FIXED",
      defaultValue: 500_000,
      isActive: true,
    });
    expect(compRes.ok).toBe(true);

    const createRateRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-01",
    });
    expect(createRateRes.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();

    const updateRateRes = await updateStatutoryRateAction({
      id: "11111111-1111-4111-8111-111111111111",
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-01",
    });
    expect(updateRateRes.ok).toBe(false);
    expect(mockUpdate).not.toHaveBeenCalled();

    const deleteRateRes = await deleteStatutoryRateAction(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(deleteRateRes.ok).toBe(false);
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("super_admin dengan hris.payroll.regulation:manage bisa mengelola StatutoryRate", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["super_admin"],
      permissions: new Set([
        "hris.payroll.read:all",
        "hris.payroll.manage:all",
        "hris.payroll.regulation:manage",
      ]),
    });

    mockFindFirst.mockResolvedValue(null);
    mockFindMany.mockResolvedValue([]);
    mockCreate.mockResolvedValue({
      id: "rate-new",
      program: "JP",
      party: "EMPLOYEE",
      riskClass: null,
      rate: 0.01,
      wageCap: 11086300,
      effectiveFrom: new Date("2026-04-01T00:00:00.000Z"),
      effectiveTo: null,
      note: null,
      sourceRef: null,
    });

    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-01",
    });
    expect(res.ok).toBe(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it("menolak effectiveFrom selain tanggal 1 dan menolak rentang tanggal tumpang tindih", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["super_admin"],
      permissions: new Set(["hris.payroll.regulation:manage"]),
    });

    const nonFirstRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-15",
    });
    expect(nonFirstRes.ok).toBe(false);
    if (!nonFirstRes.ok) {
      expect(nonFirstRes.error).toContain("tanggal 1");
    }

    mockFindFirst.mockResolvedValue(null);
    mockFindMany.mockResolvedValue([
      {
        id: "existing-rate",
        effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
        effectiveTo: new Date("2026-06-30T00:00:00.000Z"),
      },
    ]);

    const overlapRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-04-01",
      effectiveTo: "2026-12-31",
    });
    expect(overlapRes.ok).toBe(false);
    if (!overlapRes.ok) {
      expect(overlapRes.error).toContain("tumpang tindih");
    }
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("batchUpsertEmployeeSalaryMatrixAction menerapkan RBAC dan menyimpan override serta reset ke template", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["payroll_auditor"],
      permissions: new Set(["hris.payroll.read:all"]),
    });

    const denied = await batchUpsertEmployeeSalaryMatrixAction({
      items: [
        {
          employeeId: "emp-1",
          componentId: "comp-1",
          mode: "OVERRIDE",
          valueType: "AMOUNT",
          amount: 1_000_000,
        },
      ],
    });
    expect(denied.ok).toBe(false);
    expect(mockEmpSalaryCompCreate).not.toHaveBeenCalled();

    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.manage:all"]),
    });

    mockEmpSalaryCompFindFirst.mockResolvedValueOnce(null);
    mockEmpSalaryCompFindMany.mockResolvedValueOnce([
      {
        id: "esc-old",
        employeeId: "emp-2",
        componentId: "comp-1",
        valueType: "AMOUNT",
        amount: 500_000,
      },
    ]);
    mockEmpSalaryCompCreate.mockResolvedValue({
      id: "esc-new",
      employeeId: "emp-1",
      componentId: "comp-1",
      valueType: "AMOUNT",
      amount: 1_000_000,
    });
    mockEmpSalaryCompDelete.mockResolvedValue({ id: "esc-old" });

    const okRes = await batchUpsertEmployeeSalaryMatrixAction({
      items: [
        {
          employeeId: "emp-1",
          componentId: "comp-1",
          mode: "OVERRIDE",
          valueType: "AMOUNT",
          amount: 1_000_000,
        },
        {
          employeeId: "emp-2",
          componentId: "comp-1",
          mode: "RESET_TO_TEMPLATE",
          valueType: "AMOUNT",
          amount: 0,
        },
      ],
    });

    expect(okRes.ok).toBe(true);
    expect(mockEmpSalaryCompCreate).toHaveBeenCalledTimes(1);
    expect(mockEmpSalaryCompDelete).toHaveBeenCalledWith({ where: { id: "esc-old" } });
    expect(mockWriteAudit).toHaveBeenCalledTimes(2);
  });

  it("previewStatutoryRateImpactAction menolak admin_hr tanpa izin hris.payroll.regulation:manage", async () => {
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.manage:all"]),
    });

    const res = await previewStatutoryRateImpactAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11_086_300,
      effectiveFrom: "2026-04-01",
    });

    expect(res.ok).toBe(false);
  });
});
