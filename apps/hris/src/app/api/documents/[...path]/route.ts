import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can, type AuthContext } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../../../../lib/talent-pool-constants";

export const dynamic = "force-dynamic";

/**
 * Validates whether the authenticated user has authorization to access the requested document key.
 * Prevents Insecure Direct Object References (IDOR/BOLA).
 */
async function checkDocumentAccess(
  key: string,
  authCtx: AuthContext,
): Promise<boolean> {
  const isSuperAdmin = authCtx.roles.includes("super_admin");
  const isAdminHr = authCtx.roles.includes("admin_hr");
  const isFinance = authCtx.roles.includes("finance");

  // Super Admin & Admin HR have full access across all employee documents
  if (isSuperAdmin || isAdminHr) {
    return true;
  }

  // Resolve effective employee ID for the actor
  let effectiveActorEmployeeId = authCtx.employeeId;
  if (!effectiveActorEmployeeId && authCtx.userId) {
    const emp = await prisma.employee.findFirst({
      where: { userId: authCtx.userId },
      select: { id: true },
    });
    effectiveActorEmployeeId = emp?.id || null;
  }

  // 1. Dokumen Pegawai: documents/{employeeId}/...
  if (key.startsWith("documents/")) {
    const parts = key.split("/");
    const targetEmployeeId = parts[1];
    if (!targetEmployeeId) return false;

    // Pemilik dokumen
    if (effectiveActorEmployeeId && effectiveActorEmployeeId === targetEmployeeId) {
      return true;
    }

    // Pemegang akses CV Vault hanya boleh melihat berkas kualifikasi non-sensitif (daftar putih)
    if (can(authCtx, "hris.talent_pool.read:all")) {
      const safeDoc = await prisma.employeeDocument.findFirst({
        where: {
          fileKey: key,
          category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
        },
        select: { id: true },
      });
      if (safeDoc) {
        return true;
      }
    }

    // Cek record di tabel employee_documents
    const doc = await prisma.employeeDocument.findFirst({
      where: { fileKey: key },
      select: { employeeId: true },
    });
    if (doc && effectiveActorEmployeeId && doc.employeeId === effectiveActorEmployeeId) {
      return true;
    }

    return false;
  }

  // 1b. Berkas Pelamar / Rekrutmen / CV Vault: candidates/{candidateId}/...
  if (key.startsWith("candidates/")) {
    if (can(authCtx, "hris.talent_pool.read:all") || can(authCtx, "hris.recruitment.read:all")) {
      return true;
    }
    if (can(authCtx, "hris.recruitment.review:assigned") && effectiveActorEmployeeId) {
      const candidateId = key.split("/")[1];
      if (!candidateId) return false;
      const assignedApp = await prisma.application.findFirst({
        where: {
          candidateId,
          assignedReviewerId: effectiveActorEmployeeId,
        },
        select: { id: true },
      });
      return Boolean(assignedApp);
    }
    return false;
  }

  // 2. Lampiran Cuti / Surat Dokter: cuti/lampiran/{employeeId}_{timestamp}_{safeFileName}
  if (key.startsWith("cuti/lampiran/")) {
    const fileNamePart = key.slice("cuti/lampiran/".length);
    const targetEmployeeId = fileNamePart.split("_")[0];

    // Pemilik lampiran cuti
    if (effectiveActorEmployeeId && targetEmployeeId && effectiveActorEmployeeId === targetEmployeeId) {
      return true;
    }

    // Cek record di tabel leave_requests
    const leaveReq = await prisma.leaveRequest.findFirst({
      where: { attachmentKey: key },
      select: { employeeId: true },
    });
    const effectiveEmployeeId = leaveReq?.employeeId || targetEmployeeId;

    if (effectiveActorEmployeeId && effectiveEmployeeId && effectiveActorEmployeeId === effectiveEmployeeId) {
      return true;
    }

    // Atasan langsung / Manajer dari pegawai yang mengajukan cuti
    if (effectiveActorEmployeeId && effectiveEmployeeId) {
      const isSubordinate = await prisma.employee.findFirst({
        where: {
          id: effectiveEmployeeId,
          managerId: effectiveActorEmployeeId,
        },
        select: { id: true },
      });
      if (isSubordinate) {
        return true;
      }
    }

    return false;
  }

  // 3. SK Mutasi / Riwayat Karir: sk-mutasi/{employeeId}_{timestamp}_{safeFileName}
  if (key.startsWith("sk-mutasi/")) {
    const fileNamePart = key.slice("sk-mutasi/".length);
    const targetEmployeeId = fileNamePart.split("_")[0];

    if (effectiveActorEmployeeId && targetEmployeeId && effectiveActorEmployeeId === targetEmployeeId) {
      return true;
    }

    const career = await prisma.employmentHistory.findFirst({
      where: { documentKey: key },
      select: { employeeId: true },
    });
    if (career && effectiveActorEmployeeId && career.employeeId === effectiveActorEmployeeId) {
      return true;
    }

    const contract = await prisma.employmentContract.findFirst({
      where: { documentKey: key },
      select: { employeeId: true },
    });
    if (contract && effectiveActorEmployeeId && contract.employeeId === effectiveActorEmployeeId) {
      return true;
    }

    return false;
  }

  // 4. Kontrak Kerja: contracts/{employeeId}_{timestamp}_{safeFileName}
  if (key.startsWith("contracts/")) {
    const fileNamePart = key.slice("contracts/".length);
    const targetEmployeeId = fileNamePart.split("_")[0];

    if (effectiveActorEmployeeId && targetEmployeeId && effectiveActorEmployeeId === targetEmployeeId) {
      return true;
    }

    const contract = await prisma.employmentContract.findFirst({
      where: { documentKey: key },
      select: { employeeId: true },
    });
    if (contract && effectiveActorEmployeeId && contract.employeeId === effectiveActorEmployeeId) {
      return true;
    }

    return false;
  }

  // 5. Timesheet / Presensi Payroll: timesheets/{payslipId}_{timestamp}_{safeFileName}
  if (key.startsWith("timesheets/")) {
    if (isFinance) return true;

    const fileNamePart = key.slice("timesheets/".length);
    const payslipId = fileNamePart.split("_")[0];
    if (!payslipId) return false;

    const payslip = await prisma.payslip.findUnique({
      where: { id: payslipId },
      select: { employeeId: true },
    });

    if (payslip && effectiveActorEmployeeId && payslip.employeeId === effectiveActorEmployeeId) {
      return true;
    }

    return false;
  }

  // 5b. Lampiran Bukti Entri Timesheet v2: timesheet-evidence/{employeeId}/{entryId}/{uuid}_{safeFileName}
  if (key.startsWith("timesheet-evidence/")) {
    const parts = key.split("/");
    const targetEmployeeId = parts[1];
    const entryId = parts[2];
    if (!targetEmployeeId || !entryId) return false;

    if (effectiveActorEmployeeId && effectiveActorEmployeeId === targetEmployeeId) {
      return true;
    }

    if (effectiveActorEmployeeId) {
      const entry = await prisma.timesheetEntry.findUnique({
        where: { id: entryId },
        select: {
          employeeId: true,
          submission: {
            select: {
              reviewers: {
                where: { reviewerId: effectiveActorEmployeeId },
                select: { id: true },
              },
            },
          },
        },
      });

      if (
        entry &&
        entry.employeeId === targetEmployeeId &&
        (entry.submission?.reviewers.length ?? 0) > 0
      ) {
        return true;
      }
    }

    return false;
  }

  // 5. Dokumen Kebijakan & SOP Lembaga (System Management): sysmgmt/documents/...
  if (key.startsWith("sysmgmt/documents/")) {
    const version = await prisma.documentVersion.findFirst({
      where: { fileKey: key },
      include: { document: true },
    });

    if (!version || !version.document) {
      return false;
    }

    const { visibility } = version.document;

    // Dokumen untuk seluruh staf
    if (visibility === "ALL_STAFF") {
      return true;
    }

    // Dokumen untuk manajer ke atas
    if (visibility === "MANAGERS") {
      return authCtx.roles.some((r) =>
        ["manager", "admin_hr", "admin_it", "super_admin"].includes(r),
      );
    }

    // Dokumen khusus HR
    if (visibility === "HR_ONLY") {
      return authCtx.roles.some((r) => ["admin_hr", "super_admin"].includes(r));
    }

    // Dokumen khusus IT
    if (visibility === "IT_ONLY") {
      return authCtx.roles.some((r) => ["admin_it", "super_admin"].includes(r));
    }

    return false;
  }

  // 6. Lampiran PDF Broadcast: broadcast-attachments/...
  if (key.startsWith("broadcast-attachments/")) {
    const attachment = await prisma.emailBroadcastAttachment.findFirst({
      where: { key },
      include: {
        broadcast: {
          select: {
            id: true,
            senderUserId: true,
          },
        },
      },
    });

    if (!attachment) {
      return false;
    }

    // Pengunggah berkas lampiran
    if (attachment.uploadedBy === authCtx.userId) {
      return true;
    }

    // Pembuat pengumuman broadcast
    if (attachment.broadcast?.senderUserId === authCtx.userId) {
      return true;
    }

    // Penerima resmi yang tercatat pada broadcast terkait
    if (attachment.broadcastId) {
      const recipient = await prisma.emailBroadcastRecipient.findFirst({
        where: {
          broadcastId: attachment.broadcastId,
          employee: { userId: authCtx.userId },
        },
        select: { id: true },
      });
      if (recipient) {
        return true;
      }
    }

    return false;
  }

  // 7. Aset branding payroll (logo dan banner kop surat): wajib login & berhak baca slip/payroll
  if (key.startsWith("branding/")) {
    return (
      can(authCtx, "hris.payslip.read:own") ||
      can(authCtx, "hris.payroll.read:all") ||
      can(authCtx, "hris.payroll.manage:all")
    );
  }

  // 8. Foto profil pegawai: wajib login & pengguna aktif (boleh dilihat antar-pegawai di antarmuka HRIS)
  if (key.startsWith("avatars/")) {
    return true;
  }

  // 9. Dokumen Offboarding: offboarding/{caseId}/...
  if (key.startsWith("offboarding/")) {
    const parts = key.split("/");
    const caseId = parts[1];
    if (!caseId) return false;

    if (can(authCtx, "hris.offboarding.manage:all")) {
      return true;
    }

    if (!effectiveActorEmployeeId) {
      return false;
    }

    const offboardingCase = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        finalApprovalNotifyEmployeeId: true,
        exitInterview: { select: { interviewerId: true } },
      },
    });

    if (!offboardingCase) {
      return false;
    }

    return (
      effectiveActorEmployeeId === offboardingCase.employeeId ||
      effectiveActorEmployeeId === offboardingCase.approverManagerId ||
      effectiveActorEmployeeId === offboardingCase.finalApproverId ||
      effectiveActorEmployeeId === offboardingCase.finalApprovalNotifyEmployeeId ||
      effectiveActorEmployeeId === offboardingCase.exitInterview?.interviewerId
    );
  }

  // Default fallback: tolak jika bukan pemilik atau Super Admin / Admin HR
  return false;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  try {
    const resolvedParams = await params;
    const key = (resolvedParams.path || []).join("/");

    if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\") || key.includes("\0")) {
      return new Response("Invalid file path", { status: 400 });
    }

    // Gambar broadcast bersifat publik untuk rendering di klien email eksternal.
    const isPublicAsset = key.startsWith("broadcast-images/");

    const reqHeaders = await headers();
    let session = null;

    if (!isPublicAsset) {
      session = await getSession(reqHeaders);

      if (!session?.user) {
        return new Response("Unauthorized: Sesi tidak valid atau telah berakhir.", { status: 401 });
      }

      const authCtx = await getAuthContext(session.user.id);
      if (!authCtx) {
        return new Response("Forbidden: Pengguna tidak aktif atau hak akses tidak valid.", {
          status: 403,
        });
      }

      const isAllowed = await checkDocumentAccess(key, authCtx);
      if (!isAllowed) {
        return new Response(
          "Forbidden: Anda tidak memiliki hak akses untuk membuka atau mengunduh dokumen ini.",
          { status: 403 },
        );
      }
    }

    const storage = getStorageProvider();
    const exists = await storage.exists(key);
    if (!exists) {
      return new Response("File not found", { status: 404 });
    }

    const file = await storage.get(key);

    // Convert node Readable to Web ReadableStream
    const webStream = new ReadableStream({
      start(controller) {
        file.stream.on("data", (chunk) => controller.enqueue(chunk));
        file.stream.on("end", () => controller.close());
        file.stream.on("error", (err) => controller.error(err));
      },
    });

    const lowerKey = key.toLowerCase();
    let contentType = file.contentType;
    if (!contentType) {
      if (lowerKey.endsWith(".pdf")) contentType = "application/pdf";
      else if (lowerKey.endsWith(".png")) contentType = "image/png";
      else if (lowerKey.endsWith(".jpg") || lowerKey.endsWith(".jpeg")) contentType = "image/jpeg";
      else if (lowerKey.endsWith(".webp")) contentType = "image/webp";
      else if (lowerKey.endsWith(".csv")) contentType = "text/csv";
      else contentType = "application/octet-stream";
    }

    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get("download") === "true";
    const customFilename = searchParams.get("filename");
    const rawFilename = customFilename || key.split("/").pop() || "document";
    const disposition = isDownload ? "attachment" : "inline";

    // Proteksi Response Header Splitting & CRLF Injection
    const sanitizedAsciiFilename =
      rawFilename
        .replace(/[\r\n]/g, "")
        .replace(/[^\x20-\x7E]/g, "_")
        .replace(/["\\]/g, "_")
        .trim() || "document";

    const sanitizedUtf8Filename = rawFilename.replace(/[\r\n]/g, "").trim() || "document";
    const encodedFilename = encodeURIComponent(sanitizedUtf8Filename).replace(/['()]/g, escape);

    // Catat audit log untuk dokumen non-publik
    if (!isPublicAsset && session?.user) {
      const ip = reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
      const userAgent = reqHeaders.get("user-agent") || "unknown";

      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email || "system@pspk.id",
        app: "hris",
        action: isDownload ? "EXPORT" : "VIEW",
        entityType: "Document",
        entityId: key,
        after: {
          key,
          mode: isDownload ? "download" : "preview",
          sizeBytes: file.size,
        },
        ip,
        userAgent,
      });
    }

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(file.size),
        "Content-Disposition": `${disposition}; filename="${sanitizedAsciiFilename}"; filename*=UTF-8''${encodedFilename}`,
        "Cache-Control": isPublicAsset
          ? "public, max-age=86400"
          : "private, no-cache, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    console.error("GET /api/documents error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}
