import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, type AuthContext, type PermissionKey } from "@pspk/rbac";
import {
  prisma,
  getModuleFlags,
  isModuleActive,
  getTimesheetConfig,
  type TimesheetConfig,
} from "@pspk/db";
import { extractClientIp } from "@pspk/shared";

export interface TimesheetActorContext {
  userId: string;
  email: string;
  employeeId: string;
  authCtx: AuthContext;
  config: TimesheetConfig;
  ip: string;
  userAgent: string;
}

/**
 * Guard bersama untuk seluruh server action, route handler, dan query sensitif modul Timesheet.
 * Memverifikasi sesi, flag modul aktif, izin RBAC, dan (opsional) kontrak aktif bertipe HOURLY.
 */
export async function requireTimesheetContext(options: {
  permission: PermissionKey;
  requireHourly?: boolean;
}): Promise<TimesheetActorContext> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const [moduleFlags, authCtx] = await Promise.all([
    getModuleFlags(prisma),
    getAuthContext(session.user.id),
  ]);

  if (!isModuleActive(moduleFlags, "timesheet")) {
    throw new Error("Fitur Timesheet saat ini sedang dinonaktifkan oleh administrator.");
  }

  if (!authCtx || !authCtx.employeeId) {
    throw new Error("Akun Anda belum ditautkan ke data karyawan PSPK.");
  }

  assertCan(authCtx, options.permission, {
    ownerEmployeeId: authCtx.employeeId,
  });

  if (options.requireHourly) {
    const activeContract = await prisma.employmentContract.findFirst({
      where: {
        employeeId: authCtx.employeeId,
        status: "ACTIVE",
      },
      select: { wageType: true },
      orderBy: { startDate: "desc" },
    });

    if (activeContract?.wageType !== "HOURLY") {
      throw new Error(
        "Fitur pencatatan timesheet hanya berlaku untuk pegawai kontrak per jam (PKWT Hourly).",
      );
    }
  }

  const config = await getTimesheetConfig(prisma);
  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    employeeId: authCtx.employeeId,
    authCtx,
    config,
    ip,
    userAgent,
  };
}
