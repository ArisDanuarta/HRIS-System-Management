import { describe, it, expect, vi } from "vitest";

vi.mock("@/server/queries/timesheet.queries", () => ({
  getTimesheetValidationForPayroll: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  Prisma: {
    Decimal: class MockDecimal {
      value: number;
      constructor(val: number) {
        this.value = val;
      }
      toNumber() {
        return this.value;
      }
      valueOf() {
        return this.value;
      }
    },
  },
  prisma: {
    payrollPeriod: {
      findUnique: vi.fn(),
    },
    timesheetSubmission: {
      findMany: vi.fn(),
    },
  },
  writeAudit: vi.fn(),
}));

vi.mock("@pspk/shared", () => ({
  decryptField: vi.fn((val: string) => `decrypted_${val}`),
  sanitizeCsvField: vi.fn((val: unknown) => {
    if (val === null || val === undefined) return '""';
    if (typeof val === "number" && Number.isFinite(val)) return String(val);
    let str = String(val);
    if (/^[\t\r]/.test(str) || /^[=+\-@]/.test(str.trimStart())) {
      str = `'${str}`;
    }
    const escaped = str.replace(/"/g, '""');
    return `"${escaped}"`;
  }),
}));

import { generatePayrollBankExport } from "./payroll.service";
import { prisma, Prisma } from "@pspk/db";

describe("generatePayrollBankExport", () => {
  it("harus menghasilkan berkas CSV transfer perbankan dengan UTF-8 BOM, header rapi, dan data disbursement yang tepat", async () => {
    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue({
      id: "period-101",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "APPROVED",
      cutoffDate: new Date("2026-11-25"),
      lockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      payslips: [
        {
          id: "slip-1",
          periodId: "period-101",
          employeeId: "emp-1",
          grossAmount: new Prisma.Decimal(12000000),
          totalDeduction: new Prisma.Decimal(500000),
          netAmount: new Prisma.Decimal(11500000),
          wageType: "MONTHLY",
          totalHours: null,
          hourlyRate: null,
          timesheetKey: null,
          status: "APPROVED",
          publishedAt: null,
          pdfKey: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          employee: {
            employeeNo: "PSPK-202611-001",
            fullName: "Budi Santoso",
            bankName: "Bank Mandiri",
            bankAccountEnc: "enc_1234567890",
            bankAccountName: "Budi Santoso S.Pd",
          },
        },
        {
          id: "slip-2",
          periodId: "period-101",
          employeeId: "emp-2",
          grossAmount: new Prisma.Decimal(4500000),
          totalDeduction: new Prisma.Decimal(0),
          netAmount: new Prisma.Decimal(4500000),
          wageType: "HOURLY",
          totalHours: new Prisma.Decimal(150),
          hourlyRate: new Prisma.Decimal(30000),
          timesheetKey: null,
          status: "APPROVED",
          publishedAt: null,
          pdfKey: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          employee: {
            employeeNo: "PSPK-202611-002",
            fullName: "Siti Rahmawati",
            bankName: "Bank Central Asia (BCA)",
            bankAccountEnc: "enc_0142998123",
            bankAccountName: "Siti Rahmawati",
          },
        },
      ],
    } as unknown as NonNullable<Awaited<ReturnType<typeof prisma.payrollPeriod.findUnique>>>);

    const result = await generatePayrollBankExport("period-101");

    expect(result.filename).toBe("Rekap_Transfer_Bank_PSPK_2026_11_REGULAR.csv");
    expect(result.csvContent).toBeDefined();

    // Verifikasi UTF-8 BOM pada byte pertama
    expect(result.csvContent.startsWith("\uFEFF")).toBe(true);

    // Parsing baris CSV (buang BOM untuk cek baris)
    const contentWithoutBom = result.csvContent.replace(/^\uFEFF/, "");
    const lines = contentWithoutBom.split("\r\n");

    // Header harus ada 8 kolom resmi disbursement
    expect(lines[0]).toBe(
      '"No","NIP","Nama Pegawai","Nama Bank","Nomor Rekening","Atas Nama Rekening","Nominal Transfer (Rp)","Keterangan"',
    );

    // Baris 1: Pegawai Tetap
    expect(lines[1]).toContain('"PSPK-202611-001"');
    expect(lines[1]).toContain('"Budi Santoso"');
    expect(lines[1]).toContain('"Bank Mandiri"');
    expect(lines[1]).toContain('"decrypted_enc_1234567890"');
    expect(lines[1]).toContain('"Budi Santoso S.Pd"');
    expect(lines[1]).toContain("11500000"); // Nominal bulat numerik
    expect(lines[1]).toContain('"Payroll PSPK November 2026 - PSPK-202611-001"');

    // Baris 2: Pegawai dengan rekening berawalan 0
    expect(lines[2]).toContain('"PSPK-202611-002"');
    expect(lines[2]).toContain('"Siti Rahmawati"');
    expect(lines[2]).toContain('"Bank Central Asia (BCA)"');
    expect(lines[2]).toContain('"decrypted_enc_0142998123"');
    expect(lines[2]).toContain('"Siti Rahmawati"');
    expect(lines[2]).toContain("4500000");
  });

  it("harus throw error jika periode tidak ditemukan", async () => {
    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue(null);
    await expect(generatePayrollBankExport("invalid-id")).rejects.toThrow("Periode tidak ditemukan.");
  });

  it("harus memiliki performa O(N) tinggi pada dataset besar (250+ karyawan dalam waktu < 50ms)", async () => {
    const TOTAL_EMPLOYEES = 250;
    const mockPayslips = Array.from({ length: TOTAL_EMPLOYEES }, (_, i) => {
      const empNo = `PSPK-202611-${String(i + 1).padStart(4, "0")}`;
      const amount = 5000000 + i * 50000;
      return {
        id: `slip-${i + 1}`,
        periodId: "period-perf",
        employeeId: `emp-${i + 1}`,
        grossAmount: new Prisma.Decimal(amount + 500000),
        totalDeduction: new Prisma.Decimal(500000),
        netAmount: new Prisma.Decimal(amount),
        wageType: i % 5 === 0 ? "HOURLY" : "MONTHLY",
        totalHours: i % 5 === 0 ? new Prisma.Decimal(120) : null,
        hourlyRate: i % 5 === 0 ? new Prisma.Decimal(35000) : null,
        timesheetKey: null,
        status: "APPROVED",
        publishedAt: null,
        pdfKey: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        employee: {
          employeeNo: empNo,
          fullName: `Karyawan Uji Performa ${i + 1}`,
          bankName: i % 2 === 0 ? "Bank Mandiri" : "BCA",
          bankAccountEnc: `enc_08${String(i + 1).padStart(8, "0")}`,
          bankAccountName: `Karyawan Uji Performa ${i + 1}`,
        },
      };
    });

    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue({
      id: "period-perf",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "APPROVED",
      cutoffDate: new Date("2026-11-25"),
      lockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      payslips: mockPayslips,
    } as unknown as NonNullable<Awaited<ReturnType<typeof prisma.payrollPeriod.findUnique>>>);

    const startTime = performance.now();
    const result = await generatePayrollBankExport("period-perf");
    const durationMs = performance.now() - startTime;

    // Verifikasi performa eksekusi < 50ms untuk 250 payslips
    expect(durationMs).toBeLessThan(50);

    // Verifikasi jumlah baris (1 baris header + 250 data)
    const content = result.csvContent.replace(/^\uFEFF/, "");
    const lines = content.split("\r\n");
    expect(lines.length).toBe(TOTAL_EMPLOYEES + 1);

    // Verifikasi baris terakhir
    expect(lines[TOTAL_EMPLOYEES]).toContain("PSPK-202611-0250");
    expect(lines[TOTAL_EMPLOYEES]).toContain("Karyawan Uji Performa 250");
  });
});
