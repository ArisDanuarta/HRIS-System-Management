import { NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { extractClientIp, formatDateTime, sanitizeCsvField } from "@pspk/shared";
import { maskSensitiveData } from "../../../../lib/audit-masking";
import { summarizeAuditLog } from "../../../../lib/audit-humanizer";

export const dynamic = "force-dynamic";

const PSPK_NAVY = "FF102E50";
const PSPK_GOLD = "FFF2AF3E";
const NAVY_SUBHEADER = "FF1E3A5F";
const BORDER_COLOR = "FFCBD5E1";
const ZEBRA_ROW = "FFF8FAFC";
const META_BG = "FFF1F5F9";

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: BORDER_COLOR } },
  left: { style: "thin", color: { argb: BORDER_COLOR } },
  bottom: { style: "thin", color: { argb: BORDER_COLOR } },
  right: { style: "thin", color: { argb: BORDER_COLOR } },
};

function getAuditActionStyle(action: string): { bg: string; fg: string } {
  if (action.includes("DELETE") || action.includes("REVOKE")) {
    return { bg: "FFFFEBEE", fg: "FFC62828" };
  }
  if (action.includes("CREATE")) {
    return { bg: "FFE8F5E9", fg: "FF2E7D32" };
  }
  if (action.includes("UPDATE")) {
    return { bg: "FFE1F5FE", fg: "FF0277BD" };
  }
  return { bg: "FFFFF8E1", fg: "FFB78103" };
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSession(request.headers);
    if (!session?.user) {
      return new Response("Unauthorized: Sesi tidak valid", { status: 401 });
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return new Response("Unauthorized: Akses ditolak", { status: 401 });
    }

    const canExport =
      can(authCtx, "sysmgmt.audit.export:all") ||
      can(authCtx, "sysmgmt.audit.read:all");

    if (!canExport) {
      return new Response("Forbidden: Anda tidak memiliki wewenang mengekspor audit log", {
        status: 403,
      });
    }

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const app = searchParams.get("app")?.trim() || "ALL";
    const action = searchParams.get("action")?.trim() || "ALL";
    const entityType = searchParams.get("entityType")?.trim() || "ALL";
    const startDate = searchParams.get("startDate")?.trim() || "";
    const endDate = searchParams.get("endDate")?.trim() || "";
    const format = searchParams.get("format")?.trim().toLowerCase() === "xlsx" ? "xlsx" : "csv";

    const where: Record<string, unknown> = {};

    if (q) {
      where.OR = [
        { actorEmail: { contains: q, mode: "insensitive" } },
        { entityType: { contains: q, mode: "insensitive" } },
        { entityId: { contains: q, mode: "insensitive" } },
        { ip: { contains: q } },
      ];
    }

    if (app && app !== "ALL") {
      where.app = app;
    }

    if (action && action !== "ALL") {
      where.action = action;
    }

    if (entityType && entityType !== "ALL") {
      where.entityType = entityType;
    }

    if (startDate || endDate) {
      const dateRange: { gte?: Date; lte?: Date } = {};
      if (startDate) {
        const s = new Date(startDate);
        s.setHours(0, 0, 0, 0);
        dateRange.gte = s;
      }
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        dateRange.lte = e;
      }
      where.occurredAt = dateRange;
    }

    // Ambil maksimal 5000 records untuk keselamatan memori
    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      take: 5000,
    });

    const ip = extractClientIp(request.headers);
    const userAgent = request.headers.get("user-agent") || "unknown";

    // Catat mutasi audit export ke buku besar
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "system@pspk.id",
      app: "sysmgmt",
      action: "EXPORT",
      entityType: "AuditLog",
      after: {
        exportType: format === "xlsx" ? "XLSX" : "CSV",
        totalExported: logs.length,
        filters: { q, app, action, entityType, startDate, endDate },
      },
      ip,
      userAgent,
    });

    const dateStamp = new Date().toISOString().split("T")[0];

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      wb.creator = "Portal System Management PSPK";
      wb.lastModifiedBy = "Portal System Management PSPK";
      wb.created = new Date();
      wb.modified = new Date();

      const xlsxHeaders = [
        "No",
        "ID Log",
        "Waktu Transaksi (WIB)",
        "Portal / Aplikasi",
        "Aksi",
        "Ringkasan Aktivitas",
        "Aktor (Email)",
        "Tipe Entitas",
        "ID Entitas",
        "Alamat IP",
        "User Agent",
      ];

      const ws = wb.addWorksheet("Buku Besar Audit Log", {
        views: [{ state: "frozen", xSplit: 3, ySplit: 4 }],
      });

      ws.mergeCells(1, 1, 1, xlsxHeaders.length);
      const titleCell = ws.getCell(1, 1);
      titleCell.value =
        "BUKU BESAR JEJAK AUDIT SISTEM — PUSAT STUDI PENDIDIKAN DAN KEBIJAKAN (PSPK)";
      titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
      titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(1).height = 32;

      ws.mergeCells(2, 1, 2, xlsxHeaders.length);
      const metaCell = ws.getCell(2, 1);
      metaCell.value = `Filter Portal: ${app} | Filter Aksi: ${action} | Total Rekaman: ${logs.length} | Diekspor: ${new Date().toLocaleDateString("id-ID", { dateStyle: "full" })}`;
      metaCell.font = { name: "Calibri", size: 9.5, italic: true, color: { argb: "FF334155" } };
      metaCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: META_BG } };
      metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(2).height = 20;

      ws.getRow(3).height = 8;

      const headerRow = ws.getRow(4);
      headerRow.height = 26;
      xlsxHeaders.forEach((h, idx) => {
        const cell = headerRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY_SUBHEADER } };
        cell.alignment = {
          vertical: "middle",
          horizontal: idx === 0 || idx === 3 || idx === 4 ? "center" : "left",
        };
        cell.border = {
          top: { style: "thin", color: { argb: PSPK_NAVY } },
          left: { style: "thin", color: { argb: "FF475569" } },
          right: { style: "thin", color: { argb: "FF475569" } },
          bottom: { style: "medium", color: { argb: PSPK_GOLD } },
        };
      });

      const appCounts = new Map<string, number>();
      const actionCounts = new Map<string, number>();

      logs.forEach((log, idx) => {
        const summary = summarizeAuditLog({
          app: log.app,
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId,
          before: maskSensitiveData(log.before),
          after: maskSensitiveData(log.after),
        });
        const portalLabel = summary.appLabel;
        appCounts.set(portalLabel, (appCounts.get(portalLabel) ?? 0) + 1);
        actionCounts.set(summary.actionLabel, (actionCounts.get(summary.actionLabel) ?? 0) + 1);

        const row = ws.getRow(5 + idx);
        row.height = 24;
        const isEven = idx % 2 === 1;
        const actionStyle = getAuditActionStyle(log.action);

        const activityText = summary.detailHint
          ? `${summary.headline} (${summary.detailHint})`
          : summary.headline;

        const values: (string | number)[] = [
          idx + 1,
          log.id,
          formatDateTime(log.occurredAt),
          portalLabel,
          summary.actionLabel,
          activityText,
          log.actorEmail,
          summary.entityLabel,
          log.entityId || "-",
          log.ip || "-",
          log.userAgent || "-",
        ];

        values.forEach((val, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.value = val;
          cell.border = THIN_BORDER;
          if (cIdx === 4) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: actionStyle.bg } };
            cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: actionStyle.fg } };
            cell.alignment = { vertical: "middle", horizontal: "center" };
          } else {
            if (isEven) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_ROW } };
            }
            cell.font = {
              name: cIdx === 1 || cIdx === 8 || cIdx === 9 ? "Consolas" : "Calibri",
              size: 9.5,
              color: { argb: "FF1E293B" },
            };
            cell.alignment = {
              vertical: "middle",
              horizontal: cIdx === 0 || cIdx === 3 ? "center" : "left",
              wrapText: cIdx === 5 || cIdx === 8 || cIdx === 10,
            };
          }
        });
      });

      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: 4, column: xlsxHeaders.length },
      };
      [6, 26, 22, 18, 22, 42, 28, 24, 26, 16, 36].forEach((w, i) => {
        ws.getColumn(i + 1).width = w;
      });

      const wsSummary = wb.addWorksheet("Ringkasan Aktivitas");
      wsSummary.mergeCells(1, 1, 1, 2);
      const sumTitle = wsSummary.getCell(1, 1);
      sumTitle.value = "RINGKASAN EKSPOR AUDIT LOG PSPK";
      sumTitle.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
      sumTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
      sumTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      wsSummary.getRow(1).height = 30;

      const summaryData: Array<[string, number | string, boolean?]> = [
        ["Kategori / Metrik", "Jumlah Rekaman", true],
        ["Total Log Diekspor", logs.length],
        ...Array.from(appCounts.entries()).map(
          ([k, v]) => [`Portal ${k}`, v] as [string, number],
        ),
        ...Array.from(actionCounts.entries()).map(
          ([k, v]) => [`Aksi ${k}`, v] as [string, number],
        ),
      ];

      summaryData.forEach(([label, count, isHeader], idx) => {
        const row = wsSummary.getRow(3 + idx);
        row.height = isHeader ? 24 : 20;
        [label, count].forEach((val, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.value = val;
          cell.border = THIN_BORDER;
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
      wsSummary.getColumn(1).width = 30;
      wsSummary.getColumn(2).width = 20;

      const xlsxBuffer = await wb.xlsx.writeBuffer();
      const xlsxFilename = `buku-besar-audit-pspk-${dateStamp}.xlsx`;
      const encodedXlsxFilename = encodeURIComponent(xlsxFilename).replace(/['()]/g, escape);

      return new Response(xlsxBuffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${xlsxFilename}"; filename*=UTF-8''${encodedXlsxFilename}`,
          "Cache-Control": "private, no-cache, no-store, must-revalidate",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Susun isi berkas CSV dengan UTF-8 BOM
    const headers = [
      "ID Log",
      "Waktu Transaksi (WIB)",
      "Portal / Aplikasi",
      "Aksi",
      "Ringkasan Aktivitas",
      "Aktor (Email)",
      "Tipe Entitas",
      "ID Entitas",
      "Alamat IP",
      "User Agent",
    ];

    const rows: string[] = [headers.map(sanitizeCsvField).join(",")];

    for (const log of logs) {
      const summary = summarizeAuditLog({
        app: log.app,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        before: maskSensitiveData(log.before),
        after: maskSensitiveData(log.after),
      });
      const activityText = summary.detailHint
        ? `${summary.headline} (${summary.detailHint})`
        : summary.headline;

      rows.push(
        [
          log.id,
          formatDateTime(log.occurredAt),
          summary.appLabel,
          summary.actionLabel,
          activityText,
          log.actorEmail,
          summary.entityLabel,
          log.entityId || "-",
          log.ip || "-",
          log.userAgent || "-",
        ]
          .map(sanitizeCsvField)
          .join(","),
      );
    }

    const csvContent = "\uFEFF" + rows.join("\r\n");
    const filename = `buku-besar-audit-pspk-${dateStamp}.csv`;
    const encodedFilename = encodeURIComponent(filename).replace(/['()]/g, escape);

    return new Response(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    console.error("Export audit log error:", err);
    return new Response("Internal Server Error saat mengekspor audit log", { status: 500 });
  }
}
