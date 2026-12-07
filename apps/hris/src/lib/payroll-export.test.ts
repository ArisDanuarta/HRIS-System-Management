import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";
import { generatePayrollExcelExport } from "./payroll-export";
import { prisma, Prisma } from "@pspk/db";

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
    payrollSetting: {
      findFirst: vi.fn(),
    },
    timesheetSubmission: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}));

vi.mock("@pspk/shared", () => ({
  decryptField: vi.fn((val: string) => `decrypted_${val}`),
}));

describe("generatePayrollExcelExport", () => {
  it("harus menghasilkan berkas Excel (.xlsx) dengan 3 sheet dan formula yang tepat", async () => {
    vi.mocked(prisma.payrollSetting.findFirst).mockResolvedValue({
      id: "setting-1",
      institutionName: "Pusat Studi Pendidikan & Kebijakan",
      subHeader: "HR & Finance",
      addressLine: "Jakarta",
      logoKey: null,
      headerBannerKey: null,
      borderStyle: "NAVY_SOLID",
      disclaimerText: "Sah secara elektronik",
      senderBankName: "Bank Central Asia (BCA)",
      senderBankAccountEnc: "enc_12345",
      senderAccountName: "PSPK Official",
      senderBranch: "KCU Jakarta",
      payrollTransferNote: "Payroll Gaji",
      authorizedSignerName: "Vinda Permata Andini",
      authorizedSignerTitle: "HR Admin",
      signatureKey: null,
      stampKey: null,
      jkkRiskClass: "VERY_LOW",
      showBankInfo: true,
      bpjsFootnoteText: null,
      nettTaxFootnoteText: null,
      isDefault: true,
      updatedByUserId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue({
      id: "period-1",
      year: 2026,
      month: 10,
      kind: "REGULAR",
      status: "APPROVED",
      cutoffDate: new Date("2026-10-25"),
      lockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      payslips: [
        {
          id: "slip-1",
          periodId: "period-1",
          employeeId: "emp-1",
          grossAmount: new Prisma.Decimal(11000000),
          totalDeduction: new Prisma.Decimal(400000),
          netAmount: new Prisma.Decimal(10600000),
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
            id: "emp-1",
            employeeNo: "PSPK-202610-001",
            fullName: "Pegawai Satu",
            bankName: "Bank Mandiri",
            bankAccountEnc: "enc_9999",
            bankAccountName: "Pegawai Satu",
            currentDepartment: { id: "d1", name: "Riset Kebijakan" },
            currentPosition: { id: "p1", title: "Peneliti Muda" },
          },
          lines: [
            { id: "l1", payslipId: "slip-1", componentId: "c1", label: "Gaji Pokok", type: "EARNING", amount: new Prisma.Decimal(9000000) },
            { id: "l2", payslipId: "slip-1", componentId: "c2", label: "Tunjangan Jabatan & Keahlian", type: "EARNING", amount: new Prisma.Decimal(1000000) },
            { id: "l3", payslipId: "slip-1", componentId: "c3", label: "Tunjangan Komunikasi", type: "EARNING", amount: new Prisma.Decimal(500000) },
            { id: "l4", payslipId: "slip-1", componentId: "c4", label: "Tunjangan Transport", type: "EARNING", amount: new Prisma.Decimal(500000) },
            { id: "l5", payslipId: "slip-1", componentId: "c5", label: "Iuran BPJS Kesehatan", type: "DEDUCTION", amount: new Prisma.Decimal(100000) },
            { id: "l6", payslipId: "slip-1", componentId: "c6", label: "Iuran BPJS Ketenagakerjaan", type: "DEDUCTION", amount: new Prisma.Decimal(200000) },
            { id: "l7", payslipId: "slip-1", componentId: "c7", label: "PPh Pasal 21", type: "DEDUCTION", amount: new Prisma.Decimal(100000) },
          ],
        },
        {
          id: "slip-2",
          periodId: "period-1",
          employeeId: "emp-2",
          grossAmount: new Prisma.Decimal(4950000),
          totalDeduction: new Prisma.Decimal(0),
          netAmount: new Prisma.Decimal(4950000),
          wageType: "HOURLY",
          totalHours: new Prisma.Decimal(165),
          hourlyRate: new Prisma.Decimal(30000),
          timesheetKey: "https://docs.google.com/spreadsheets/d/abc",
          status: "APPROVED",
          publishedAt: null,
          pdfKey: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          employee: {
            id: "emp-2",
            employeeNo: "PSPK-202610-002",
            fullName: "Staf Freelance Jam",
            bankName: "BCA",
            bankAccountEnc: null,
            bankAccountName: null,
            currentDepartment: { id: "d2", name: "Operasional" },
            currentPosition: { id: "p2", title: "Asisten Riset" },
          },
          lines: [
            { id: "l8", payslipId: "slip-2", componentId: null, label: "Upah Jam Kerja Timesheet (165 jam @ Rp 30.000)", type: "EARNING", amount: new Prisma.Decimal(4950000) },
          ],
        },
      ],
    } as unknown as NonNullable<Awaited<ReturnType<typeof prisma.payrollPeriod.findUnique>>>);

    const result = await generatePayrollExcelExport("period-1");

    expect(result.filename).toBe("Rekap_Payroll_PSPK_2026_10_REGULAR.xlsx");
    expect(result.base64).toBeDefined();
    expect(typeof result.base64).toBe("string");
    expect(result.base64.length).toBeGreaterThan(0);

    // Muat workbook dari base64 dan verifikasi isi sheet
    const wb = new ExcelJS.Workbook();
    const buffer = Buffer.from(result.base64, "base64") as unknown as ExcelJS.Buffer;
    await wb.xlsx.load(buffer);

    const wsNames = wb.worksheets.map((w) => w.name);
    expect(wsNames).toContain("Rekap Transfer Bank");
    expect(wsNames).toContain("Rincian Komponen Gaji");
    expect(wsNames).toContain("Ringkasan Eksekutif");

    // Verifikasi Sheet 1: Rekap Transfer Bank
    const wsBank = wb.getWorksheet("Rekap Transfer Bank");
    expect(wsBank).toBeDefined();
    const rowPegawai1 = wsBank!.getRow(7);
    expect(rowPegawai1.getCell(2).value).toBe("PSPK-202610-001");
    expect(rowPegawai1.getCell(3).value).toBe("Pegawai Satu");
    expect(rowPegawai1.getCell(8).value).toBe("decrypted_enc_9999");
    expect(rowPegawai1.getCell(10).value).toBe(10600000);

    // Verifikasi Sheet 2: Rincian Komponen Gaji
    const wsLedger = wb.getWorksheet("Rincian Komponen Gaji");
    expect(wsLedger).toBeDefined();
    const ledgerRow1 = wsLedger!.getRow(7);
    expect(ledgerRow1.getCell(8).value).toBe(9000000); // Gaji Pokok
    expect(ledgerRow1.getCell(9).value).toBe(1000000); // Tunj. Jabatan
    expect(ledgerRow1.getCell(13).value).toEqual({ formula: "SUM(H7:L7)" }); // Gross formula
    expect(ledgerRow1.getCell(18).value).toEqual({ formula: "SUM(N7:Q7)" }); // Deduction formula
    expect(ledgerRow1.getCell(19).value).toEqual({ formula: "M7-R7" }); // Net formula

    // Verifikasi Sheet 3: Ringkasan Eksekutif
    const wsSummary = wb.getWorksheet("Ringkasan Eksekutif");
    expect(wsSummary).toBeDefined();
  });

  it("harus menyertakan sheet Rincian Jam Harian jika ada pegawai dengan timesheet ENTRY", async () => {
    vi.mocked(prisma.payrollSetting.findFirst).mockResolvedValue({
      institutionName: "PSPK",
    } as never);
    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue({
      id: "period-entry",
      year: 2026,
      month: 11,
      kind: "REGULAR",
      status: "APPROVED",
      cutoffDate: null,
      lockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      payslips: [],
    } as never);
    vi.mocked(prisma.timesheetSubmission.findMany).mockResolvedValue([
      {
        id: "ts-1",
        employee: { employeeNo: "PSPK-099", fullName: "Rina Catatan Harian" },
        title: "Timesheet November 2026",
        totalMinutes: 510,
        entries: [
          {
            workDate: new Date("2026-11-10T00:00:00Z"),
            durationMinutes: 270,
            projectTag: "Riset PAUD",
            description: "Analisis data survei daerah",
          },
          {
            workDate: new Date("2026-11-11T00:00:00Z"),
            durationMinutes: 240,
            projectTag: null,
            description: "Rapat koordinasi tim",
          },
        ],
      },
    ] as never);

    const res = await generatePayrollExcelExport("period-entry");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(res.base64, "base64") as unknown as ExcelJS.Buffer);

    const wsDaily = wb.getWorksheet("Rincian Jam Harian");
    expect(wsDaily).toBeDefined();
    expect(wsDaily!.getRow(5).getCell(2).value).toBe("PSPK-099");
    expect(wsDaily!.getRow(5).getCell(3).value).toBe("Rina Catatan Harian");
    expect(wsDaily!.getRow(5).getCell(6).value).toBe(4.5);
  });

  it("harus throw error jika periode tidak ditemukan", async () => {
    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue(null);
    await expect(generatePayrollExcelExport("invalid-id")).rejects.toThrow("Periode penggajian tidak ditemukan.");
  });

  it("harus memetakan baris TAX_REFUND ke kolom PPh 21 (negatif) dan tidak memasukkannya ke Tunjangan Lain-lain", async () => {
    vi.mocked(prisma.payrollSetting.findFirst).mockResolvedValue({
      institutionName: "PSPK",
    } as never);
    vi.mocked(prisma.timesheetSubmission.findMany).mockResolvedValue([]);
    vi.mocked(prisma.payrollPeriod.findUnique).mockResolvedValue({
      id: "period-refund",
      year: 2026,
      month: 4,
      kind: "REGULAR",
      status: "APPROVED",
      cutoffDate: null,
      lockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      payslips: [
        {
          id: "slip-refund",
          periodId: "period-refund",
          employeeId: "emp-r",
          grossAmount: new Prisma.Decimal(10784050),
          cashEarningsAmount: new Prisma.Decimal(10000000),
          totalDeduction: new Prisma.Decimal(400000),
          netAmount: new Prisma.Decimal(10384050),
          pph21Amount: new Prisma.Decimal(0),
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
            id: "emp-r",
            employeeNo: "PSPK-R1",
            fullName: "Pegawai Lebih Potong",
            bankName: "BCA",
            bankAccountEnc: null,
            bankAccountName: null,
            ptkpStatus: "TK_0",
            currentDepartment: { id: "d1", name: "Riset" },
            currentPosition: { id: "p1", title: "Peneliti" },
          },
          lines: [
            { id: "l1", code: "BASE_SALARY", label: "Gaji Pokok", type: "EARNING", amount: new Prisma.Decimal(10000000) },
            { id: "l2", code: "TAX_REFUND", label: "Pengembalian Lebih Potong PPh 21", type: "EARNING", amount: new Prisma.Decimal(784050) },
            { id: "l3", code: "EE_KES", label: "Premi BPJS Kes (Karyawan)", type: "DEDUCTION", amount: new Prisma.Decimal(100000) },
            { id: "l4", code: "EE_JHT", label: "Premi JHT (Karyawan)", type: "DEDUCTION", amount: new Prisma.Decimal(200000) },
            { id: "l5", code: "EE_JP", label: "Premi JP (Karyawan)", type: "DEDUCTION", amount: new Prisma.Decimal(100000) },
          ],
        },
      ],
    } as never);

    const res = await generatePayrollExcelExport("period-refund");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(res.base64, "base64") as unknown as ExcelJS.Buffer);

    const wsLedger = wb.getWorksheet("Rincian Komponen Gaji")!;
    const row7 = wsLedger.getRow(7);
    expect(row7.getCell(12).value).toBe(0); // Tunj. Lain-lain tidak terisi TAX_REFUND
    expect(row7.getCell(16).value).toBe(-784050); // Kolom PPh 21 (Pajak) bernilai pengembalian
  });
});
