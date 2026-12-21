import PDFDocument from "pdfkit";
import { prisma, type ExitReason, type OffboardingStatus, type OffboardingType } from "@pspk/db";

const EXIT_REASON_LABELS: Record<ExitReason, { code: string; label: string }> = {
  A1_CAREER: { code: "A.1", label: "Pengembangan/peningkatan karir" },
  A2_INCOME: { code: "A.2", label: "Penghasilan yang lebih tinggi" },
  B1_MANAGER: { code: "B.1", label: "Tidak puas terhadap atasan langsung" },
  B2_JOB_TYPE: { code: "B.2", label: "Tidak puas terhadap jenis pekerjaan" },
  B3_POLICY: { code: "B.3", label: "Tidak puas terhadap kebijaksanaan yayasan" },
  B4_LEADERSHIP: { code: "B.4", label: "Tidak puas terhadap pola kepemimpinan" },
  B5_ROTATION: { code: "B.5", label: "Tidak puas dengan mutasi/rotasi" },
  B6_ENVIRONMENT: { code: "B.6", label: "Tidak puas dengan lingkungan kerja" },
  C1_EDUCATION: { code: "C.1", label: "Meneruskan pendidikan" },
  C2_FAMILY: { code: "C.2", label: "Tanggung jawab terhadap keluarga (ikut suami/istri)" },
  C3_HEALTH: { code: "C.3", label: "Masalah kesehatan" },
  C4_HOMETOWN: { code: "C.4", label: "Kembali ke kampung halaman" },
  C5_DISTANCE: { code: "C.5", label: "Jarak dengan tempat kerja" },
  D1_CONTRACT_END: { code: "D.1", label: "Berakhirnya PKWT" },
  D2_RETIREMENT: { code: "D.2", label: "Pensiun" },
};

function formatIdDate(date: Date | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function formatIdDateTime(date: Date | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function statusBadgeText(status: OffboardingStatus, approvedAt?: Date | null): string {
  switch (status) {
    case "APPROVED":
    case "COMPLETED":
      return `DISETUJUI${approvedAt ? `, ${formatIdDate(approvedAt)}` : ""}`;
    case "REJECTED":
      return "DITOLAK";
    case "CANCELLED":
      return "DIBATALKAN";
    default:
      return "MENUNGGU PERSETUJUAN";
  }
}

function typeLabel(type: OffboardingType): string {
  if (type === "CONTRACT_END") return "Kontrak Berakhir";
  if (type === "RETIREMENT") return "Pensiun";
  return "Mengundurkan Diri";
}

function formatTenure(joinDate: Date, lastDate: Date): string {
  let months =
    (lastDate.getUTCFullYear() - joinDate.getUTCFullYear()) * 12 +
    (lastDate.getUTCMonth() - joinDate.getUTCMonth());
  if (lastDate.getUTCDate() < joinDate.getUTCDate()) {
    months -= 1;
  }
  const safeMonths = Math.max(0, months);
  const years = Math.floor(safeMonths / 12);
  const remMonths = safeMonths % 12;
  return `${years} tahun ${remMonths} bulan`;
}

function collectPdfBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

function drawHeader(doc: PDFKit.PDFDocument, title: string, statusLine: string) {
  doc.rect(42, 36, doc.page.width - 84, 54).fill("#102E50");
  doc.rect(42, 90, doc.page.width - 84, 4).fill("#F2AF3E");

  doc
    .fillColor("#FFFFFF")
    .font("Helvetica-Bold")
    .fontSize(13)
    .text("PSPK — Pusat Studi Pendidikan dan Kebijakan", 54, 46);
  doc.font("Helvetica").fontSize(10).text(title, 54, 64);

  doc
    .font("Helvetica-Bold")
    .fontSize(9)
    .fillColor("#F2AF3E")
    .text(statusLine, 54, 76, { align: "right", width: doc.page.width - 108 });

  doc.fillColor("#1E293B");
  doc.y = 108;
}

function drawSectionHeading(doc: PDFKit.PDFDocument, heading: string) {
  if (doc.y > doc.page.height - 110) {
    doc.addPage();
  }
  doc.moveDown(0.5);
  doc.font("Helvetica-Bold").fontSize(11).fillColor("#102E50").text(heading);
  doc
    .moveTo(42, doc.y + 2)
    .lineTo(doc.page.width - 42, doc.y + 2)
    .strokeColor("#CBD5E1")
    .stroke();
  doc.moveDown(0.4);
  doc.fillColor("#1E293B").font("Helvetica").fontSize(9.5);
}

/**
 * Menghasilkan PDF Formulir Exit Clearance (versi Karyawan atau Konsultan).
 * Untuk viewer "MANAGER", bagian Umpan Balik tidak pernah dirender.
 */
export async function generateExitClearancePdf(
  caseId: string,
  viewer: "HR" | "MANAGER" | "EMPLOYEE",
): Promise<Buffer> {
  const caseRow = await prisma.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      type: true,
      template: true,
      status: true,
      approvalMode: true,
      submittedAt: true,
      requestedLastDate: true,
      reasonNote: true,
      feedbackLearning: viewer !== "MANAGER",
      feedbackImprovement: viewer !== "MANAGER",
      feedbackSkippedReason: viewer !== "MANAGER",
      handoverSkippedReason: true,
      managerDecidedById: true,
      managerDecidedAt: true,
      hrDecidedById: true,
      hrDecidedAt: true,
      finalApprovedById: true,
      finalApprovedAt: true,
      finalApprovalNote: true,
      employee: {
        select: {
          employeeNo: true,
          fullName: true,
          joinDate: true,
          currentDepartment: { select: { name: true } },
          currentPosition: { select: { title: true } },
        },
      },
      approverManager: {
        select: {
          fullName: true,
          currentPosition: { select: { title: true } },
        },
      },
      finalApprover: {
        select: {
          fullName: true,
          currentPosition: { select: { title: true } },
        },
      },
      handoverItems: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          subject: true,
          projectLeader: true,
          jobDesc: true,
          outputDetail: true,
          outputLocation: true,
          followUp: true,
          status: true,
          receiver: { select: { fullName: true } },
        },
      },
      clearanceItems: {
        orderBy: [{ source: "asc" }, { createdAt: "asc" }],
        select: {
          title: true,
          responsible: true,
          status: true,
          doneById: true,
          doneAt: true,
          note: true,
        },
      },
    },
  });

  if (!caseRow) {
    throw new Error("Kasus offboarding tidak ditemukan.");
  }

  const actorUserIds = Array.from(
    new Set(
      [
        caseRow.managerDecidedById,
        caseRow.hrDecidedById,
        caseRow.finalApprovedById,
        ...caseRow.clearanceItems.map((c) => c.doneById),
      ].filter((id): id is string => Boolean(id)),
    ),
  );

  const users =
    actorUserIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: actorUserIds } },
          select: { id: true, name: true },
        })
      : [];
  const userNameMap = new Map(users.map((u) => [u.id, u.name]));

  const doc = new PDFDocument({ size: "A4", margin: 42, compress: false });
  const versionLabel = caseRow.template === "CONSULTANT" ? "Versi Konsultan" : "Versi Karyawan";
  const statusLine = `STATUS: ${statusBadgeText(caseRow.status, caseRow.finalApprovedAt)}`;

  drawHeader(doc, `FORMULIR EXIT CLEARANCE (${versionLabel})`, statusLine);

  // Identitas Pegawai
  drawSectionHeading(doc, "1. Data Karyawan");
  const infoRows: Array<[string, string]> = [
    ["Nama Lengkap", caseRow.employee.fullName],
    ["NIP", caseRow.employee.employeeNo],
    ["Unit Kerja / Jabatan", `${caseRow.employee.currentDepartment?.name ?? "-"} / ${caseRow.employee.currentPosition?.title ?? "-"}`],
    ["Atasan Langsung", caseRow.approverManager?.fullName ?? "-"],
    ["Tanggal Bergabung", formatIdDate(caseRow.employee.joinDate)],
    ["Lama Bekerja", formatTenure(caseRow.employee.joinDate, caseRow.requestedLastDate)],
    ["Jenis Offboarding", typeLabel(caseRow.type)],
    ["Tanggal Terakhir Bekerja", formatIdDate(caseRow.requestedLastDate)],
  ];
  for (const [k, v] of infoRows) {
    doc.font("Helvetica-Bold").text(`${k}: `, { continued: true });
    doc.font("Helvetica").text(v);
  }

  // Serah Terima Pekerjaan
  drawSectionHeading(doc, "2. Serah Terima Pekerjaan");
  if (caseRow.handoverSkippedReason) {
    doc.font("Helvetica-Oblique").text(`Dilewati oleh HR: ${caseRow.handoverSkippedReason}`);
  } else if (caseRow.handoverItems.length === 0) {
    doc.text("Belum ada baris serah terima.");
  } else {
    const isConsultant = caseRow.template === "CONSULTANT";
    caseRow.handoverItems.forEach((item, idx) => {
      doc.font("Helvetica-Bold").text(
        `${idx + 1}. ${isConsultant ? "Nama Project" : "User Terkait"}: ${item.subject} [${item.status}]`,
      );
      if (isConsultant) {
        doc.font("Helvetica").text(`   Project Leader: ${item.projectLeader ?? "-"}`);
      }
      doc.font("Helvetica").text(`   Pekerjaan: ${item.jobDesc}`);
      if (item.outputDetail) doc.text(`   Output: ${item.outputDetail}`);
      if (item.outputLocation) doc.text(`   Lokasi: ${item.outputLocation}`);
      if (item.followUp) doc.text(`   Tindak lanjut: ${item.followUp}`);
      doc.text(`   Penerima: ${item.receiver?.fullName ?? "-"}`);
      doc.moveDown(0.2);
    });
  }

  // Fasilitas dan Data Kantor
  drawSectionHeading(doc, "3. Checklist Fasilitas & Data Kantor");
  if (caseRow.clearanceItems.length === 0) {
    doc.text("Belum ada item fasilitas.");
  } else {
    caseRow.clearanceItems.forEach((item, idx) => {
      const pic = item.doneById ? (userNameMap.get(item.doneById) ?? "-") : "-";
      doc.font("Helvetica-Bold").text(`${idx + 1}. ${item.title} (${item.responsible}) — ${item.status}`);
      doc
        .font("Helvetica")
        .text(
          `   PIC: ${pic} | Waktu: ${formatIdDateTime(item.doneAt)}${item.note ? ` | Catatan: ${item.note}` : ""}`,
        );
    });
  }

  // Umpan Balik — HANYA untuk HR dan EMPLOYEE, dilarang keras untuk MANAGER
  if (viewer !== "MANAGER") {
    drawSectionHeading(doc, "4. Umpan Balik");
    if (caseRow.feedbackSkippedReason) {
      doc.font("Helvetica-Oblique").text(`Dilewati oleh HR: ${caseRow.feedbackSkippedReason}`);
    } else {
      doc.font("Helvetica-Bold").text("Pembelajaran selama bekerja bersama PSPK:");
      doc.font("Helvetica").text(caseRow.feedbackLearning || "-");
      doc.moveDown(0.3);
      doc.font("Helvetica-Bold").text("Masukan peningkatan untuk PSPK:");
      doc.font("Helvetica").text(caseRow.feedbackImprovement || "-");
    }
  }

  // Kolom Tanda Tangan / Pengesahan
  const signSectionNumber = viewer !== "MANAGER" ? "5" : "4";
  drawSectionHeading(doc, `${signSectionNumber}. Pengesahan & Tanda Tangan Digital`);

  const hrName = caseRow.hrDecidedById ? (userNameMap.get(caseRow.hrDecidedById) ?? "Admin HR") : "-";
  const finalApproverName =
    caseRow.approvalMode === "HR_DIRECT"
      ? `Disahkan langsung oleh HR (${caseRow.finalApprovedById ? (userNameMap.get(caseRow.finalApprovedById) ?? hrName) : hrName})`
      : caseRow.finalApprover?.fullName ?? "-";
  const finalApproverRole =
    caseRow.approvalMode === "HR_DIRECT"
      ? "Admin HR (Pengesahan Langsung)"
      : caseRow.finalApprover?.currentPosition?.title ?? "Pengesah Akhir";

  const signatures: Array<[string, string, string]> = [
    ["Karyawan", `${caseRow.employee.fullName} (${caseRow.employee.currentPosition?.title ?? "-"})`, formatIdDateTime(caseRow.submittedAt)],
    [
      "Atasan Langsung",
      caseRow.approverManager
        ? `${caseRow.approverManager.fullName} (${caseRow.approverManager.currentPosition?.title ?? "-"})`
        : "Tanpa Atasan / Dilewati",
      formatIdDateTime(caseRow.managerDecidedAt),
    ],
    ["Admin HR", hrName, formatIdDateTime(caseRow.hrDecidedAt)],
    ["Pengesahan Akhir", `${finalApproverName} — ${finalApproverRole}`, formatIdDateTime(caseRow.finalApprovedAt)],
  ];

  for (const [roleLabel, signer, timeStr] of signatures) {
    doc.font("Helvetica-Bold").text(`${roleLabel}: `, { continued: true });
    doc.font("Helvetica").text(`${signer} | Waktu: ${timeStr}`);
  }

  return collectPdfBuffer(doc);
}

/**
 * Menghasilkan PDF Formulir Exit Interview (khusus HR).
 */
export async function generateExitInterviewPdf(caseId: string): Promise<Buffer> {
  const caseRow = await prisma.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      type: true,
      status: true,
      requestedLastDate: true,
      finalApprovedAt: true,
      interviewSkippedReason: true,
      employee: {
        select: {
          employeeNo: true,
          fullName: true,
          joinDate: true,
          currentDepartment: { select: { name: true } },
          currentPosition: { select: { title: true } },
        },
      },
      exitInterview: {
        select: {
          reason: true,
          explanation: true,
          suggestions: true,
          submittedAt: true,
          scheduledAt: true,
          interviewerNote: true,
          completedAt: true,
          interviewer: {
            select: {
              fullName: true,
              currentPosition: { select: { title: true } },
            },
          },
        },
      },
    },
  });

  if (!caseRow) {
    throw new Error("Kasus offboarding tidak ditemukan.");
  }

  const doc = new PDFDocument({ size: "A4", margin: 42, compress: false });
  const statusLine = `STATUS: ${statusBadgeText(caseRow.status, caseRow.finalApprovedAt)}`;

  drawHeader(doc, "FORMULIR EXIT INTERVIEW (RAHASIA — KHUSUS HR)", statusLine);

  drawSectionHeading(doc, "1. Identitas Karyawan");
  doc.font("Helvetica-Bold").text("Nama / NIP: ", { continued: true });
  doc.font("Helvetica").text(`${caseRow.employee.fullName} (${caseRow.employee.employeeNo})`);
  doc.font("Helvetica-Bold").text("Unit Kerja / Jabatan: ", { continued: true });
  doc
    .font("Helvetica")
    .text(
      `${caseRow.employee.currentDepartment?.name ?? "-"} / ${caseRow.employee.currentPosition?.title ?? "-"}`,
    );
  doc.font("Helvetica-Bold").text("Tanggal Terakhir Bekerja: ", { continued: true });
  doc.font("Helvetica").text(formatIdDate(caseRow.requestedLastDate));

  drawSectionHeading(doc, "2. Jawaban Karyawan");
  if (caseRow.interviewSkippedReason) {
    doc.font("Helvetica-Oblique").text(`Dilewati oleh HR: ${caseRow.interviewSkippedReason}`);
  } else {
    const reasonEntry = caseRow.exitInterview?.reason
      ? EXIT_REASON_LABELS[caseRow.exitInterview.reason]
      : null;
    doc.font("Helvetica-Bold").text("Alasan Utama Berhenti: ", { continued: true });
    doc
      .font("Helvetica")
      .text(reasonEntry ? `${reasonEntry.code} — ${reasonEntry.label}` : "-");

    doc.moveDown(0.3);
    doc.font("Helvetica-Bold").text("Penjelasan Terperinci:");
    doc.font("Helvetica").text(caseRow.exitInterview?.explanation || "-");

    doc.moveDown(0.3);
    doc.font("Helvetica-Bold").text("Saran untuk PSPK:");
    doc.font("Helvetica").text(caseRow.exitInterview?.suggestions || "-");
  }

  drawSectionHeading(doc, "3. Catatan Pewawancara HR");
  doc.font("Helvetica-Bold").text("Pewawancara: ", { continued: true });
  doc
    .font("Helvetica")
    .text(
      caseRow.exitInterview?.interviewer
        ? `${caseRow.exitInterview.interviewer.fullName} (${caseRow.exitInterview.interviewer.currentPosition?.title ?? "-"})`
        : "-",
    );
  doc.font("Helvetica-Bold").text("Jadwal / Selesai: ", { continued: true });
  doc
    .font("Helvetica")
    .text(
      `${formatIdDateTime(caseRow.exitInterview?.scheduledAt)} / ${formatIdDateTime(caseRow.exitInterview?.completedAt)}`,
    );
  doc.moveDown(0.3);
  doc.font("Helvetica-Bold").text("Catatan Pewawancara:");
  doc.font("Helvetica").text(caseRow.exitInterview?.interviewerNote || "-");

  return collectPdfBuffer(doc);
}
