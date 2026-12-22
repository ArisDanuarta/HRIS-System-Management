import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import {
  getCaseRole,
  getPassiveCaseViewRole,
} from "../../../../../server/services/offboarding/access";
import {
  generateExitClearancePdf,
  generateExitInterviewPdf,
} from "../../../../../lib/pdf/offboarding-pdf";

export const dynamic = "force-dynamic";

/**
 * Mengunduh PDF Exit Clearance atau Exit Interview dengan pemeriksaan hak akses server.
 * - `?type=interview`: KHUSUS HR (`hris.offboarding.manage:all`, bukan kasus sendiri).
 * - `?type=clearance`: HR, pemilik kasus, atasan langsung (tanpa umpan balik), atau pengesah akhir.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);
    if (!session?.user) {
      return new Response("Unauthorized: Sesi tidak valid atau telah berakhir.", { status: 401 });
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return new Response("Forbidden: Pengguna tidak aktif atau hak akses tidak valid.", {
        status: 403,
      });
    }

    const { id: caseId } = await params;
    const docType = request.nextUrl.searchParams.get("type") === "interview" ? "interview" : "clearance";

    const caseRow = await prisma.offboardingCase.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        finalApprovalNotifyEmployeeId: true,
        exitInterview: { select: { interviewerId: true } },
        employee: { select: { employeeNo: true } },
      },
    });
    if (!caseRow) {
      return new Response("Kasus offboarding tidak ditemukan.", { status: 404 });
    }

    const isHrPerm = can(authCtx, "hris.offboarding.manage:all");
    const role = getCaseRole({
      caseRow,
      actorEmployeeId: authCtx.employeeId,
      isHr: isHrPerm,
    });
    const passiveRole = getPassiveCaseViewRole({
      caseRow: {
        employeeId: caseRow.employeeId,
        finalApprovalNotifyEmployeeId: caseRow.finalApprovalNotifyEmployeeId,
        exitInterviewInterviewerId: caseRow.exitInterview?.interviewerId ?? null,
      },
      actorEmployeeId: authCtx.employeeId,
    });

    let pdfBuffer: Buffer;
    let fileName: string;

    if (docType === "interview") {
      if (!role.isHr) {
        return new Response("Forbidden: Formulir Exit Interview hanya dapat diunduh oleh HR.", {
          status: 403,
        });
      }
      pdfBuffer = await generateExitInterviewPdf(caseRow.id);
      fileName = `Exit-Interview-${caseRow.employee.employeeNo}.pdf`;
    } else {
      let viewer: "HR" | "MANAGER" | "EMPLOYEE" | null = null;
      if (role.isHr) viewer = "HR";
      else if (role.isOwner || role.isFinalApprover || passiveRole.isNotifyRecipient) {
        viewer = "EMPLOYEE";
      } else if (role.isManager || passiveRole.isExitInterviewer) {
        viewer = "MANAGER";
      }

      if (!viewer) {
        return new Response("Forbidden: Anda tidak berwenang mengunduh dokumen kasus ini.", {
          status: 403,
        });
      }
      pdfBuffer = await generateExitClearancePdf(caseRow.id, viewer);
      fileName = `Exit-Clearance-${caseRow.employee.employeeNo}.pdf`;
    }

    const ip = reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "system@pspk.id",
      app: "hris",
      action: "EXPORT",
      entityType: docType === "interview" ? "OffboardingExitInterviewPdf" : "OffboardingExitClearancePdf",
      entityId: caseRow.id,
      ip,
      userAgent: reqHeaders.get("user-agent") || "unknown",
    });

    return new Response(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("GET /api/offboarding/[id]/pdf error:", err instanceof Error ? err.message : "unknown");
    return new Response("Gagal membuat dokumen PDF offboarding.", { status: 500 });
  }
}
