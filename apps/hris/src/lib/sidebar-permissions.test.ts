import { describe, it, expect } from "vitest";
import { SYSTEM_ROLES } from "@pspk/rbac";
import {
  resolveEffectiveSidebarPermissions,
  hasSidebarPermission,
} from "./sidebar-permissions";

function getRolePerms(roleKey: string): Set<string> {
  const role = SYSTEM_ROLES.find((r) => r.key === roleKey);
  if (!role) throw new Error(`Role ${roleKey} tidak ditemukan`);
  return new Set<string>(role.permissions);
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

    // Izin yang memang dimiliki admin_it di roles.ts tetap tersedia
    expect(hasSidebarPermission(set, "hris.employee.read:all")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.clearance_it:all")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.request:own")).toBe(true);
    expect(hasSidebarPermission(set, ["hris.attendance.read:own", "hris.attendance.checkin:own"])).toBe(
      true,
    );
  });

  it("kombinasi admin_it + staff memiliki izin pribadi sekaligus izin IT", () => {
    const combined = new Set<string>([
      ...getRolePerms("admin_it"),
      ...getRolePerms("staff"),
    ]);
    const perms = resolveEffectiveSidebarPermissions({
      roles: ["admin_it", "staff"],
      permissions: combined,
    });
    const set = new Set(perms);

    expect(hasSidebarPermission(set, "hris.leave.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.payslip.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.calendar.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.clearance_it:all")).toBe(true);
  });

  it("admin_hr mencakup izin pribadi lewat scope :all (selaras dengan can.ts)", () => {
    const perms = resolveEffectiveSidebarPermissions({
      roles: ["admin_hr"],
      permissions: getRolePerms("admin_hr"),
    });
    const set = new Set(perms);

    expect(hasSidebarPermission(set, "hris.leave.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.payslip.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.attendance.read:own")).toBe(true);
    expect(hasSidebarPermission(set, "hris.payroll.read:all")).toBe(true);
    expect(hasSidebarPermission(set, "hris.offboarding.clearance_it:all")).toBe(false);
  });

  it("super_admin memakai seluruh permission, dan mengikuti SYSTEM_ROLES saat preview aktif", () => {
    const fullSet = new Set(
      resolveEffectiveSidebarPermissions({
        roles: ["super_admin"],
        permissions: new Set<string>(),
      }),
    );
    expect(hasSidebarPermission(fullSet, "hris.payroll.read:all")).toBe(true);
    expect(hasSidebarPermission(fullSet, "hris.offboarding.clearance_it:all")).toBe(true);

    const staffPreviewSet = new Set(
      resolveEffectiveSidebarPermissions({
        roles: ["super_admin"],
        permissions: getRolePerms("super_admin"),
        activePreviewRole: "staff",
      }),
    );
    expect(hasSidebarPermission(staffPreviewSet, "hris.leave.read:own")).toBe(true);
    expect(hasSidebarPermission(staffPreviewSet, "hris.payroll.read:all")).toBe(false);
    expect(hasSidebarPermission(staffPreviewSet, "hris.offboarding.manage:all")).toBe(false);
  });

  it("non-super_admin mengabaikan activePreviewRole", () => {
    const perms = resolveEffectiveSidebarPermissions({
      roles: ["admin_it"],
      permissions: getRolePerms("admin_it"),
      activePreviewRole: "admin_hr",
    });
    const set = new Set(perms);

    expect(hasSidebarPermission(set, "hris.payroll.read:all")).toBe(false);
    expect(hasSidebarPermission(set, "hris.leave.read:own")).toBe(false);
  });
});
