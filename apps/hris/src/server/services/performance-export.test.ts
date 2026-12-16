import { describe, expect, it, vi, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import {
  generatePerformanceExportCsv,
  generatePerformanceExportXlsx,
} from "./performance.service";
import { prisma } from "@pspk/db";

vi.mock("@pspk/db", () => ({
  prisma: {
    performancePeriod: {
      findUnique: vi.fn(),
    },
    performanceReview: {
      findMany: vi.fn(),
    },
  },
}));

describe("performance.service.ts - Dual Format Exports (CSV & ExcelJS)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.performancePeriod.findUnique).mockResolvedValue({
      id: "period-1",
      name: "Semester II 2026",
      startDate: new Date("2026-07-01T00:00:00Z"),
      endDate: new Date("2026-12-31T00:00:00Z"),
    } as never);

    vi.mocked(prisma.performanceReview.findMany).mockResolvedValue([
      {
        selfScore: 88,
        managerScore: 92,
        finalScore: 91,
        status: "FINALIZED",
        employee: {
          employeeNo: "PSPK-001",
          fullName: "Nadia Larasati",
          workEmail: "nadia@pspk.id",
          personalEmail: null,
          currentPosition: { title: "Peneliti" },
          currentDepartment: { name: "Riset" },
        },
        reviewer: {
          fullName: "=SUM(1,2)",
          currentPosition: { title: "Kepala Divisi" },
        },
      },
    ] as never);
  });

  it("generatePerformanceExportCsv menyertakan UTF-8 BOM, status terbaca, dan proteksi CSV Injection", async () => {
    const res = await generatePerformanceExportCsv("period-1");

    expect(res.filename).toBe("rekap-kinerja-semester-ii-2026.csv");
    expect(res.content.startsWith("\uFEFF")).toBe(true);
    expect(res.content).toContain("Nadia Larasati");
    expect(res.content).toContain("Sangat Baik");
    expect(res.content).toContain("Selesai (Final)");
    expect(res.content).toContain("'=SUM(1,2)");
  });

  it("generatePerformanceExportXlsx menghasilkan workbook Excel (.xlsx) valid dengan 2 sheet berformat PSPK", async () => {
    const res = await generatePerformanceExportXlsx("period-1");

    expect(res.filename).toBe("rekap-kinerja-semester-ii-2026.xlsx");
    const buffer = Buffer.from(res.base64, "base64");
    expect(buffer.slice(0, 2).toString("utf8")).toBe("PK");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Rekap Penilaian Kinerja",
      "Ringkasan Predikat",
    ]);
  });
});
