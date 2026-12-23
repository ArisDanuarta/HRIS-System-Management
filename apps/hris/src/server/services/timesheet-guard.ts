import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can, ForbiddenError, type AuthContext, type PermissionKey } from "@pspk/rbac";
import {
  prisma,
  getModuleFlags,
  isModuleActive,
  getTimesheetConfig,
  type TimesheetConfig,
} from "@pspk/db";
import { extractClientIp } from "@pspk/shared";
import { canUseTimesheet } from "../../lib/timesheet-access";

export interface TimesheetActorContext {
  userId: string;
  email: string;
  employeeId: string;
  authCtx: AuthContext;
  config: TimesheetConfig;
  ip: string;
  userAgent: string;
}

function hasScopedTimesheetPermission(authCtx: AuthContext, permission: PermissionKey): boolean {
  if (permission.endsWith(":team")) {
    return can(authCtx, permission, { managerEmployeeId: authCtx.employeeId });
  }
  if (permission.endsWith(":own")) {
    return can(authCtx, permission, { ownerEmployeeId: authCtx.employeeId });
  }
  return can(authCtx, permission);
}

/**
 * Guard bersama untuk seluruh server action, route handler, dan query sensitif modul Timesheet.
 * Memverifikasi sesi, flag modul aktif, izin RBAC, dan (opsional) akses pencatatan timesheet pegawai.
 */
export async function requireTimesheetContext(options: {
  permission: PermissionKey | readonly PermissionKey[];
  requireTimesheetAccess?: boolean;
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

  const requiredPermissions = Array.isArray(options.permission)
    ? options.permission
    : [options.permission];
  const isAuthorized = requiredPermissions.some((perm) =>
    hasScopedTimesheetPermission(authCtx, perm),
  );

  if (!isAuthorized) {
    throw new ForbiddenError(requiredPermissions.join(" | "));
  }

  if (options.requireTimesheetAccess) {
    const [activeContract, employee] = await Promise.all([
      prisma.employmentContract.findFirst({
        where: {
          employeeId: authCtx.employeeId,
          status: "ACTIVE",
        },
        select: { wageType: true },
        orderBy: { startDate: "desc" },
      }),
      prisma.employee.findUnique({
        where: { id: authCtx.employeeId },
        select: { timesheetEnabled: true },
      }),
    ]);

    if (
      !canUseTimesheet({
        wageType: activeContract?.wageType,
        timesheetEnabled: employee?.timesheetEnabled,
      })
    ) {
      throw new Error(
        "Fitur pencatatan timesheet belum diaktifkan pada profil kepegawaian Anda.",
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
