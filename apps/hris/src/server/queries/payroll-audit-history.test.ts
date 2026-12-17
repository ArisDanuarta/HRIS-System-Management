import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/payroll/payslip-calculator-core", () => ({
  resolveComponentTemplateAmount: vi.fn(),
}));

import { getPayrollAuditHistory } from "./payroll-settings.queries";
import { prisma } from "@pspk/db";

vi.mock("@pspk/db", () => ({
  prisma: {
    auditLog: {
      findMany: vi.fn(),
    },
  },
}));

describe("getPayrollAuditHistory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("harus menyamarkan nilai sensitif pada payload before dan after", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValueOnce([
      {
        id: "audit-1",
        occurredAt: new Date("2026-12-17T03:00:00.000Z"),
        actorEmail: "hr@pspk.id",
        action: "UPDATE",
        entityType: "EmployeeSalaryComponent",
        entityId: "comp-1",
        before: {
          employeeName: "Budi",
          salary: 8000000,
          bankAccount: "1234567890",
        },
        after: {
          employeeName: "Budi",
          salary: 9500000,
          bankAccount: "1234567890",
        },
      },
    ] as never);

    const history = await getPayrollAuditHistory(10);

    expect(history).toHaveLength(1);
    expect(history[0]?.before).toEqual({
      employeeName: "Budi",
      salary: "[disembunyikan]",
      bankAccount: "[disembunyikan]",
    });
    expect(history[0]?.after).toEqual({
      employeeName: "Budi",
      salary: "[disembunyikan]",
      bankAccount: "[disembunyikan]",
    });
  });
});
