import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext } from "@pspk/rbac";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const mockGetSession = vi.fn();
const mockGetAuthContext = vi.fn();
vi.mock("@pspk/auth", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
}));

const mockGradeDefaultFindMany = vi.fn();
const mockGradeDefaultDeleteMany = vi.fn();
const mockGradeDefaultUpsert = vi.fn();
const mockWriteAudit = vi.fn();

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  const prismaObj = {
    gradeAllowanceDefault: {
      findMany: (...args: unknown[]) => mockGradeDefaultFindMany(...args),
      deleteMany: (...args: unknown[]) => mockGradeDefaultDeleteMany(...args),
      upsert: (...args: unknown[]) => mockGradeDefaultUpsert(...args),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaObj)),
  };
  return {
    ...actual,
    prisma: prismaObj,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

import { batchUpsertGradeSalaryTemplateAction } from "./grade.actions";

describe("batchUpsertGradeSalaryTemplateAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      user: { id: "user-1", email: "hr@pspk.id" },
    });
    mockGradeDefaultFindMany.mockResolvedValue([]);
    mockGradeDefaultDeleteMany.mockResolvedValue({ count: 1 });
    mockGradeDefaultUpsert.mockResolvedValue({});
  });

  it("menolak user tanpa izin hris.payroll.manage:all", async () => {
    const readOnlyCtx: AuthContext = {
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["staff"],
      permissions: new Set(["hris.payroll.read:all"]),
    };
    mockGetAuthContext.mockResolvedValue(readOnlyCtx);

    const res = await batchUpsertGradeSalaryTemplateAction({
      items: [
        {
          gradeId: "grade-p1",
          salaryComponentId: "comp-1",
          valueType: "AMOUNT",
          defaultAmount: 500000,
        },
      ],
    });

    expect(res.ok).toBe(false);
    expect(mockGradeDefaultUpsert).not.toHaveBeenCalled();
  });

  it("menyimpan nilai baru (upsert) dan menghapus sel bernilai null dalam satu transaksi + audit log", async () => {
    const hrCtx: AuthContext = {
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["admin_hr"],
      permissions: new Set(["hris.payroll.manage:all"]),
    };
    mockGetAuthContext.mockResolvedValue(hrCtx);

    const res = await batchUpsertGradeSalaryTemplateAction({
      items: [
        {
          gradeId: "grade-p2",
          salaryComponentId: "comp-1",
          valueType: "AMOUNT",
          defaultAmount: 750000,
        },
        {
          gradeId: "grade-p1",
          salaryComponentId: "comp-1",
          valueType: "AMOUNT",
          defaultAmount: null,
        },
      ],
    });

    expect(res.ok).toBe(true);
    expect(mockGradeDefaultUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          gradeId_salaryComponentId: {
            gradeId: "grade-p2",
            salaryComponentId: "comp-1",
          },
        },
        update: { valueType: "AMOUNT", defaultAmount: 750000 },
        create: {
          gradeId: "grade-p2",
          salaryComponentId: "comp-1",
          valueType: "AMOUNT",
          defaultAmount: 750000,
        },
      }),
    );
    expect(mockGradeDefaultDeleteMany).toHaveBeenCalledWith({
      where: {
        gradeId: "grade-p1",
        salaryComponentId: "comp-1",
      },
    });
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "BATCH_UPSERT",
        entityType: "GradeAllowanceDefault",
      }),
    );
  });
});
