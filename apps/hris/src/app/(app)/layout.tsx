import React from "react";
import { headers, cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, getUserProfile, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getModuleFlags } from "@pspk/db";
import { canUseTimesheet } from "@/lib/timesheet-access";
import {
  resolveEffectiveSidebarPermissions,
  hasSidebarPermission,
} from "@/lib/sidebar-permissions";
import { getOffboardingTaskCount } from "@/server/queries/offboarding.queries";
import { ShellContainer } from "@/components/shell/shell-container";
import { RoleViewType } from "@/components/shell/app-sidebar";

export const dynamic = "force-dynamic";

export default async function AppProtectedLayout({ children }: { children: React.ReactNode }) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session || !session.user) {
    redirect("/login");
  }

  const [userProfile, authCtx, activeEmployeeCount, moduleFlags] =
    await Promise.all([
      getUserProfile(session.user.id),
      getAuthContext(session.user.id),
      prisma.employee.count({ where: { status: "ACTIVE", deletedAt: null } }),
      getModuleFlags(prisma),
    ]);

  if (!authCtx || !userProfile || !userProfile.isActive) {
    redirect("/login");
  }

  // Proteksi: Pengguna berstatus wajib ganti kata sandi dilarang mengakses layout dashboard
  if (userProfile.mustChangePassword) {
    redirect("/ganti-password-wajib");
  }

  // Map roles to determine primary view mode
  const roleKeys = userProfile?.roles.map((r) => r.role.key) || [];
  const isSuperAdmin = roleKeys.includes("super_admin");
  const canAccessSysmgmt = isSuperAdmin || roleKeys.includes("admin_it");
  const canAccessTalentPool = Boolean(authCtx && can(authCtx, "hris.talent_pool.read:all"));
  const canAccessRecruitment = Boolean(
    authCtx &&
      (can(authCtx, "hris.recruitment.read:all") || can(authCtx, "hris.recruitment.review:assigned")),
  );
  const canAccessPayroll = Boolean(authCtx && can(authCtx, "hris.payroll.read:all"));
  const canAccessTataKelola = Boolean(
    authCtx &&
      (can(authCtx, "hris.org.manage:all") ||
        can(authCtx, "hris.payroll.read:all") ||
        can(authCtx, "hris.leave.configure:all")),
  );
  const canAccessOffboardingHr = Boolean(authCtx && can(authCtx, "hris.offboarding.manage:all"));
  const canAccessOffboardingIt = Boolean(
    authCtx && can(authCtx, "hris.offboarding.clearance_it:all"),
  );

  const cookieStore = await cookies();
  const previewCookie = cookieStore.get("pspk_role_view")?.value;
  const activePreviewRole =
    isSuperAdmin &&
    (previewCookie === "admin_hr" || previewCookie === "manager" || previewCookie === "staff")
      ? (previewCookie as RoleViewType)
      : null;

  const effectivePermissions = resolveEffectiveSidebarPermissions({
    roles: roleKeys,
    permissions: authCtx.permissions,
    activePreviewRole,
  });
  const effectivePermissionSet = new Set(effectivePermissions);
  const canReadOwnLeave = hasSidebarPermission(effectivePermissionSet, "hris.leave.read:own");
  const canUseOwnTimesheet = hasSidebarPermission(effectivePermissionSet, [
    "hris.timesheet.read:own",
    "hris.timesheet.create:own",
  ]);
  const canApproveAllLeaves = hasSidebarPermission(effectivePermissionSet, "hris.leave.approve:all");
  const canApproveTeamLeaves = hasSidebarPermission(effectivePermissionSet, "hris.leave.approve:team");
  const canReadAllTimesheets = hasSidebarPermission(effectivePermissionSet, "hris.timesheet.read:all");
  const canReviewTeamTimesheets = hasSidebarPermission(
    effectivePermissionSet,
    "hris.timesheet.review:team",
  );
  const hasLinkedEmployee = Boolean(userProfile?.employee?.id);

  let initialRole: RoleViewType = "staff";
  let roleDisplayName = "Staff";

  if (activePreviewRole) {
    initialRole = activePreviewRole;
    roleDisplayName =
      activePreviewRole === "admin_hr"
        ? "Admin HR (Pratinjau)"
        : activePreviewRole === "manager"
          ? "Manajer (Pratinjau)"
          : "Staf (Pratinjau)";
  } else if (roleKeys.includes("super_admin") || roleKeys.includes("admin_hr")) {
    initialRole = "admin_hr";
    roleDisplayName = roleKeys.includes("super_admin") ? "Super Admin" : "Admin HR";
  } else if (roleKeys.includes("manager")) {
    initialRole = "manager";
    roleDisplayName = "Manajer";
  }

  let isHourlyEmployee = false;
  let pendingTimesheetsCount = 0;
  let pendingLeavesCount = 0;
  let remainingLeaveDays = 12;
  let pendingOffboardingTasksCount = 0;
  let pendingItClearanceCount = 0;

  const currentYear = new Date().getFullYear();

  if (userProfile?.employee?.id) {
    const [activeContract, empTimesheet, balances, defaultAnnualType, offboardingTasks] =
      await Promise.all([
        canUseOwnTimesheet
          ? prisma.employmentContract.findFirst({
              where: {
                employeeId: userProfile.employee.id,
                status: "ACTIVE",
              },
              select: { wageType: true },
              orderBy: { startDate: "desc" },
            })
          : Promise.resolve(null),
        canUseOwnTimesheet
          ? prisma.employee.findUnique({
              where: { id: userProfile.employee.id },
              select: { timesheetEnabled: true },
            })
          : Promise.resolve(null),
        canReadOwnLeave
          ? prisma.leaveBalance.findMany({
              where: {
                employeeId: userProfile.employee.id,
                year: currentYear,
              },
              include: { leaveType: true },
            })
          : Promise.resolve([]),
        canReadOwnLeave
          ? prisma.leaveType.findFirst({
              where: {
                name: { contains: "Tahunan", mode: "insensitive" },
                isActive: true,
              },
              select: { defaultQuotaDays: true },
            })
          : Promise.resolve(null),
        getOffboardingTaskCount(userProfile.employee.id),
      ]);

    pendingOffboardingTasksCount = offboardingTasks.asManager + offboardingTasks.asFinalApprover;

    if (canUseOwnTimesheet) {
      isHourlyEmployee = canUseTimesheet({
        wageType: activeContract?.wageType,
        timesheetEnabled: empTimesheet?.timesheetEnabled,
      });
    }

    if (canReadOwnLeave) {
      const annualBalance =
        balances.find((b) => b.leaveType.name.toLowerCase().includes("tahunan")) || balances[0];
      if (annualBalance) {
        remainingLeaveDays = Math.max(0, annualBalance.quotaDays - Number(annualBalance.usedDays));
      } else if (defaultAnnualType) {
        remainingLeaveDays = defaultAnnualType.defaultQuotaDays;
      }
    }

    if (!canReadAllTimesheets && canReviewTeamTimesheets) {
      pendingTimesheetsCount = await prisma.timesheetReviewer.count({
        where: {
          reviewerId: userProfile.employee.id,
          status: { in: ["PENDING", "IN_REVIEW"] },
          submission: {
            status: { in: ["PENDING", "IN_REVIEW"] },
          },
        },
      });
    }

    if (!canApproveAllLeaves && canApproveTeamLeaves) {
      pendingLeavesCount = await prisma.leaveRequest.count({
        where: {
          status: "PENDING",
          employee: { managerId: userProfile.employee.id },
        },
      });
    }
  }

  if (canReadAllTimesheets) {
    pendingTimesheetsCount = await prisma.timesheetSubmission.count({
      where: {
        status: { in: ["PENDING", "IN_REVIEW"] },
      },
    });
  }

  if (canApproveAllLeaves) {
    pendingLeavesCount = await prisma.leaveRequest.count({
      where: { status: "PENDING" },
    });
  }

  if (canAccessOffboardingIt) {
    pendingItClearanceCount = await prisma.clearanceItem.count({
      where: {
        responsible: "IT",
        status: "PENDING",
        case: {
          status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
        },
      },
    });
  }

  const userData = {
    id: session.user.id,
    name: userProfile?.employee?.fullName || session.user.name || "Pegawai PSPK",
    email: session.user.email,
    image: session.user.image,
    roleName: roleDisplayName,
  };

  return (
    <ShellContainer
      user={userData}
      initialRole={initialRole}
      userPermissions={effectivePermissions}
      hasLinkedEmployee={hasLinkedEmployee}
      employeeCount={activeEmployeeCount}
      pendingLeavesCount={pendingLeavesCount}
      remainingLeaveDays={remainingLeaveDays}
      pendingTimesheetsCount={pendingTimesheetsCount}
      pendingOffboardingTasksCount={pendingOffboardingTasksCount}
      pendingItClearanceCount={pendingItClearanceCount}
      isHourlyEmployee={isHourlyEmployee}
      isSuperAdmin={isSuperAdmin}
      canAccessSysmgmt={canAccessSysmgmt}
      canAccessTalentPool={canAccessTalentPool}
      canAccessRecruitment={canAccessRecruitment}
      canAccessPayroll={canAccessPayroll}
      canAccessTataKelola={canAccessTataKelola}
      canAccessOffboardingHr={canAccessOffboardingHr}
      canAccessOffboardingIt={canAccessOffboardingIt}
      moduleFlags={moduleFlags}
    >
      {children}
    </ShellContainer>
  );
}
