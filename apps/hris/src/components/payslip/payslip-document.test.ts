import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import {
  buildPayslipDocumentData,
  buildSamplePayslipDocumentData,
  PayslipBuilderInput,
} from "../../lib/payslip-document-builder";
import { PayslipDocument } from "./payslip-document";

function makeBaseInput(overrides: Partial<PayslipBuilderInput> = {}): PayslipBuilderInput {
  return {
    id: "slip-12345678-abcd",
    year: 2026,
    month: 10,
    kind: "REGULAR",
    status: "PUBLISHED",
    publishedAt: "2026-10-25T09:00:00.000Z",
    grossAmount: 6912000,
    cashEarningsAmount: 6400000,
    totalDeduction: 837000,
    netAmount: 6075000,
    pph21Amount: 125000,
    terCategory: "TER_A",
    terRate: 0.0175,
    wageType: "MONTHLY",
    snapshot: {
      version: 2,
      employee: {
        fullName: "Siti Rahmawati",
        employeeNo: "PSPK-010",
        positionTitle: "Peneliti Kebijakan",
        departmentName: "Divisi Riset",
        gradeCode: "G3",
        gradeName: "Peneliti Muda",
        employmentType: "Pegawai Tetap (Permanent)",
        ptkpStatus: "TK_0",
        taxMethod: "GROSS",
        joinDate: "2024-01-15",
        bankName: "BCA",
        bankAccountMasked: "•••• 5678",
      },
    },
    employee: {
      fullName: "Siti Rahmawati",
      employeeNo: "PSPK-010",
      positionTitle: "Peneliti Kebijakan",
      departmentName: "Divisi Riset",
      ptkpStatus: "TK_0",
      taxMethod: "GROSS",
      joinDate: "2024-01-15",
      bankName: "BCA",
      bankAccountMasked: "•••• 5678",
    },
    lines: [
      { code: "BASE_SALARY", label: "Gaji Pokok", type: "EARNING", amount: 5000000 },
      { code: "ALW_POSITION", label: "Tunjangan Jabatan", type: "EARNING", amount: 1000000 },
      { code: "ALW_COMMUNICATION", label: "Tunjangan Komunikasi", type: "EARNING", amount: 400000 },
      { code: "ER_JKK_EARN", label: "Tunjangan Premi JKK (Yayasan)", type: "EARNING", amount: 12000 },
      { code: "ER_JKM_EARN", label: "Tunjangan Premi JKM (Yayasan)", type: "EARNING", amount: 15000 },
      { code: "ER_JHT_EARN", label: "Tunjangan Premi JHT (Yayasan)", type: "EARNING", amount: 185000 },
      { code: "ER_JP_EARN", label: "Tunjangan Premi JP (Yayasan)", type: "EARNING", amount: 100000 },
      { code: "ER_KES_EARN", label: "Tunjangan BPJS Kes (Yayasan)", type: "EARNING", amount: 200000 },
      { code: "ER_JKK_DED", label: "Premi JKK (Yayasan)", type: "DEDUCTION", amount: 12000 },
      { code: "ER_JKM_DED", label: "Premi JKM (Yayasan)", type: "DEDUCTION", amount: 15000 },
      { code: "ER_JHT_DED", label: "Premi JHT (Yayasan)", type: "DEDUCTION", amount: 185000 },
      { code: "ER_JP_DED", label: "Premi JP (Yayasan)", type: "DEDUCTION", amount: 100000 },
      { code: "ER_KES_DED", label: "Premi BPJS Kes (Yayasan)", type: "DEDUCTION", amount: 200000 },
      { code: "EE_JHT", label: "Premi JHT (Karyawan)", type: "DEDUCTION", amount: 100000 },
      { code: "EE_JP", label: "Premi JP (Karyawan)", type: "DEDUCTION", amount: 50000 },
      { code: "EE_KES", label: "Premi BPJS Kes (Karyawan)", type: "DEDUCTION", amount: 50000 },
      { code: "PPH21", label: "PPh 21", type: "DEDUCTION", amount: 125000 },
    ],
    institutionSettings: {
      institutionName: "Pusat Studi Pendidikan & Kebijakan",
      subHeader: "Divisi SDM & Keuangan",
      addressLine: "Jakarta Selatan",
      logoUrl: "/images/logo_pspk_horizontal.png",
      headerBannerUrl: null,
      borderStyle: "NAVY_GOLD",
      disclaimerText: "Sah secara elektronik.",
      authorizedSignerName: null,
      authorizedSignerTitle: null,
      signatureUrl: null,
      stampUrl: null,
      showBankInfo: true,
    },
    ...overrides,
  };
}

function renderPayslipHtml(data: ReturnType<typeof buildPayslipDocumentData>): string {
  return renderToStaticMarkup(React.createElement(PayslipDocument, { data }));
}

describe("PayslipDocument - Snapshot & Skenario Lengkap (Bagian 5.8)", () => {
  it("1. Skenario Pegawai Bulanan (tanpa banner): snapshot cocok dan menampilkan semua baris tetap", () => {
    const data = buildPayslipDocumentData(makeBaseInput());
    const html = renderPayslipHtml(data);

    expect(html).toContain("Siti Rahmawati");
    expect(html).toContain("G3 - Peneliti Muda");
    expect(html).toContain("Pegawai Tetap (Permanent)");
    expect(html).toContain("Total (Gross)");
    expect(html).toContain("Total Gaji yang Diterima (Take Home Pay)");
    expect(html).not.toContain("payslip-attachment");
    expect(html).toMatchSnapshot();
  });

  it("2. Skenario Pegawai Per Jam (HOURLY): mengganti Gaji Pokok dengan Upah Jam Kerja dan membuat lampiran halaman 2", () => {
    const data = buildPayslipDocumentData(
      makeBaseInput({
        wageType: "HOURLY",
        totalHours: 40,
        hourlyRate: 100000,
        grossAmount: 4000000,
        cashEarningsAmount: 4000000,
        totalDeduction: 0,
        netAmount: 4000000,
        pph21Amount: 0,
        lines: [{ code: "WAGE_HOURLY", label: "Upah Jam Kerja", type: "EARNING", amount: 4000000 }],
        timesheetDailySummaries: [
          {
            workDate: "2026-10-05",
            durationMinutes: 240,
            projectTag: "RISET-A",
            description: "Analisis data survei",
          },
        ],
      }),
    );
    const html = renderPayslipHtml(data);

    expect(html).toContain("Upah Jam Kerja (40 jam)");
    expect(html).toContain("payslip-attachment");
    expect(html).toContain("Analisis data survei");
    expect(html).toMatchSnapshot();
  });

  it("3. Skenario Metode NETT: PPh 21 tampil '-' dan catatan kaki PPh 21 ditanggung Yayasan muncul", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      snapshot: {
        ...base.snapshot,
        employee: {
          ...(base.snapshot!.employee as Record<string, unknown>),
          taxMethod: "NETT",
        },
      },
      employee: { ...base.employee, taxMethod: "NETT" },
    });
    const html = renderPayslipHtml(data);

    expect(html).toContain("Pajak PPh 21 ditanggung oleh Yayasan.");
    expect(html).toMatchSnapshot();
  });

  it("4. Skenario Metode GROSS_UP: menampilkan Tunjangan PPh 21 di bawah Tunjangan Lainnya dan potongan PPh 21", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      snapshot: {
        ...base.snapshot,
        employee: {
          ...(base.snapshot!.employee as Record<string, unknown>),
          taxMethod: "GROSS_UP",
        },
      },
      employee: { ...base.employee, taxMethod: "GROSS_UP" },
      lines: [
        ...base.lines,
        { code: "ALW_TAX", label: "Tunjangan PPh 21", type: "EARNING", amount: 125000 },
      ],
    });
    const html = renderPayslipHtml(data);

    expect(html).toContain("Tunjangan PPh 21");
    expect(html).toMatchSnapshot();
  });

  it("5. Skenario Banyak Komponen Tambahan (> 4): mengelompokkan kelebihan ke baris Lainnya dan merincikannya di lampiran", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      lines: [
        ...base.lines,
        { code: "EXT_1", label: "Bonus Proyek A", type: "EARNING", amount: 200000 },
        { code: "EXT_2", label: "Bonus Proyek B", type: "EARNING", amount: 300000 },
        { code: "EXT_3", label: "Insentif Publikasi", type: "EARNING", amount: 400000 },
        { code: "EXT_4", label: "Tunjangan Shift", type: "EARNING", amount: 150000 },
        { code: "EXT_5", label: "Tunjangan Khusus", type: "EARNING", amount: 100000 },
      ],
    });
    const html = renderPayslipHtml(data);

    expect(html).toContain("lihat lampiran");
    expect(html).toContain("Rincian Komponen Tambahan");
    expect(html).toContain("Tunjangan Khusus");
    expect(html).toMatchSnapshot();
  });

  it("6. Skenario Dengan Banner Kop Surat: tetap menampilkan badge Rahasia dan nomor Ref", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      institutionSettings: {
        ...base.institutionSettings!,
        headerBannerUrl: "/api/documents/banner-test.png",
      },
    });
    const html = renderPayslipHtml(data);

    expect(html).toContain("banner-test.png");
    expect(html).toContain("Rahasia");
    expect(html).toContain("Ref: #SLIP-123");
    expect(html).toMatchSnapshot();
  });

  it("7. Skenario Slip Legacy (tanpa snapshot & tanpa code): memetakan label lama dan menampilkan catatan arsip lama", () => {
    const data = buildPayslipDocumentData(
      makeBaseInput({
        snapshot: null,
        lines: [
          { label: "Gaji Pokok", type: "EARNING", amount: 5000000 },
          { label: "Tunjangan Jabatan & Keahlian", type: "EARNING", amount: 1000000 },
          { label: "Iuran BPJS Kesehatan (1% Pegawai)", type: "DEDUCTION", amount: 50000 },
          { label: "PPh 21 (TER A 1.75%)", type: "DEDUCTION", amount: 105000 },
        ],
      }),
    );
    const html = renderPayslipHtml(data);

    expect(data.isLegacy).toBe(true);
    expect(html).toContain("arsip periode sebelum pembaruan format");
    expect(html).toMatchSnapshot();
  });

  it("8. Builder sampel netral untuk pratinjau pengaturan tidak menggunakan data pegawai nyata", () => {
    const sample = buildSamplePayslipDocumentData(undefined);
    expect(sample.employee.fullName).toBe("Nama Pegawai Contoh");
    expect(sample.earningsRows.length).toBeGreaterThanOrEqual(10);
  });

  it("9. Label legacy PPh Pasal 21 terpetakan ke baris tetap PPH21 dan kedua tabel sejajar dengan border kolom", () => {
    const data = buildPayslipDocumentData(
      makeBaseInput({
        snapshot: null,
        lines: [
          { label: "Gaji Pokok", type: "EARNING", amount: 12500000 },
          { label: "Tunjangan Transportasi & Mobilitas", type: "EARNING", amount: 500000 },
          { label: "PPh Pasal 21 (Pajak Penghasilan)", type: "DEDUCTION", amount: 290000 },
        ],
      }),
    );

    const pphRows = data.deductionRows.filter((r) => r.code === "PPH21");
    expect(pphRows).toHaveLength(1);
    expect(pphRows[0]?.amount).toBe(290000);
    expect(data.deductionRows.filter((r) => r.isSubRow)).toHaveLength(0);

    const html = renderPayslipHtml(data);
    expect(html).toContain("border-r border-slate-300");
  });

  it("10. Menghilangkan blok TTD & cap dan selalu menampilkan keterangan penerbitan elektronik", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      institutionSettings: {
        ...base.institutionSettings!,
        authorizedSignerName: "Vinda Permata Andini",
        authorizedSignerTitle: "Human Resources",
        signatureUrl: "/api/documents/signature.png",
        stampUrl: "/api/documents/stamp.png",
        disclaimerText: "",
      },
    });
    const html = renderPayslipHtml(data);

    expect(html).not.toContain("Vinda Permata Andini");
    expect(html).not.toContain("signature.png");
    expect(html).not.toContain("stamp.png");
    expect(html).not.toContain("Disahkan Secara Elektronik");
    expect(html).toContain("Dokumen ini diterbitkan secara elektronik");
  });

  it("11. Menampilkan baris TAX_REFUND tersendiri, bukan digabung ke Tunjangan Lainnya", () => {
    const base = makeBaseInput();
    const data = buildPayslipDocumentData({
      ...base,
      lines: [
        { code: "BASE_SALARY", label: "Gaji Pokok", type: "EARNING", amount: 10_000_000 },
        { code: "TAX_REFUND", label: "Pengembalian Lebih Potong PPh 21", type: "EARNING", amount: 784_050 },
      ],
    });

    const refundRow = data.earningsRows.find((r) => r.code === "TAX_REFUND");
    const alwOtherRow = data.earningsRows.find((r) => r.code === "ALW_OTHER");
    expect(refundRow?.amount).toBe(784_050);
    expect(alwOtherRow?.amount).toBeNull();
  });
});
