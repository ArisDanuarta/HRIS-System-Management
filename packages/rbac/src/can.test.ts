import { describe, it, expect } from "vitest";
import { can, assertCan, AuthContext, ForbiddenError } from "./can";

describe("RBAC can() & assertCan()", () => {
  const staffContext: AuthContext = {
    userId: "u-staff-1",
    employeeId: "emp-staff-1",
    roles: ["staff"],
    permissions: new Set(["hris.leave.read:own", "hris.leave.create:own"]),
  };

  const managerContext: AuthContext = {
    userId: "u-mgr-1",
    employeeId: "emp-mgr-1",
    roles: ["manager"],
    permissions: new Set([
      "hris.leave.read:own",
      "hris.leave.read:team",
      "hris.leave.approve:team",
    ]),
  };

  const adminContext: AuthContext = {
    userId: "u-admin-1",
    employeeId: "emp-admin-1",
    roles: ["admin_hr"],
    permissions: new Set(["hris.leave.read:all", "hris.leave.approve:all"]),
  };

  it("permits staff to read their own leave", () => {
    expect(can(staffContext, "hris.leave.read", { ownerEmployeeId: "emp-staff-1" })).toBe(true);
  });

  it("denies staff from reading other employees leave", () => {
    expect(can(staffContext, "hris.leave.read", { ownerEmployeeId: "emp-other" })).toBe(false);
  });

  it("permits manager to approve direct report leave", () => {
    expect(
      can(managerContext, "hris.leave.approve", {
        ownerEmployeeId: "emp-staff-1",
        managerEmployeeId: "emp-mgr-1",
      }),
    ).toBe(true);
  });

  it("denies manager from approving non-team leave", () => {
    expect(
      can(managerContext, "hris.leave.approve", {
        ownerEmployeeId: "emp-other",
        managerEmployeeId: "emp-other-mgr",
      }),
    ).toBe(false);
  });

  it("permits admin with :all scope unconditionally", () => {
    expect(can(adminContext, "hris.leave.read", { ownerEmployeeId: "emp-any" })).toBe(true);
    expect(can(adminContext, "hris.leave.approve", { ownerEmployeeId: "emp-any" })).toBe(true);
  });

  it("assertCan throws ForbiddenError on unauthorized access", () => {
    expect(() => {
      assertCan(staffContext, "hris.leave.approve", { ownerEmployeeId: "emp-other" });
    }).toThrowError(ForbiddenError);
  });

  it("evaluates resource ownership/team even when :own or :team suffix is passed explicitly", () => {
    expect(can(staffContext, "hris.leave.read:own", { ownerEmployeeId: "emp-staff-1" })).toBe(true);
    expect(can(staffContext, "hris.leave.read:own", { ownerEmployeeId: "emp-other" })).toBe(false);
    expect(can(staffContext, "hris.leave.read:own", { ownerEmployeeId: null })).toBe(false);
    expect(can(staffContext, "hris.leave.read:own")).toBe(true);

    expect(
      can(managerContext, "hris.leave.approve:team", { managerEmployeeId: "emp-mgr-1" }),
    ).toBe(true);
    expect(
      can(managerContext, "hris.leave.approve:team", { managerEmployeeId: "emp-other-mgr" }),
    ).toBe(false);
    expect(can(managerContext, "hris.leave.approve:team")).toBe(true);

    // :all scope should still grant access when caller checks with :own/:team and a resource
    expect(can(adminContext, "hris.leave.read:own", { ownerEmployeeId: "emp-other" })).toBe(true);
  });

  describe("System Management RBAC Permissions", () => {
    const itAdminContext: AuthContext = {
      userId: "u-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set([
        "sysmgmt.dashboard.read:all",
        "sysmgmt.user.read:all",
        "sysmgmt.user.manage:all",
        "sysmgmt.role.read:all",
        "sysmgmt.role.manage:all",
      ]),
    };

    const superAdminContext: AuthContext = {
      userId: "u-super-1",
      employeeId: null,
      roles: ["super_admin"],
      permissions: new Set(),
    };

    it("permits Admin IT to manage users and view role matrix", () => {
      expect(can(itAdminContext, "sysmgmt.user.manage")).toBe(true);
      expect(can(itAdminContext, "sysmgmt.role.read")).toBe(true);
      expect(can(itAdminContext, "sysmgmt.role.manage")).toBe(true);
    });

    it("permits Super Admin to perform all sysmgmt operations via wildcard/shortcut", () => {
      expect(can(superAdminContext, "sysmgmt.user.manage")).toBe(true);
      expect(can(superAdminContext, "sysmgmt.role.manage")).toBe(true);
      expect(can(superAdminContext, "sysmgmt.role.read")).toBe(true);
    });

    it("denies Staff and HR Admin from managing IT roles in system management", () => {
      expect(can(staffContext, "sysmgmt.user.manage")).toBe(false);
      expect(can(staffContext, "sysmgmt.role.manage")).toBe(false);
      expect(can(adminContext, "sysmgmt.role.manage")).toBe(false);

      expect(() => {
        assertCan(staffContext, "sysmgmt.role.manage");
      }).toThrowError(ForbiddenError);
    });
  });

  describe("Broadcast Email RBAC Permissions", () => {
    const hrAdminBroadcastCtx: AuthContext = {
      userId: "u-hr-1",
      employeeId: "emp-hr-1",
      roles: ["admin_hr"],
      permissions: new Set([
        "hris.broadcast.send:all",
        "hris.broadcast.read:all",
        "hris.broadcast.read:own",
      ]),
    };

    const managerBroadcastCtx: AuthContext = {
      userId: "u-mgr-1",
      employeeId: "emp-mgr-1",
      roles: ["manager"],
      permissions: new Set([
        "hris.broadcast.send:team",
        "hris.broadcast.read:team",
        "hris.broadcast.read:own",
      ]),
    };

    const staffBroadcastCtx: AuthContext = {
      userId: "u-staff-1",
      employeeId: "emp-staff-1",
      roles: ["staff"],
      permissions: new Set(["hris.broadcast.read:own"]),
    };

    it("permits Admin HR to send broadcast email to all employees", () => {
      expect(can(hrAdminBroadcastCtx, "hris.broadcast.send")).toBe(true);
      expect(can(hrAdminBroadcastCtx, "hris.broadcast.read")).toBe(true);
    });

    it("permits Manager to send broadcast only when scoped to team", () => {
      // Manager has send:team
      expect(
        can(managerBroadcastCtx, "hris.broadcast.send", {
          managerEmployeeId: "emp-mgr-1",
        }),
      ).toBe(true);
      // Denied if target is outside team
      expect(
        can(managerBroadcastCtx, "hris.broadcast.send", {
          managerEmployeeId: "emp-other-mgr",
        }),
      ).toBe(false);
      // Denied without team context
      expect(can(managerBroadcastCtx, "hris.broadcast.send")).toBe(false);
    });

    it("denies Staff from sending broadcast emails", () => {
      expect(can(staffBroadcastCtx, "hris.broadcast.send")).toBe(false);
      expect(() => {
        assertCan(staffBroadcastCtx, "hris.broadcast.send");
      }).toThrowError(ForbiddenError);
    });
  });

  describe("System Management: Credentials & Account Vault", () => {
    const itAdminCtx: AuthContext = {
      userId: "u-it-1",
      employeeId: "emp-it-1",
      roles: ["admin_it"],
      permissions: new Set([
        "sysmgmt.credential.read:all",
        "sysmgmt.credential.manage:all",
        "sysmgmt.credential.reveal:all",
      ]),
    };

    const staffCtx: AuthContext = {
      userId: "u-staff-1",
      employeeId: "emp-staff-1",
      roles: ["staff"],
      permissions: new Set(["sysmgmt.asset.read:own"]),
    };

    it("permits Admin IT to read, manage, and reveal credentials", () => {
      expect(can(itAdminCtx, "sysmgmt.credential.read:all")).toBe(true);
      expect(can(itAdminCtx, "sysmgmt.credential.manage:all")).toBe(true);
      expect(can(itAdminCtx, "sysmgmt.credential.reveal:all")).toBe(true);
    });

    it("denies staff from accessing credential vault", () => {
      expect(can(staffCtx, "sysmgmt.credential.read:all")).toBe(false);
      expect(can(staffCtx, "sysmgmt.credential.manage:all")).toBe(false);
      expect(can(staffCtx, "sysmgmt.credential.reveal:all")).toBe(false);
      expect(() => assertCan(staffCtx, "sysmgmt.credential.read:all")).toThrowError(
        ForbiddenError,
      );
    });
  });
});
