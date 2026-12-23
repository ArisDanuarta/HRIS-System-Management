import { describe, it, expect } from "vitest";
import { SYSTEM_ROLES } from "@pspk/rbac";
import {
  resolveEffectiveSidebarPermissions,
  hasSidebarPermission,
  buildSidebarSections,
  resolveMobileBottomNavPlan,
} from "./sidebar-permissions";

function getRolePerms(roleKey: string): Set<string> {
  const role = SYSTEM_ROLES.find((r) => r.key === roleKey);
  if (!role) throw new Error(`Role ${roleKey} tidak ditemukan`);
  return new Set<string>(role.permissions);
}

function getAllHrefs(roleKey: string | string[], extra?: { isHourlyEmployee?: boolean }) {
  const roleList = Array.isArray(roleKey) ? roleKey : [roleKey];
  const merged = new Set<string>();
  for (const r of roleList) {
    for (const p of getRolePerms(r)) {
      merged.add(p);
    }
  }
  const effective = resolveEffectiveSidebarPermissions({
    roles: roleList,
    permissions: merged,
  });
  const sections = buildSidebarSections({
    permissions: effective,
    showOrgChart: true,
    showPerformance: true,
    showTimesheet: true,
    showTalentPool: true,
    showRecruitment: true,
    isHourlyEmployee: extra?.isHourlyEmployee ?? false,
  });
  return {
    sections,
    hrefs: sections.flatMap((s) => s.items.map((i) => i.href)),
    labels: sections.flatMap((s) => s.items.map((i) => i.label)),
  };
}

describe("sidebar-permissions", () => {
  it("admin_it murni tidak memiliki izin cuti pribadi, slip gaji pribadi, dan kalender", () => {
    const perms = resolveEffectiveSidebarPermissions({
      roles: ["admin_it"],
      permissions: getRolePerms("admin_it"),
    });
    const set = new Set(perms);

    expect(hasSidebarPermission(set, "hris.leave.read:own")).toBe(false);
    expect(hasSidebarPermission(set, "hris.payslip.read:own")).toBe(false);
    expect(hasSidebarPermission(set, "hris.calendar.read:own")).toBe(false);

    expect(hasSidebarPermission(set, "hris.employee.read:all")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.clearance_it:all")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.request:own")).toBe(true);
    expect(hasSidebarPermission(set, ["hris.attendance.read:own", "hris.attendance.checkin:own"])).toBe(
      true,
    );
  });

  it("buildSidebarSections: akun admin_it saja tidak menampilkan Cuti Saya, Slip Gaji, Panduan Pajak, Kalender, atau Kinerja", () => {
    const { sections, hrefs } = getAllHrefs("admin_it");

    expect(hrefs).not.toContain("/cuti");
    expect(hrefs).not.toContain("/slip-gaji");
    expect(hrefs).not.toContain("/panduan-pajak");
    expect(hrefs).not.toContain("/kalender");
    expect(hrefs).not.toContain("/kinerja");
    expect(hrefs).not.toContain("/karyawan");
    expect(hrefs).not.toContain("/karyawan?view=team");

    expect(hrefs).toContain("/dashboard");
    expect(hrefs).toContain("/offboarding/tugas-it");
    expect(hrefs).toContain("/profil");
    expect(hrefs).toContain("/absensi");
    expect(hrefs).toContain("/resign-saya");
    expect(sections[0]?.roleBadge).toBe("ADMIN IT");
  });

  it("buildSidebarSections: akun admin_it + staff menampilkan Cuti Saya, Slip Gaji, sekaligus Tugas IT Offboarding", () => {
    const { hrefs } = getAllHrefs(["admin_it", "staff"]);

    expect(hrefs).toContain("/cuti");
    expect(hrefs).toContain("/slip-gaji");
    expect(hrefs).toContain("/kalender");
    expect(hrefs).toContain("/kinerja");
    expect(hrefs).toContain("/offboarding/tugas-it");
    expect(hrefs).toContain("/profil");
  });

  it("buildSidebarSections: staff, manager, admin_hr, dan super_admin sesuai izin di roles.ts", () => {
    const staff = getAllHrefs("staff");
    expect(staff.hrefs).toContain("/cuti");
    expect(staff.hrefs).toContain("/slip-gaji");
    expect(staff.hrefs).toContain("/kalender");
    expect(staff.hrefs).toContain("/kinerja");
    expect(staff.hrefs).not.toContain("/karyawan");
    expect(staff.hrefs).not.toContain("/payroll");

    const manager = getAllHrefs("manager");
    expect(manager.hrefs).toContain("/karyawan?view=team");
    expect(manager.hrefs).toContain("/cuti/persetujuan");
    expect(manager.hrefs).toContain("/absensi/rekap");
    expect(manager.hrefs).toContain("/timesheet/persetujuan");
    expect(manager.hrefs).toContain("/cuti");
    expect(manager.hrefs).toContain("/slip-gaji");
    expect(manager.labels).toContain("Kinerja Tim");

    const adminHr = getAllHrefs("admin_hr");
    expect(adminHr.hrefs).toContain("/karyawan");
    expect(adminHr.hrefs).toContain("/absensi/rekap");
    expect(adminHr.hrefs).toContain("/payroll");
    expect(adminHr.hrefs).toContain("/offboarding");
    expect(adminHr.hrefs).toContain("/tata-kelola");
    expect(adminHr.hrefs).toContain("/cuti");
    expect(adminHr.hrefs).toContain("/slip-gaji");
    expect(adminHr.hrefs).not.toContain("/offboarding/tugas-it");
    expect(adminHr.labels).toContain("Kinerja Organisasi");

    const superAdmin = getAllHrefs("super_admin");
    expect(superAdmin.hrefs).toContain("/payroll");
    expect(superAdmin.hrefs).toContain("/offboarding");
    expect(superAdmin.hrefs).toContain("/offboarding/tugas-it");
    expect(superAdmin.hrefs).toContain("/cuti");
    expect(superAdmin.hrefs).toContain("/slip-gaji");
  });

  it("super_admin preview mode mengikuti SYSTEM_ROLES peran pratinjau", () => {
    const staffPreviewPerms = resolveEffectiveSidebarPermissions({
      roles: ["super_admin"],
      permissions: getRolePerms("super_admin"),
      activePreviewRole: "staff",
    });
    const staffPreview = buildSidebarSections({
      permissions: staffPreviewPerms,
      showOrgChart: true,
      showPerformance: true,
      showTimesheet: true,
    });
    const hrefs = staffPreview.flatMap((s) => s.items.map((i) => i.href));
    expect(hrefs).toContain("/cuti");
    expect(hrefs).toContain("/slip-gaji");
    expect(hrefs).not.toContain("/payroll");
    expect(hrefs).not.toContain("/offboarding");
  });

  it("resolveMobileBottomNavPlan menyembunyikan tab Cuti dan tombol Ajukan Cuti bagi admin_it murni", () => {
    const itNav = resolveMobileBottomNavPlan({
      permissions: getRolePerms("admin_it"),
      pendingItClearanceCount: 2,
    });
    expect(itNav.rightItems.map((i) => i.href)).toEqual(["/profil"]);
    expect(itNav.centerAction.href).toBe("/offboarding/tugas-it");
    expect(itNav.centerAction.badge).toBe(2);

    const staffNav = resolveMobileBottomNavPlan({
      permissions: getRolePerms("staff"),
    });
    expect(staffNav.rightItems.map((i) => i.href)).toEqual(["/cuti", "/profil"]);
    expect(staffNav.centerAction.href).toBe("/cuti/ajukan");

    const itPlusStaffNav = resolveMobileBottomNavPlan({
      permissions: new Set([...getRolePerms("admin_it"), ...getRolePerms("staff")]),
    });
    expect(itPlusStaffNav.rightItems.map((i) => i.href)).toEqual(["/cuti", "/profil"]);
    expect(itPlusStaffNav.centerAction.href).toBe("/cuti/ajukan");

    // admin_hr saat modul timesheet nonaktif tidak boleh menduplikasi /profil
    const hrNoTimesheetNav = resolveMobileBottomNavPlan({
      permissions: getRolePerms("admin_hr"),
      timesheetEnabled: false,
      pendingLeavesCount: 3,
    });
    expect(hrNoTimesheetNav.centerAction.href).toBe("/cuti/persetujuan");
    expect(hrNoTimesheetNav.centerAction.badge).toBe(3);
    expect(hrNoTimesheetNav.rightItems.map((i) => i.href)).toEqual(["/cuti", "/profil"]);

    // pegawai per jam aktif di timesheet
    const hourlyStaffNav = resolveMobileBottomNavPlan({
      permissions: getRolePerms("staff"),
      timesheetEnabled: true,
      isHourlyEmployee: true,
    });
    expect(hourlyStaffNav.centerAction.href).toBe("/timesheet");

    // manajer dengan antrean timesheet
    const managerNav = resolveMobileBottomNavPlan({
      permissions: getRolePerms("manager"),
      pendingTimesheetsCount: 4,
      pendingLeavesCount: 2,
    });
    expect(managerNav.centerAction.href).toBe("/timesheet/persetujuan");
    expect(managerNav.centerAction.badge).toBe(4);
    expect(managerNav.rightItems.find((i) => i.href === "/cuti")?.badge).toBe(2);
  });

  it("buildSidebarSections menampilkan Persetujuan Offboarding bila pendingOffboardingTasksCount > 0", () => {
    const sections = buildSidebarSections({
      permissions: getRolePerms("staff"),
      pendingOffboardingTasksCount: 2,
    });
    const hrefs = sections.flatMap((s) => s.items.map((i) => i.href));
    expect(hrefs).toContain("/persetujuan-offboarding");
  });
});
