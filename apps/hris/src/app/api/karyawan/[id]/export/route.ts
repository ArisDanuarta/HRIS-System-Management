import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { decryptField } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import { getEmployeeById, getManagerTeamInfo } from "@/server/queries/employee.queries";
import {
  generateEmployeeProfilePdf,
  PdfEmployeeData,
} from "@/lib/pdf/employee-profile-pdf";
import { createEmployeeProfileZip } from "@/lib/pdf/employee-zip-export";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session || !session.user) {
      return NextResponse.json(
        { message: "Sesi login tidak valid atau telah berakhir." },
        { status: 401 },
      );
    }

    const [authCtx, targetScope] = await Promise.all([
      getAuthContext(session.user.id),
      prisma.employee.findUnique({
        where: { id },
        select: { id: true, managerId: true, currentDepartmentId: true },
      }),
    ]);

    if (!authCtx) {
      return NextResponse.json(
        { message: "Sesi atau hak akses pengguna tidak valid." },
        { status: 403 },
      );
    }

    if (!targetScope) {
      return NextResponse.json(
        { message: "Data karyawan tidak ditemukan." },
        { status: 404 },
      );
    }

    const canReadAll = can(authCtx, "hris.employee.read:all");
    const canReadTeam = can(authCtx, "hris.employee.read:team");
    const canReadSensitive = can(authCtx, "hris.employee.write:all");
    const canReadCompensation = canReadSensitive && can(authCtx, "hris.payroll.read:all");
    const isSelf = authCtx.employeeId === targetScope.id;

    // Proteksi Akses Berbasis RBAC (@pspk/rbac):
    if (!canReadAll) {
      if (canReadTeam) {
        const managerTeamInfo = authCtx.employeeId
          ? await getManagerTeamInfo(authCtx.employeeId)
          : null;
        const isDirectReport = targetScope.managerId === authCtx.employeeId;
        const isSameDepartment =
          Boolean(managerTeamInfo?.currentDepartmentId) &&
          targetScope.currentDepartmentId === managerTeamInfo?.currentDepartmentId;

        if (!isSelf && !isDirectReport && !isSameDepartment) {
          return NextResponse.json(
            { message: "Anda tidak memiliki wewenang untuk mengekspor data profil pegawai ini." },
            { status: 403 },
          );
        }
      } else if (
        !isSelf ||
        !can(authCtx, "hris.employee.read:own", { ownerEmployeeId: targetScope.id })
      ) {
        return NextResponse.json(
          { message: "Akses ditolak. Fitur ekspor profil hanya untuk staf berwenang." },
          { status: 403 },
        );
      }
    }

    // Ambil data lengkap pegawai setelah otorisasi lolos
    const employee = await getEmployeeById(id);
    if (!employee) {
      return NextResponse.json(
        { message: "Data karyawan tidak ditemukan." },
        { status: 404 },
      );
    }

    // Baca Parameter Request
    const { searchParams } = new URL(request.url);
    const personal = searchParams.get("personal") !== "false";
    const address = searchParams.get("address") !== "false";
    const family = searchParams.get("family") !== "false";
    const education = searchParams.get("education") !== "false";
    const employment = searchParams.get("employment") !== "false";
    const contracts = searchParams.get("contracts") !== "false";
    const attendance = searchParams.get("attendance") !== "false";
    const canExportDocuments = canReadSensitive || isSelf;
    const documents = canExportDocuments && searchParams.get("documents") !== "false";
    const assets = searchParams.get("assets") !== "false";

    // Proteksi Server-Side: Hanya HR berwenang (hris.employee.write:all / hris.payroll.read:all) yang dapat membuka data sensitif & kompensasi
    const sensitive = canReadSensitive && searchParams.get("sensitive") === "true";
    const compensation = canReadCompensation && searchParams.get("compensation") === "true";

    const attendanceFrom = searchParams.get("attendanceFrom") || undefined;
    const attendanceTo = searchParams.get("attendanceTo") || undefined;
    const format = searchParams.get("format") === "zip" ? "zip" : "pdf";

    // Jika data sensitif dibuka, dekripsi nilai mentah untuk dicetak
    let nikRaw: string | null = null;
    let npwpRaw: string | null = null;
    let bankAccountRaw: string | null = null;

    if (sensitive) {
      // Query raw ciphertext dari database untuk didekripsi
      const rawEnc = await prisma.employee.findUnique({
        where: { id },
        select: {
          nikEnc: true,
          npwpEnc: true,
          bankAccountEnc: true,
        },
      });

      if (rawEnc?.nikEnc) {
        try {
          nikRaw = decryptField(rawEnc.nikEnc);
        } catch {
          nikRaw = employee.nikMasked;
        }
      }
      if (rawEnc?.npwpEnc) {
        try {
          npwpRaw = decryptField(rawEnc.npwpEnc);
        } catch {
          npwpRaw = employee.npwpMasked;
        }
      }
      if (rawEnc?.bankAccountEnc) {
        try {
          bankAccountRaw = decryptField(rawEnc.bankAccountEnc);
        } catch {
          bankAccountRaw = employee.bankAccountMasked;
        }
      }
    }

    // Ambil data absensi jika diminta
    let attendanceData:
      | {
          summary: {
            workingDaysCount: number;
            presentCount: number;
            lateCount: number;
            wfhCount: number;
            leaveCount: number;
            absentCount: number;
            attendanceRate: number;
          };
          records: Array<{
            date: Date;
            checkInTime: Date | null;
            checkOutTime: Date | null;
            status: string;
            notes: string | null;
          }>;
          leaveBalances: Array<{
            leaveTypeName: string;
            quotaDays: number;
            usedDays: number;
            remainingDays: number;
          }>;
        }
      | undefined = undefined;

    if (attendance) {
      const fromDate = attendanceFrom ? new Date(attendanceFrom) : new Date(Date.now() - 30 * 86400000);
      const toDate = attendanceTo ? new Date(attendanceTo) : new Date();
      if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
        return NextResponse.json(
          { message: "Format rentang tanggal presensi tidak valid." },
          { status: 400 },
        );
      }
      toDate.setHours(23, 59, 59, 999);

      const [attendances, leaveBalances] = await Promise.all([
        prisma.attendance.findMany({
          where: {
            employeeId: id,
            date: {
              gte: fromDate,
              lte: toDate,
            },
          },
          orderBy: { date: "desc" },
        }),
        prisma.leaveBalance.findMany({
          where: {
            employeeId: id,
            year: new Date().getFullYear(),
          },
          include: { leaveType: true },
        }),
      ]);

      const presentCount = attendances.filter(
        (a: { status: string }) => a.status === "PRESENT",
      ).length;
      const lateCount = attendances.filter((a: { status: string }) => a.status === "LATE").length;
      const wfhCount = attendances.filter((a: { status: string }) => a.status === "WFH").length;
      const leaveCount = attendances.filter((a: { status: string }) => a.status === "LEAVE").length;
      const absentCount = attendances.filter(
        (a: { status: string }) => a.status === "ABSENT",
      ).length;
      const recordedDays = attendances.length;
      const effectivePresent = presentCount + lateCount + wfhCount;
      const attendanceRate =
        recordedDays > 0 ? Math.round((effectivePresent / recordedDays) * 100) : 100;

      attendanceData = {
        summary: {
          workingDaysCount: recordedDays,
          presentCount,
          lateCount,
          wfhCount,
          leaveCount,
          absentCount,
          attendanceRate,
        },
        records: attendances.map((a) => ({
          date: a.date,
          checkInTime: a.checkInAt,
          checkOutTime: a.checkOutAt,
          status: a.status,
          notes: a.notes,
        })),
        leaveBalances: leaveBalances.map((lb) => {
          const usedDaysNum = Number(lb.usedDays);
          return {
            leaveTypeName: lb.leaveType.name,
            quotaDays: lb.quotaDays,
            usedDays: usedDaysNum,
            remainingDays: Math.max(0, lb.quotaDays - usedDaysNum),
          };
        }),
      };
    }

    // Ambil aset inventaris aktif jika diminta
    let activeAssets: Array<{
      assetTag: string;
      name: string;
      brand: string | null;
      model: string | null;
      assignedAt: Date;
      conditionOut: string;
    }> = [];

    if (assets) {
      const rawAssets = await prisma.assetAssignment.findMany({
        where: {
          employeeId: id,
          returnedAt: null,
        },
        include: { asset: true },
        orderBy: { assignedAt: "desc" },
      });

      activeAssets = rawAssets.map(
        (a: {
          asset: {
            assetTag: string;
            name: string;
            brand: string | null;
            model: string | null;
          };
          assignedAt: Date;
          conditionOut: string | null;
        }) => ({
          assetTag: a.asset.assetTag,
          name: a.asset.name,
          brand: a.asset.brand,
          model: a.asset.model,
          assignedAt: a.assignedAt,
          conditionOut: a.conditionOut || "Baik",
        }),
      );
    }

    // Hasilkan Buffer PDF Utama
    const pdfEmployee: PdfEmployeeData = {
      ...employee,
      nikRaw,
      npwpRaw,
      bankAccountRaw,
    };

    const now = new Date();
    const activeKesRate = compensation
      ? await prisma.statutoryRate.findFirst({
          where: {
            program: "BPJS_KES",
            party: "EMPLOYEE",
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
          },
          orderBy: { effectiveFrom: "desc" },
          select: { rate: true, wageCap: true },
        })
      : null;

    const pdfBuffer = await generateEmployeeProfilePdf({
      employee: pdfEmployee,
      actor: {
        name: session.user.name || "Administrator HR",
        email: session.user.email,
        role: authCtx.roles.join(", "),
      },
      options: {
        personal,
        address,
        family,
        education,
        employment,
        contracts,
        attendance,
        documents,
        assets,
        sensitive,
        compensation,
        attendanceFrom,
        attendanceTo,
      },
      attendanceData,
      activeAssets,
      bpjsKesEmployeeRate: activeKesRate ? Number(activeKesRate.rate) : 0.01,
      bpjsKesSalaryCap: activeKesRate?.wageCap ? Number(activeKesRate.wageCap) : null,
    });

    // Catat Log Audit Forensik
    const ip = reqHeaders.get("x-forwarded-for") || reqHeaders.get("x-real-ip");
    const userAgent = reqHeaders.get("user-agent");

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "EXPORT",
      entityType: "EmployeeProfile",
      entityId: employee.id,
      before: undefined,
      after: {
        employeeNo: employee.employeeNo,
        employeeName: employee.fullName,
        format,
        sensitiveIncluded: sensitive,
        compensationIncluded: compensation,
      },
      ip,
      userAgent,
    });

    if (sensitive) {
      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        app: "hris",
        action: "VIEW_SENSITIVE",
        entityType: "EmployeeSensitiveFields",
        entityId: employee.id,
        before: undefined,
        after: {
          fieldsAccessed: ["nik", "npwp", "bankAccount"],
          reason: "Ekspor Profil Lengkap PDF Berkas Kepegawaian",
        },
        ip,
        userAgent,
      });
    }

    const sanitizedName = employee.fullName.replace(/[^a-zA-Z0-9_-]/g, "_");

    // =========================================================================
    // KASUS 1: Unduhan Format PDF Tunggal
    // =========================================================================
    if (format !== "zip") {
      const fileName = `Profil_Lengkap_${employee.employeeNo}_${sanitizedName}.pdf`;

      return new NextResponse(pdfBuffer as unknown as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${fileName}"`,
          "Content-Length": String(pdfBuffer.length),
        },
      });
    }

    // =========================================================================
    // KASUS 2: Unduhan Paket Arsip ZIP (.zip) Lengkap dengan Berkas Lampiran
    // =========================================================================
    const storage = getStorageProvider();
    const finalZipBuffer = await createEmployeeProfileZip({
      employee: {
        id: employee.id,
        employeeNo: employee.employeeNo,
        fullName: employee.fullName,
        gender: employee.gender,
        photoKey: employee.photoKey,
        documents: documents && employee.documents ? employee.documents : [],
      },
      pdfBuffer,
      storageProvider: storage,
    });

    const zipFileName = `Paket_Arsip_Kepegawaian_${employee.employeeNo}_${sanitizedName}.zip`;

    return new NextResponse(finalZipBuffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipFileName}"`,
        "Content-Length": String(finalZipBuffer.length),
      },
    });
  } catch (error) {
    console.error("Kesalahan internal saat memproses ekspor profil:", error);
    return NextResponse.json(
      {
        message: "Terjadi kesalahan sistem saat memproses ekspor profil karyawan.",
      },
      { status: 500 },
    );
  }
}
