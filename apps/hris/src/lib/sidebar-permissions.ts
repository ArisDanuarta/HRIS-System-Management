import { PERMISSIONS, SYSTEM_ROLES } from "@pspk/rbac";

export type PreviewRoleKey = "admin_hr" | "manager" | "staff";

export type SidebarIconKey =
  | "dashboard"
  | "calendar_range"
  | "users"
  | "network"
  | "briefcase"
  | "folder_search"
  | "calendar_check"
  | "check_square"
  | "calendar_clock"
  | "receipt"
  | "clock"
  | "user_minus"
  | "shield_check"
  | "file_check"
  | "trending_up"
  | "line_chart"
  | "mail"
  | "sliders"
  | "user"
  | "fingerprint"
  | "calendar";

export type SidebarBadgeKind =
  | "employee_count"
  | "pending_leaves"
  | "pending_timesheets"
  | "pending_offboarding"
  | "pending_it_clearance"
  | "remaining_leave";

export interface SidebarNavItem {
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  badgeKind?: SidebarBadgeKind;
  matchPaths?: string[];
}

export interface SidebarSection {
  id: "workspace" | "personal";
  title: string;
  roleBadge?: string;
  items: SidebarNavItem[];
}

export interface BuildSidebarSectionsParams {
  permissions: ReadonlySet<string> | readonly string[];
  showOrgChart?: boolean;
  showPerformance?: boolean;
  showTimesheet?: boolean;
  showTalentPool?: boolean;
  showRecruitment?: boolean;
  isHourlyEmployee?: boolean;
  pendingOffboardingTasksCount?: number;
}

export interface ResolveMobileBottomNavParams {
  permissions: ReadonlySet<string> | readonly string[];
  timesheetEnabled?: boolean;
  isHourlyEmployee?: boolean;
  pendingLeavesCount?: number;
  pendingTimesheetsCount?: number;
  pendingItClearanceCount?: number;
}

export interface MobileNavItemConfig {
  id: string;
  href: string;
  label: string;
  icon: "dashboard" | "fingerprint" | "calendar_check" | "user" | "plus" | "clock" | "shield_check";
  ariaLabel?: string;
  badge?: number;
}

export interface MobileBottomNavPlan {
  leftItems: MobileNavItemConfig[];
  rightItems: MobileNavItemConfig[];
  centerAction: MobileNavItemConfig;
}

export interface ResolveSidebarPermissionsParams {
  roles: readonly string[];
  permissions: ReadonlySet<string> | Iterable<string>;
  activePreviewRole?: PreviewRoleKey | null;
}

/**
 * Menghitung daftar izin efektif untuk navigasi HRIS.
 * Jika `super_admin` mengaktifkan mode pratinjau peran (`pspk_role_view`),
 * izin yang dipakai berasal dari definisi `SYSTEM_ROLES` peran pratinjau tersebut.
 */
export function resolveEffectiveSidebarPermissions({
  roles,
  permissions,
  activePreviewRole,
}: ResolveSidebarPermissionsParams): string[] {
  const isSuperAdmin = roles.includes("super_admin");

  if (isSuperAdmin && activePreviewRole) {
    const previewRoleDef = SYSTEM_ROLES.find((r) => r.key === activePreviewRole);
    if (previewRoleDef) {
      return Array.from(new Set<string>(previewRoleDef.permissions));
    }
  }

  if (isSuperAdmin) {
    const allKeys = new Set<string>(PERMISSIONS.map((p) => p.key));
    for (const perm of permissions) {
      allKeys.add(perm);
    }
    return Array.from(allKeys);
  }

  return Array.from(new Set<string>(permissions));
}

function matchesPermissionKey(permissionSet: ReadonlySet<string>, requiredKey: string): boolean {
  if (permissionSet.has(requiredKey)) {
    return true;
  }

  // Selaras dengan @pspk/rbac `can()`: cakupan `:all` mencakup `:team` dan `:own`
  if (/:(own|team)$/.test(requiredKey)) {
    const basePermission = requiredKey.replace(/:(all|team|own)$/, "");
    if (permissionSet.has(`${basePermission}:all`)) {
      return true;
    }
  }

  return false;
}

/**
 * Memeriksa apakah himpunan izin pengguna memenuhi syarat izin suatu item navigasi.
 */
export function hasSidebarPermission(
  permissionSet: ReadonlySet<string>,
  required: string | readonly string[],
  mode: "any" | "all" = "any",
): boolean {
  const list = typeof required === "string" ? [required] : required;
  if (list.length === 0) return true;

  if (mode === "all") {
    return list.every((key) => matchesPermissionKey(permissionSet, key));
  }

  return list.some((key) => matchesPermissionKey(permissionSet, key));
}

function toPermissionSet(permissions: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  return permissions instanceof Set ? permissions : new Set(permissions);
}

/**
 * Menyusun daftar grup dan item sidebar HRIS secara deklaratif berdasarkan izin efektif pengguna.
 * Grup yang tidak memiliki item otomatis disembunyikan.
 */
export function buildSidebarSections({
  permissions,
  showOrgChart = true,
  showPerformance = true,
  showTimesheet = true,
  showTalentPool = false,
  showRecruitment = false,
  isHourlyEmployee = false,
  pendingOffboardingTasksCount = 0,
}: BuildSidebarSectionsParams): SidebarSection[] {
  const permSet = toPermissionSet(permissions);
  const has = (req: string | readonly string[]) => hasSidebarPermission(permSet, req, "any");

  const hasFullDirectory = has([
    "hris.employee.write:all",
    "hris.contract.read:all",
    "hris.org.manage:all",
  ]);
  // Pakai pengecekan eksak :team agar admin_it (yang punya employee.read:all untuk SysMgmt) tidak terbaca sebagai Manajer
  const hasTeamDirectory = !hasFullDirectory && permSet.has("hris.employee.read:team");
  const hasAllAttendance = has("hris.attendance.read:all");
  const hasTeamLeaveApproval = !hasAllAttendance && has("hris.leave.approve:team");
  const hasTeamAttendance = !hasAllAttendance && has("hris.attendance.read:team");
  const hasOrgPerformance = has("hris.performance.manage:all");
  const hasTeamPerformance =
    !hasOrgPerformance && has(["hris.performance.read:team", "hris.performance.review:team"]);
  const hasBroadcastAll = has("hris.broadcast.send:all");
  const hasBroadcastTeam = !hasBroadcastAll && has("hris.broadcast.send:team");

  const isOrgManagerView = has([
    "hris.employee.write:all",
    "hris.payroll.read:all",
    "hris.org.manage:all",
    "hris.offboarding.manage:all",
  ]);
  const isTeamManagerView =
    !isOrgManagerView &&
    (permSet.has("hris.employee.read:team") ||
      has(["hris.leave.approve:team", "hris.timesheet.review:team"]));
  const isItAdminView =
    !isOrgManagerView && !isTeamManagerView && has("hris.offboarding.clearance_it:all");

  const workspaceHeader = isOrgManagerView
    ? { title: "Manajemen Organisasi", roleBadge: "HR ADMIN" }
    : isTeamManagerView
      ? { title: "Manajemen Tim", roleBadge: "MANAJER" }
      : isItAdminView
        ? { title: "Administrasi IT", roleBadge: "ADMIN IT" }
        : { title: "Ringkasan", roleBadge: "STAFF" };

  const workspaceItems: SidebarNavItem[] = [
    {
      id: "dashboard",
      href: "/dashboard",
      label: "Beranda",
      icon: "dashboard",
    },
  ];

  if (has("hris.calendar.read:own")) {
    workspaceItems.push({
      id: "kalender",
      href: "/kalender",
      label: "Kalender Kerja",
      icon: "calendar_range",
    });
  }

  if (hasFullDirectory) {
    workspaceItems.push({
      id: "karyawan",
      href: "/karyawan",
      label: "Direktori Pegawai",
      icon: "users",
      badgeKind: "employee_count",
    });
  } else if (hasTeamDirectory) {
    workspaceItems.push({
      id: "karyawan-tim",
      href: "/karyawan?view=team",
      label: "Tim Saya",
      icon: "users",
    });
  }

  if (showOrgChart) {
    workspaceItems.push({
      id: "struktur",
      href: "/karyawan/struktur",
      label: "Bagan Organisasi",
      icon: "network",
    });
  }

  if (showRecruitment && has(["hris.recruitment.read:all", "hris.recruitment.review:assigned"])) {
    workspaceItems.push({
      id: "rekrutmen",
      href: "/rekrutmen",
      label: "Rekrutmen",
      icon: "briefcase",
    });
  }

  if (showTalentPool && has("hris.talent_pool.read:all")) {
    workspaceItems.push({
      id: "cv-vault",
      href: "/cv-vault",
      label: "Arsip CV",
      icon: "folder_search",
    });
  }

  if (hasAllAttendance) {
    workspaceItems.push({
      id: "absensi-rekap-hr",
      href: "/absensi/rekap",
      label: "Presensi Pegawai",
      icon: "calendar_check",
      badgeKind: "pending_leaves",
      matchPaths: ["/absensi/rekap", "/cuti/persetujuan", "/cuti/pengaturan"],
    });
  } else {
    if (hasTeamLeaveApproval) {
      workspaceItems.push({
        id: "cuti-persetujuan",
        href: "/cuti/persetujuan",
        label: "Persetujuan Cuti",
        icon: "check_square",
        badgeKind: "pending_leaves",
      });
    }
    if (hasTeamAttendance) {
      workspaceItems.push({
        id: "absensi-rekap-tim",
        href: "/absensi/rekap",
        label: "Presensi Tim",
        icon: "calendar_clock",
      });
    }
  }

  if (has("hris.payroll.read:all")) {
    workspaceItems.push({
      id: "payroll",
      href: "/payroll",
      label: "Penggajian",
      icon: "receipt",
    });
  }

  if (showTimesheet && has(["hris.timesheet.read:all", "hris.timesheet.review:team"])) {
    workspaceItems.push({
      id: "timesheet-persetujuan",
      href: "/timesheet/persetujuan",
      label: "Persetujuan Timesheet",
      icon: "clock",
      badgeKind: "pending_timesheets",
    });
  }

  if (has("hris.offboarding.manage:all")) {
    workspaceItems.push({
      id: "offboarding-hr",
      href: "/offboarding",
      label: "Offboarding",
      icon: "user_minus",
    });
  }

  if (has("hris.offboarding.clearance_it:all")) {
    workspaceItems.push({
      id: "offboarding-it",
      href: "/offboarding/tugas-it",
      label: "Tugas IT Offboarding",
      icon: "shield_check",
      badgeKind: "pending_it_clearance",
    });
  }

  if (pendingOffboardingTasksCount > 0) {
    workspaceItems.push({
      id: "persetujuan-offboarding",
      href: "/persetujuan-offboarding",
      label: "Persetujuan Offboarding",
      icon: "file_check",
      badgeKind: "pending_offboarding",
    });
  }

  if (showPerformance && hasOrgPerformance) {
    workspaceItems.push({
      id: "kinerja-org",
      href: "/kinerja",
      label: "Kinerja Organisasi",
      icon: "trending_up",
    });
  } else if (showPerformance && hasTeamPerformance) {
    workspaceItems.push({
      id: "kinerja-tim",
      href: "/kinerja",
      label: "Kinerja Tim",
      icon: "line_chart",
    });
  }

  if (hasBroadcastAll) {
    workspaceItems.push({
      id: "komunikasi-all",
      href: "/komunikasi/baru",
      label: "Pengumuman Email",
      icon: "mail",
      matchPaths: ["/komunikasi"],
    });
  } else if (hasBroadcastTeam) {
    workspaceItems.push({
      id: "komunikasi-tim",
      href: "/komunikasi/baru",
      label: "Kirim Email Tim",
      icon: "mail",
      matchPaths: ["/komunikasi"],
    });
  }

  if (has(["hris.org.manage:all", "hris.payroll.read:all", "hris.leave.configure:all"])) {
    workspaceItems.push({
      id: "tata-kelola",
      href: "/tata-kelola",
      label: "Tata Kelola HR",
      icon: "sliders",
    });
  }

  const personalItems: SidebarNavItem[] = [
    {
      id: "profil",
      href: "/profil",
      label: "Profil Saya",
      icon: "user",
    },
  ];

  if (has(["hris.attendance.read:own", "hris.attendance.checkin:own"])) {
    personalItems.push({
      id: "absensi-saya",
      href: "/absensi",
      label: "Presensi Saya",
      icon: "fingerprint",
    });
  }

  if (has("hris.leave.read:own")) {
    personalItems.push({
      id: "cuti-saya",
      href: "/cuti",
      label: "Cuti Saya",
      icon: "calendar",
      badgeKind: "remaining_leave",
    });
  }

  if (has("hris.payslip.read:own")) {
    personalItems.push({
      id: "slip-gaji",
      href: "/slip-gaji",
      label: "Slip Gaji",
      icon: "receipt",
    });
    personalItems.push({
      id: "panduan-pajak",
      href: "/panduan-pajak",
      label: "Panduan Pajak",
      icon: "check_square",
    });
  }

  if (has("hris.offboarding.request:own")) {
    personalItems.push({
      id: "resign-saya",
      href: "/resign-saya",
      label: "Resign Saya",
      icon: "user_minus",
    });
  }

  if (
    showTimesheet &&
    isHourlyEmployee &&
    has(["hris.timesheet.read:own", "hris.timesheet.create:own"])
  ) {
    personalItems.push({
      id: "timesheet-saya",
      href: "/timesheet",
      label: "Timesheet Saya",
      icon: "clock",
    });
  }

  if (
    showPerformance &&
    !hasOrgPerformance &&
    !hasTeamPerformance &&
    has("hris.performance.read:own")
  ) {
    personalItems.push({
      id: "kinerja-saya",
      href: "/kinerja",
      label: "Kinerja Saya",
      icon: "line_chart",
    });
  }

  const sections: SidebarSection[] = [];
  if (workspaceItems.length > 0) {
    sections.push({
      id: "workspace",
      title: workspaceHeader.title,
      roleBadge: workspaceHeader.roleBadge,
      items: workspaceItems,
    });
  }
  if (personalItems.length > 0) {
    sections.push({
      id: "personal",
      title: "Layanan Mandiri",
      items: personalItems,
    });
  }

  return sections;
}

/**
 * Menyusun item navigasi bawah mobile berdasarkan izin efektif pengguna.
 */
export function resolveMobileBottomNavPlan({
  permissions,
  timesheetEnabled = true,
  isHourlyEmployee = false,
  pendingLeavesCount = 0,
  pendingTimesheetsCount = 0,
  pendingItClearanceCount = 0,
}: ResolveMobileBottomNavParams): MobileBottomNavPlan {
  const permSet = toPermissionSet(permissions);
  const has = (req: string | readonly string[]) => hasSidebarPermission(permSet, req, "any");

  const leftItems: MobileNavItemConfig[] = [
    {
      id: "dashboard",
      href: "/dashboard",
      label: "Beranda",
      icon: "dashboard",
    },
  ];

  if (has(["hris.attendance.read:own", "hris.attendance.checkin:own"])) {
    leftItems.push({
      id: "absensi",
      href: "/absensi",
      label: "Presensi",
      icon: "fingerprint",
    });
  }

  const isLeaveReviewer = has(["hris.leave.approve:all", "hris.leave.approve:team"]);
  const isTimesheetReviewer = has(["hris.timesheet.read:all", "hris.timesheet.review:team"]);
  const canOwnTimesheet =
    timesheetEnabled &&
    isHourlyEmployee &&
    has(["hris.timesheet.read:own", "hris.timesheet.create:own"]);
  const canCreateLeave = has("hris.leave.create:own");
  const canItClearance = has("hris.offboarding.clearance_it:all");
  const canReadAllAttendance = has("hris.attendance.read:all");
  const canReadOwnCalendar = has("hris.calendar.read:own");

  const centerAction: MobileNavItemConfig = canOwnTimesheet
    ? {
        id: "center-timesheet",
        href: "/timesheet",
        label: "Timesheet",
        ariaLabel: "Tambah Catatan Timesheet",
        icon: "plus",
        badge: 0,
      }
    : timesheetEnabled && isTimesheetReviewer
      ? {
          id: "center-timesheet-review",
          href: "/timesheet/persetujuan",
          label: "Timesheet",
          ariaLabel: "Persetujuan Timesheet",
          icon: "clock",
          badge: pendingTimesheetsCount,
        }
      : canCreateLeave
        ? {
            id: "center-leave",
            href: "/cuti/ajukan",
            label: "Ajukan Cuti",
            ariaLabel: "Ajukan Cuti Baru",
            icon: "plus",
            badge: 0,
          }
        : isLeaveReviewer
          ? {
              id: "center-leave-review",
              href: "/cuti/persetujuan",
              label: "Persetujuan",
              ariaLabel: "Persetujuan Cuti",
              icon: "calendar_check",
              badge: pendingLeavesCount,
            }
          : canReadAllAttendance
            ? {
                id: "center-attendance-recap",
                href: "/absensi/rekap",
                label: "Presensi Tim",
                ariaLabel: "Rekap Presensi Pegawai",
                icon: "fingerprint",
                badge: 0,
              }
            : canItClearance
              ? {
                  id: "center-it-offboarding",
                  href: "/offboarding/tugas-it",
                  label: "Tugas IT",
                  ariaLabel: "Tugas IT Offboarding",
                  icon: "shield_check",
                  badge: pendingItClearanceCount,
                }
              : canReadOwnCalendar
                ? {
                    id: "center-calendar",
                    href: "/kalender",
                    label: "Kalender",
                    ariaLabel: "Kalender Kerja",
                    icon: "clock",
                    badge: 0,
                  }
                : {
                    id: "center-profile",
                    href: "/profil",
                    label: "Profil",
                    ariaLabel: "Profil Saya",
                    icon: "user",
                    badge: 0,
                  };

  const rightItems: MobileNavItemConfig[] = [];
  if (has("hris.leave.read:own")) {
    rightItems.push({
      id: "cuti",
      href: "/cuti",
      label: "Cuti",
      icon: "calendar_check",
      badge: isLeaveReviewer && pendingLeavesCount > 0 ? pendingLeavesCount : undefined,
    });
  }

  if (centerAction.href !== "/profil") {
    rightItems.push({
      id: "profil",
      href: "/profil",
      label: "Profil",
      icon: "user",
    });
  }

  return {
    leftItems,
    rightItems,
    centerAction,
  };
}
