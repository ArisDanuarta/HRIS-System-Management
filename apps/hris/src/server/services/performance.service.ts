import ExcelJS from "exceljs";
import { prisma } from "@pspk/db";
import { sanitizeCsvField, resolveEmployeeContactEmail } from "@pspk/shared";
import {
  CreatePerformancePeriodInput,
  FinalizePerformanceReviewInput,
} from "../schemas/performance.schema";

/**
 * Membuat periode evaluasi kinerja baru dan menginisialisasi review
 * untuk seluruh pegawai aktif di organisasi PSPK.
 */
export async function createPerformancePeriod(input: CreatePerformancePeriodInput) {
  return await prisma.$transaction(async (tx) => {
    // 1. Buat record periode
    const period = await tx.performancePeriod.create({
      data: {
        name: input.name,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        status: input.status,
      },
    });

    // 2. Ambil seluruh karyawan aktif
    const activeEmployees = await tx.employee.findMany({
      where: {
        status: { in: ["ACTIVE", "PROBATION"] },
        deletedAt: null,
      },
      select: {
        id: true,
        managerId: true,
      },
    });

    // Cari fallback reviewer jika ada karyawan yang belum punya atasan langsung
    const defaultManager = await tx.employee.findFirst({
      where: {
        currentPosition: {
          title: { contains: "Kepala", mode: "insensitive" },
        },
      },
      select: { id: true },
    });

    // 3. Buat kerangka review (DRAFT) untuk tiap karyawan aktif
    if (activeEmployees.length > 0) {
      const fallbackReviewerId = defaultManager?.id || activeEmployees[0]!.id;

      await tx.performanceReview.createMany({
        data: activeEmployees.map((emp) => ({
          periodId: period.id,
          employeeId: emp.id,
          reviewerId: emp.managerId || fallbackReviewerId,
          status: "DRAFT",
        })),
        skipDuplicates: true,
      });
    }

    return period;
  });
}

/**
 * Memperbarui status siklus periode evaluasi (OPEN / CLOSED)
 */
export async function updatePerformancePeriodStatus(id: string, status: "OPEN" | "CLOSED") {
  const period = await prisma.performancePeriod.findUnique({
    where: { id },
  });

  if (!period) {
    throw new Error("Periode evaluasi tidak ditemukan");
  }

  return await prisma.performancePeriod.update({
    where: { id },
    data: { status },
  });
}

/**
 * Finalisasi penilaian kinerja seorang pegawai oleh Admin HR / Pimpinan
 */
export async function finalizePerformanceReview(input: FinalizePerformanceReviewInput) {
  const review = await prisma.performanceReview.findUnique({
    where: { id: input.reviewId },
    include: {
      employee: { select: { fullName: true } },
      period: { select: { name: true } },
    },
  });

  if (!review) {
    throw new Error("Data evaluasi kinerja tidak ditemukan");
  }

  return await prisma.performanceReview.update({
    where: { id: input.reviewId },
    data: {
      finalScore: input.finalScore,
      managerComment:
        input.managerComment !== undefined ? input.managerComment : review.managerComment,
      status: "FINALIZED",
    },
  });
}

function getPerformancePredicate(finalScore: number | null): string {
  if (finalScore === null) return "-";
  if (finalScore >= 90) return "Sangat Baik";
  if (finalScore >= 80) return "Baik";
  if (finalScore >= 70) return "Cukup";
  return "Perlu Perbaikan";
}

function getReviewStatusLabel(status: string): string {
  switch (status) {
    case "FINALIZED":
      return "Selesai (Final)";
    case "MANAGER_REVIEW":
      return "Menunggu Penilaian Atasan";
    case "SELF_REVIEW":
      return "Evaluasi Mandiri";
    case "REVISION_REQUESTED":
      return "Perlu Revisi";
    case "NOT_STARTED":
      return "Belum Dimulai";
    default:
      return status;
  }
}

async function getPerformanceExportContext(periodId: string) {
  const period = await prisma.performancePeriod.findUnique({
    where: { id: periodId },
  });

  if (!period) {
    throw new Error("Periode evaluasi tidak ditemukan");
  }

  const reviews = await prisma.performanceReview.findMany({
    where: { periodId },
    include: {
      employee: {
        select: {
          employeeNo: true,
          fullName: true,
          workEmail: true,
          personalEmail: true,
          currentPosition: { select: { title: true } },
          currentDepartment: { select: { name: true } },
        },
      },
      reviewer: {
        select: {
          fullName: true,
          currentPosition: { select: { title: true } },
        },
      },
    },
    orderBy: { employee: { fullName: "asc" } },
  });

  const rows = reviews.map((r, idx) => {
    const selfScore =
      r.selfScore !== null && r.selfScore !== undefined ? Number(r.selfScore) : null;
    const managerScore =
      r.managerScore !== null && r.managerScore !== undefined ? Number(r.managerScore) : null;
    const finalScore =
      r.finalScore !== null && r.finalScore !== undefined ? Number(r.finalScore) : null;

    return {
      no: idx + 1,
      employeeNo: r.employee.employeeNo,
      fullName: r.employee.fullName,
      email: resolveEmployeeContactEmail(r.employee) || "-",
      department: r.employee.currentDepartment?.name || "-",
      position: r.employee.currentPosition?.title || "-",
      reviewerName: r.reviewer ? r.reviewer.fullName : "-",
      selfScore,
      managerScore,
      finalScore,
      predicate: getPerformancePredicate(finalScore),
      statusLabel: getReviewStatusLabel(r.status),
    };
  });

  const sanitizedPeriodName = period.name.toLowerCase().replace(/[^a-z0-9]/g, "-");
  return { period, rows, sanitizedPeriodName };
}

/**
 * Menghasilkan data ekspor rekap kinerja dalam format CSV (UTF-8 BOM, CRLF, anti CSV Injection)
 */
export async function generatePerformanceExportCsv(
  periodId: string,
): Promise<{ filename: string; content: string }> {
  const { rows, sanitizedPeriodName } = await getPerformanceExportContext(periodId);

  const headers = [
    "No",
    "NIP",
    "Nama Pegawai",
    "Email",
    "Divisi",
    "Jabatan",
    "Atasan Penilai",
    "Skor Mandiri",
    "Skor Atasan",
    "Skor Akhir",
    "Predikat",
    "Status Review",
  ];

  const csvRows = rows.map((r) =>
    [
      r.no,
      r.employeeNo,
      r.fullName,
      r.email,
      r.department,
      r.position,
      r.reviewerName,
      r.selfScore !== null ? r.selfScore : "-",
      r.managerScore !== null ? r.managerScore : "-",
      r.finalScore !== null ? r.finalScore : "-",
      r.predicate,
      r.statusLabel,
    ]
      .map(sanitizeCsvField)
      .join(","),
  );

  const filename = `rekap-kinerja-${sanitizedPeriodName}.csv`;
  const content = `\uFEFF${[headers.map(sanitizeCsvField).join(","), ...csvRows].join("\r\n")}`;

  return { filename, content };
}

/**
 * Menghasilkan rekap kinerja pegawai dalam format Excel (.xlsx) berstandar Enterprise PSPK
 */
export async function generatePerformanceExportXlsx(
  periodId: string,
): Promise<{ filename: string; base64: string }> {
  const { period, rows, sanitizedPeriodName } = await getPerformanceExportContext(periodId);

  const PSPK_NAVY = "FF102E50";
  const PSPK_GOLD = "FFF2AF3E";
  const NAVY_SUBHEADER = "FF1E3A5F";
  const BORDER_COLOR = "FFCBD5E1";
  const ZEBRA_ROW = "FFF8FAFC";
  const META_BG = "FFF1F5F9";

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: BORDER_COLOR } },
    left: { style: "thin", color: { argb: BORDER_COLOR } },
    bottom: { style: "thin", color: { argb: BORDER_COLOR } },
    right: { style: "thin", color: { argb: BORDER_COLOR } },
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = "Portal HRIS PSPK";
  wb.lastModifiedBy = "Portal HRIS PSPK";
  wb.created = new Date();
  wb.modified = new Date();

  const headers = [
    "No",
    "NIP",
    "Nama Pegawai",
    "Email",
    "Divisi",
    "Jabatan",
    "Atasan Penilai",
    "Skor Mandiri",
    "Skor Atasan",
    "Skor Akhir",
    "Predikat",
    "Status Review",
  ];

  const ws = wb.addWorksheet("Rekap Penilaian Kinerja", {
    views: [{ state: "frozen", xSplit: 3, ySplit: 4 }],
  });

  ws.mergeCells(1, 1, 1, headers.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `REKAPITULASI EVALUASI KINERJA PEGAWAI PSPK — PERIODE ${period.name.toUpperCase()}`;
  titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 32;

  ws.mergeCells(2, 1, 2, headers.length);
  const metaCell = ws.getCell(2, 1);
  metaCell.value = `Rentang Periode: ${period.startDate.toISOString().split("T")[0]} s.d. ${period.endDate.toISOString().split("T")[0]} | Total Pegawai: ${rows.length} Orang | Dicetak: ${new Date().toLocaleDateString("id-ID", { dateStyle: "full" })}`;
  metaCell.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
  metaCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: META_BG } };
  metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;

  const headerRow = ws.getRow(4);
  headerRow.height = 26;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_SUBHEADER } };
    cell.alignment = {
      vertical: "middle",
      horizontal: idx === 0 || idx >= 7 ? "center" : "left",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: PSPK_NAVY } },
      left: { style: "thin", color: { argb: "FF475569" } },
      right: { style: "thin", color: { argb: "FF475569" } },
      bottom: { style: "medium", color: { argb: PSPK_GOLD } },
    };
  });

  const predicateColors: Record<string, { bg: string; fg: string }> = {
    "Sangat Baik": { bg: "FFE8F5E9", fg: "FF2E7D32" },
    Baik: { bg: "FFE1F5FE", fg: "FF0277BD" },
    Cukup: { bg: "FFFFF8E1", fg: "FFB78103" },
    "Perlu Perbaikan": { bg: "FFFFEBEE", fg: "FFC62828" },
  };
  const predicateCounts = new Map<string, number>();

  const firstDataRow = 5;
  rows.forEach((r, idx) => {
    predicateCounts.set(r.predicate, (predicateCounts.get(r.predicate) ?? 0) + 1);
    const row = ws.getRow(firstDataRow + idx);
    row.height = 22;
    const isEven = idx % 2 === 1;

    const vals: (string | number)[] = [
      r.no,
      r.employeeNo,
      r.fullName,
      r.email,
      r.department,
      r.position,
      r.reviewerName,
      r.selfScore !== null ? r.selfScore : "-",
      r.managerScore !== null ? r.managerScore : "-",
      r.finalScore !== null ? r.finalScore : "-",
      r.predicate,
      r.statusLabel,
    ];

    vals.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.border = thinBorder;

      if (cIdx === 10 && predicateColors[r.predicate]) {
        const st = predicateColors[r.predicate]!;
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: st.bg } };
        cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: st.fg } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else {
        if (isEven) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_ROW } };
        }
        cell.font = {
          name: cIdx === 1 ? "Consolas" : "Calibri",
          size: 9.5,
          bold: cIdx === 2 || cIdx === 9,
          color: { argb: cIdx === 9 ? PSPK_NAVY : "FF1E293B" },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: cIdx === 0 || cIdx === 10 ? "center" : cIdx >= 7 && cIdx <= 9 ? "right" : "left",
        };
        if (cIdx >= 7 && cIdx <= 9 && typeof val === "number") {
          cell.numFmt = "0.00";
        }
      }
    });
  });

  if (rows.length > 0) {
    const lastRowIdx = firstDataRow + rows.length - 1;
    const avgRowIdx = lastRowIdx + 1;
    const avgRow = ws.getRow(avgRowIdx);
    avgRow.height = 24;

    ws.mergeCells(avgRowIdx, 1, avgRowIdx, 7);
    const labelCell = avgRow.getCell(1);
    labelCell.value = `RATA-RATA NILAI PERIODE (${rows.length} PEGAWAI)`;
    labelCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: PSPK_NAVY } };
    labelCell.alignment = { vertical: "middle", horizontal: "right" };

    for (let c = 1; c <= headers.length; c++) {
      const cell = avgRow.getCell(c);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: META_BG } };
      cell.border = {
        top: { style: "thin", color: { argb: PSPK_NAVY } },
        left: { style: "thin", color: { argb: BORDER_COLOR } },
        right: { style: "thin", color: { argb: BORDER_COLOR } },
        bottom: { style: "double", color: { argb: PSPK_NAVY } },
      };
    }

    (["H", "I", "J"] as const).forEach((colLetter, offset) => {
      const c = avgRow.getCell(8 + offset);
      c.value = { formula: `IFERROR(AVERAGE(${colLetter}${firstDataRow}:${colLetter}${lastRowIdx}), 0)` };
      c.numFmt = "0.00";
      c.font = { name: "Calibri", size: 10, bold: true, color: { argb: PSPK_NAVY } };
      c.alignment = { vertical: "middle", horizontal: "right" };
    });
  }

  ws.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: 4, column: headers.length },
  };
  [6, 18, 28, 26, 22, 24, 24, 14, 14, 14, 18, 24].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  // Sheet 2: Ringkasan Predikat
  const wsSummary = wb.addWorksheet("Ringkasan Predikat");
  wsSummary.mergeCells(1, 1, 1, 2);
  const sumTitle = wsSummary.getCell(1, 1);
  sumTitle.value = `RINGKASAN PREDIKAT KINERJA — ${period.name.toUpperCase()}`;
  sumTitle.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
  sumTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
  sumTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(1).height = 30;

  const summaryRows: Array<[string, number | string, boolean?]> = [
    ["Predikat Evaluasi", "Jumlah Pegawai", true],
    ["Sangat Baik (>= 90)", predicateCounts.get("Sangat Baik") ?? 0],
    ["Baik (80 - 89.99)", predicateCounts.get("Baik") ?? 0],
    ["Cukup (70 - 79.99)", predicateCounts.get("Cukup") ?? 0],
    ["Perlu Perbaikan (< 70)", predicateCounts.get("Perlu Perbaikan") ?? 0],
    ["Belum Dinilai", predicateCounts.get("-") ?? 0],
  ];

  summaryRows.forEach(([label, count, isHeader], idx) => {
    const row = wsSummary.getRow(3 + idx);
    row.height = isHeader ? 24 : 20;
    [label, count].forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.border = thinBorder;
      if (isHeader) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_SUBHEADER } };
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.alignment = { vertical: "middle", horizontal: cIdx === 1 ? "right" : "left" };
      } else {
        if (idx % 2 === 0) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_ROW } };
        }
        cell.font = {
          name: "Calibri",
          size: 9.5,
          bold: cIdx === 1,
          color: { argb: cIdx === 1 ? PSPK_NAVY : "FF1E293B" },
        };
        cell.alignment = { vertical: "middle", horizontal: cIdx === 1 ? "right" : "left" };
      }
    });
  });

  wsSummary.getColumn(1).width = 28;
  wsSummary.getColumn(2).width = 18;

  const buffer = await wb.xlsx.writeBuffer();
  const base64 = Buffer.from(buffer).toString("base64");
  const filename = `rekap-kinerja-${sanitizedPeriodName}.xlsx`;

  return { filename, base64 };
}
