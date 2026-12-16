import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { extractClientIp, formatDateTime } from "@pspk/shared";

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

const RECIPIENT_STATUS_STYLE: Record<string, { label: string; bg: string; fg: string }> = {
  SENT: { label: "Terkirim", bg: "FFE8F5E9", fg: "FF2E7D32" },
  FAILED: { label: "Gagal", bg: "FFFFEBEE", fg: "FFC62828" },
  PENDING: { label: "Menunggu", bg: "FFFFF8E1", fg: "FFB78103" },
};

/**
 * Sanitasi nilai sel CSV untuk mencegah kerentanan CSV Injection (Formula Injection)
 * saat berkas dibuka di Microsoft Excel / Google Sheets / LibreOffice.
 */
export function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value);

  // CSV Injection protection: formula trigger character di Excel/Spreadsheet
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  // Jika sel mengandung tanda kutip, koma, atau baris baru, bungkus dengan tanda kutip ganda
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await getSession(request.headers);
    if (!session?.user) {
      return NextResponse.json(
        { error: "Sesi tidak valid atau telah berakhir." },
        { status: 401 },
      );
    }

    const { id: broadcastId } = await params;
    if (!broadcastId) {
      return NextResponse.json(
        { error: "ID pengumuman tidak valid." },
        { status: 400 },
      );
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return NextResponse.json(
        { error: "Konteks autentikasi tidak ditemukan." },
        { status: 401 },
      );
    }

    const broadcast = await prisma.emailBroadcast.findUnique({
      where: { id: broadcastId },
      include: {
        recipients: {
          include: {
            employee: {
              select: {
                currentDepartment: {
                  select: { name: true },
                },
              },
            },
          },
          orderBy: [{ status: "asc" }, { recipientName: "asc" }],
        },
      },
    });

    if (!broadcast) {
      return NextResponse.json(
        { error: "Pengumuman tidak ditemukan." },
        { status: 404 },
      );
    }

    // Otorisasi: hanya pembuat pengumuman atau pengguna dengan hak broadcast.send:all (Admin HR / Super Admin)
    const isSuperAdmin = authCtx.roles.includes("super_admin");
    const isAdminHr = authCtx.roles.includes("admin_hr");
    const canSendAll = isSuperAdmin || isAdminHr || can(authCtx, "hris.broadcast.send:all");
    const isAuthor = broadcast.senderUserId === session.user.id;

    if (!isAuthor && !canSendAll) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda tidak memiliki izin untuk mengekspor data penerima pengumuman ini." },
        { status: 403 },
      );
    }

    const format =
      new URL(request.url).searchParams.get("format")?.trim().toLowerCase() === "xlsx"
        ? "xlsx"
        : "csv";

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const yyyymmdd = `${yyyy}${mm}${dd}`;
    const filename = `broadcast-${broadcast.id}-${yyyymmdd}.${format}`;
    const ip = extractClientIp(request.headers);
    const userAgent = request.headers.get("user-agent") || "unknown";

    if (format === "xlsx") {
      const wb = new ExcelJS.Workbook();
      wb.creator = "Portal HRIS PSPK";
      wb.lastModifiedBy = "Portal HRIS PSPK";
      wb.created = new Date();
      wb.modified = new Date();

      const xlsxHeaders = [
        "No",
        "Nama Penerima",
        "Email",
        "Departemen",
        "Status Pengiriman",
        "Waktu Kirim (WIB)",
        "Percobaan",
        "Pesan Error",
        "Dibaca Pada (WIB)",
      ];

      const ws = wb.addWorksheet("Log Penerima Pengumuman", {
        views: [{ state: "frozen", xSplit: 2, ySplit: 4 }],
      });

      ws.mergeCells(1, 1, 1, xlsxHeaders.length);
      const titleCell = ws.getCell(1, 1);
      titleCell.value =
        "LAPORAN DISTRIBUSI PENGUMUMAN INTERNAL — PUSAT STUDI PENDIDIKAN DAN KEBIJAKAN (PSPK)";
      titleCell.font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
      titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(1).height = 32;

      ws.mergeCells(2, 1, 2, xlsxHeaders.length);
      const metaCell = ws.getCell(2, 1);
      metaCell.value = `Subjek: ${broadcast.subject || "-"} | Total Penerima: ${broadcast.recipients.length} | Diekspor: ${new Date().toLocaleDateString("id-ID", { dateStyle: "full" })}`;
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
          horizontal: idx === 0 || idx === 4 || idx === 6 ? "center" : "left",
        };
        cell.border = {
          top: { style: "thin", color: { argb: PSPK_NAVY } },
          left: { style: "thin", color: { argb: "FF475569" } },
          right: { style: "thin", color: { argb: "FF475569" } },
          bottom: { style: "medium", color: { argb: PSPK_GOLD } },
        };
      });

      const statusCounts = new Map<string, number>();
      let readCount = 0;

      broadcast.recipients.forEach((r, idx) => {
        statusCounts.set(r.status, (statusCounts.get(r.status) ?? 0) + 1);
        if (r.readAt) readCount++;

        const row = ws.getRow(5 + idx);
        row.height = 22;
        const isEven = idx % 2 === 1;
        const statusMeta = RECIPIENT_STATUS_STYLE[r.status] ?? {
          label: r.status,
          bg: "FFF1F5F9",
          fg: "FF334155",
        };

        const values: (string | number)[] = [
          idx + 1,
          r.recipientName,
          r.email,
          r.employee?.currentDepartment?.name || "-",
          statusMeta.label,
          r.sentAt ? formatDateTime(r.sentAt) : "-",
          r.attempts,
          r.errorMessage || "-",
          r.readAt ? formatDateTime(r.readAt) : "Belum Dibaca",
        ];

        values.forEach((val, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.value = val;
          cell.border = THIN_BORDER;

          if (cIdx === 4) {
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: statusMeta.bg } };
            cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: statusMeta.fg } };
            cell.alignment = { vertical: "middle", horizontal: "center" };
          } else {
            if (isEven) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA_ROW } };
            }
            cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF1E293B" } };
            cell.alignment = {
              vertical: "middle",
              horizontal: idx >= 0 && (cIdx === 0 || cIdx === 6) ? "center" : "left",
              wrapText: cIdx === 7,
            };
          }
        });
      });

      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: 4, column: xlsxHeaders.length },
      };
      [6, 26, 28, 22, 18, 22, 12, 32, 22].forEach((w, i) => {
        ws.getColumn(i + 1).width = w;
      });

      const wsSummary = wb.addWorksheet("Ringkasan Status");
      wsSummary.mergeCells(1, 1, 1, 2);
      const sumTitle = wsSummary.getCell(1, 1);
      sumTitle.value = "RINGKASAN DISTRIBUSI PENGUMUMAN";
      sumTitle.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
      sumTitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PSPK_NAVY } };
      sumTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      wsSummary.getRow(1).height = 30;

      const summaryData: Array<[string, number | string, boolean?]> = [
        ["Status Pengiriman", "Jumlah Penerima", true],
        ["Total Penerima", broadcast.recipients.length],
        ["Berhasil Terkirim", statusCounts.get("SENT") ?? 0],
        ["Gagal Terkirim", statusCounts.get("FAILED") ?? 0],
        ["Menunggu Antrean", statusCounts.get("PENDING") ?? 0],
        ["Sudah Dibaca Penerima", readCount],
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
      wsSummary.getColumn(1).width = 28;
      wsSummary.getColumn(2).width = 18;

      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email || "unknown",
        app: "hris",
        action: "BROADCAST_EXPORT",
        entityType: "EmailBroadcast",
        entityId: broadcast.id,
        after: {
          broadcastId: broadcast.id,
          recipientCount: broadcast.recipients.length,
          format: "XLSX",
          filename,
        },
        ip,
        userAgent,
      });

      const xlsxBuffer = await wb.xlsx.writeBuffer();
      return new NextResponse(xlsxBuffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // Susun baris CSV
    const headers = [
      "Nama",
      "Email",
      "Departemen",
      "Status",
      "Waktu Kirim",
      "Percobaan",
      "Pesan Error",
      "Dibaca Pada",
    ];

    const rows: string[] = [];
    rows.push(headers.map(escapeCsvField).join(","));

    for (const r of broadcast.recipients) {
      const deptName = r.employee?.currentDepartment?.name || "-";
      const sentTimeStr = r.sentAt ? formatDateTime(r.sentAt) : "";
      const readTimeStr = r.readAt ? formatDateTime(r.readAt) : "";
      const errorStr = r.errorMessage || "";

      const row = [
        r.recipientName,
        r.email,
        deptName,
        r.status,
        sentTimeStr,
        r.attempts,
        errorStr,
        readTimeStr,
      ];

      rows.push(row.map(escapeCsvField).join(","));
    }

    // Sisipkan UTF-8 Byte Order Mark (BOM) agar Microsoft Excel membaca encoding UTF-8 dengan sempurna
    const csvContent = "\uFEFF" + rows.join("\r\n");

    // Catat Audit Log Ekspor CSV
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "unknown",
      app: "hris",
      action: "BROADCAST_EXPORT",
      entityType: "EmailBroadcast",
      entityId: broadcast.id,
      after: {
        broadcastId: broadcast.id,
        recipientCount: broadcast.recipients.length,
        format: "CSV",
        filename,
      },
      ip,
      userAgent,
    });

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    console.error("Gagal mengekspor CSV broadcast:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal pada server saat mengekspor data." },
      { status: 500 },
    );
  }
}
