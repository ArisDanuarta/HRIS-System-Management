"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, can, AuthContext } from "@pspk/rbac";
import { prisma } from "@pspk/db";
import {
  checkInSchema,
  checkOutSchema,
  correctAttendanceSchema,
  bulkFillCheckOutSchema,
  CheckInInput,
  CheckOutInput,
  CorrectAttendanceInput,
  BulkFillCheckOutInput,
} from "../schemas/attendance.schema";
import {
  recordCheckIn,
  recordCheckOut,
  correctAttendance,
  getMissedCheckOutCount,
  bulkFillMissedCheckOut,
} from "../services/attendance.service";
import { getEmployeeMonthlyAttendanceOverview } from "../queries/attendance.queries";

function formatErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input formulir tidak valid.";
  }
  return err instanceof Error ? err.message : fallback;
}

async function getAuthenticatedUser(requireEmployee?: true): Promise<{
  userId: string;
  userEmail: string;
  employeeId: string;
  authCtx: AuthContext;
}>;
async function getAuthenticatedUser(requireEmployee: false): Promise<{
  userId: string;
  userEmail: string;
  employeeId: string | null;
  authCtx: AuthContext;
}>;
async function getAuthenticatedUser(requireEmployee = true): Promise<{
  userId: string;
  userEmail: string;
  employeeId: string | null;
  authCtx: AuthContext;
}> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  // Find linked employee
  let employeeId = authCtx.employeeId;
  if (!employeeId) {
    const employee = await prisma.employee.findUnique({
      where: { userId: session.user.id },
      select: { id: true },
    });
    employeeId = employee?.id ?? null;
  }

  if (!employeeId && session.user.email) {
    const empByEmail = await prisma.employee.findFirst({
      where: {
        OR: [
          { workEmail: session.user.email },
          { personalEmail: session.user.email },
        ],
      },
      select: { id: true, userId: true },
    });
    if (empByEmail) {
      if (!empByEmail.userId) {
        await prisma.employee.update({
          where: { id: empByEmail.id },
          data: { userId: session.user.id },
        });
      }
      employeeId = empByEmail.id;
    }
  }

  if (requireEmployee && !employeeId) {
    throw new Error("Akun Anda belum terhubung dengan data profil pegawai. Hubungi HR untuk menautkan akun.");
  }

  return {
    userId: session.user.id,
    userEmail: session.user.email || "system@pspk.id",
    employeeId,
    authCtx,
  };
}

/**
 * Server Action: Employee Check-In
 */
export async function checkInAction(input: CheckInInput) {
  try {
    const { userId, employeeId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.attendance.checkin:own");

    const validated = checkInSchema.parse(input);
    const attendance = await recordCheckIn(employeeId, validated.notes, userId);

    revalidatePath("/absensi");
    revalidatePath("/absensi/rekap");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Check-in berhasil dicatat!",
      data: attendance,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal melakukan check-in."),
    };
  }
}

/**
 * Server Action: Employee Check-Out
 */
export async function checkOutAction(input: CheckOutInput) {
  try {
    const { userId, employeeId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.attendance.checkin:own");

    const validated = checkOutSchema.parse(input);
    const attendance = await recordCheckOut(employeeId, validated.notes, userId);

    revalidatePath("/absensi");
    revalidatePath("/absensi/rekap");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Check-out berhasil dicatat!",
      data: attendance,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal melakukan check-out."),
    };
  }
}

/**
 * Server Action: HR Attendance Correction
 */
export async function correctAttendanceAction(input: CorrectAttendanceInput) {
  try {
    const { userId, authCtx } = await getAuthenticatedUser();
    assertCan(authCtx, "hris.attendance.correct:all");

    const validated = correctAttendanceSchema.parse(input);
    const updated = await correctAttendance(validated, userId);

    revalidatePath("/absensi");
    revalidatePath("/absensi/rekap");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Koreksi data presensi berhasil disimpan!",
      data: updated,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal menyimpan koreksi presensi."),
    };
  }
}

/**
 * Server Action: Log Attendance Rekap Export Audit
 */
export async function logAttendanceExportAction(params: {
  year: number;
  month: number;
  departmentId?: string;
  totalEmployees: number;
  format?: "xlsx" | "csv";
}) {
  try {
    const { userId, userEmail, authCtx } = await getAuthenticatedUser();
    const canViewAll = can(authCtx, "hris.attendance.read:all");
    const canViewTeam = can(authCtx, "hris.attendance.read:team");

    if (!canViewAll && !canViewTeam) {
      throw new Error("Anda tidak memiliki izin untuk mengekspor data presensi.");
    }

    const { writeAudit } = await import("@pspk/db");
    await writeAudit({
      actorUserId: userId,
      actorEmail: userEmail,
      app: "hris",
      action: "EXPORT",
      entityType: "Attendance",
      after: {
        year: params.year,
        month: params.month,
        departmentId: params.departmentId || "ALL",
        totalExported: params.totalEmployees,
        format: (params.format ?? "xlsx").toUpperCase(),
      },
    });

    return { success: true };
  } catch (err) {
    console.error("Gagal mencatat audit log ekspor presensi:", err);
    return { success: false };
  }
}

/**
 * Server Action: Get count of uncompleted check-outs for a given period.
 */
export async function getMissedCheckOutCountAction(params: {
  year: number;
  month: number;
  departmentId?: string;
}) {
  try {
    const { authCtx } = await getAuthenticatedUser(false);
    assertCan(authCtx, "hris.attendance.correct:all");

    const count = await getMissedCheckOutCount(params);
    return {
      success: true,
      count,
    };
  } catch (err) {
    return {
      success: false,
      count: 0,
      message: formatErrorMessage(err, "Gagal mengambil data presensi tanpa check-out."),
    };
  }
}

/**
 * Server Action: Bulk fill uncompleted check-outs for past dates.
 */
export async function bulkFillMissedCheckOutAction(input: BulkFillCheckOutInput) {
  try {
    const { userId, userEmail, authCtx } = await getAuthenticatedUser(false);
    assertCan(authCtx, "hris.attendance.correct:all");

    const validated = bulkFillCheckOutSchema.parse(input);
    const result = await bulkFillMissedCheckOut(validated, userId, userEmail);

    revalidatePath("/absensi");
    revalidatePath("/absensi/rekap");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: result.message,
      count: result.count,
      skipped: result.skipped,
    };
  } catch (err) {
    return {
      success: false,
      message: formatErrorMessage(err, "Gagal melengkapi check-out massal."),
    };
  }
}

/**
 * Server Action untuk mengambil rekap absensi 360° bulanan seorang pegawai
 * dengan otorisasi berbasis peran (HR, Super Admin, Manager tim, atau diri sendiri).
 */
export async function getEmployeeMonthlyAttendanceAction(
  employeeId: string,
  year: number,
  month: number,
) {
  try {
    const { authCtx, employeeId: actorEmployeeId } = await getAuthenticatedUser(false);

    // Otorisasi: Super Admin atau HR memiliki akses institusi penuh
    const isHrOrAdmin =
      can(authCtx, "hris.attendance.read:all") ||
      can(authCtx, "hris.employee.read:all");
    const isSelf = actorEmployeeId === employeeId;

    if (!isHrOrAdmin && !isSelf) {
      // Periksa apakah manajer bawahan langsung atau satu divisi
      const targetEmp = await prisma.employee.findUnique({
        where: { id: employeeId },
        select: { managerId: true, currentDepartmentId: true },
      });

      const actorEmp = actorEmployeeId
        ? await prisma.employee.findUnique({
            where: { id: actorEmployeeId },
            select: { id: true, currentDepartmentId: true },
          })
        : null;

      const isDirectReport = targetEmp?.managerId === actorEmp?.id;
      const isSameDepartment =
        Boolean(actorEmp?.currentDepartmentId) &&
        targetEmp?.currentDepartmentId === actorEmp?.currentDepartmentId;

      if (!isDirectReport && !isSameDepartment) {
        return {
          ok: false as const,
          error: "Anda tidak memiliki hak akses melihat riwayat absensi pegawai ini.",
        };
      }
    }

    const data = await getEmployeeMonthlyAttendanceOverview(employeeId, year, month);
    return {
      ok: true as const,
      data,
    };
  } catch (err: unknown) {
    console.error("getEmployeeMonthlyAttendanceAction error:", err);
    return {
      ok: false as const,
      error: formatErrorMessage(err, "Gagal memuat riwayat presensi bulanan pegawai."),
    };
  }
}
