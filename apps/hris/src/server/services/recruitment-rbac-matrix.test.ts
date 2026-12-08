import { describe, it, expect } from "vitest";
import { AuthContext, can, SYSTEM_ROLES } from "@pspk/rbac";

function makeCtx(role: string, permissions: string[]): AuthContext {
  return {
    userId: `user-${role}`,
    employeeId: `emp-${role}`,
    roles: [role],
    permissions: new Set(permissions),
  };
}

function getSystemPermissions(roleKey: string): string[] {
  return SYSTEM_ROLES.find((r) => r.key === roleKey)?.permissions ?? [];
}

describe("Matriks Izin Akses Rekrutmen & CV Vault (9 Skenario)", () => {
  const superAdmin = makeCtx("super_admin", getSystemPermissions("super_admin"));
  const adminHr = makeCtx("admin_hr", getSystemPermissions("admin_hr"));
  const adminIt = makeCtx("admin_it", getSystemPermissions("admin_it"));
  const finance = makeCtx("finance", getSystemPermissions("finance"));
  const staff = makeCtx("staff", getSystemPermissions("staff"));
  const timOpsReadOnly = makeCtx("custom_tim_ops_view", ["hris.talent_pool.read:all"]);
  const timOpsContact = makeCtx("custom_tim_ops", [
    "hris.talent_pool.read:all",
    "hris.talent_pool.contact:all",
    "hris.talent_pool.export:all",
  ]);
  const timOpsRecruitment = makeCtx("custom_tim_ops_rec", [
    "hris.talent_pool.read:all",
    "hris.recruitment.read:all",
    "hris.recruitment.manage:all",
  ]);
  const manager = makeCtx("manager", getSystemPermissions("manager"));

  it("1. admin_hr memiliki seluruh izin Rekrutmen dan CV Vault", () => {
    expect(can(adminHr, "hris.recruitment.read:all")).toBe(true);
    expect(can(adminHr, "hris.recruitment.manage:all")).toBe(true);
    expect(can(adminHr, "hris.recruitment.publish:all")).toBe(true);
    expect(can(adminHr, "hris.talent_pool.read:all")).toBe(true);
    expect(can(adminHr, "hris.talent_pool.manage:all")).toBe(true);
    expect(can(adminHr, "hris.talent_pool.contact:all")).toBe(true);
    expect(can(adminHr, "hris.talent_pool.export:all")).toBe(true);
    expect(can(adminHr, "hris.talent_pool.purge:all")).toBe(true);
  });

  it("2. super_admin memiliki akses penuh termasuk pengelolaan & penghapusan permanen", () => {
    expect(can(superAdmin, "hris.talent_pool.purge:all")).toBe(true);
    expect(can(superAdmin, "hris.recruitment.publish:all")).toBe(true);
  });

  it("3. admin_it tidak otomatis bisa membaca berkas pelamar CV Vault maupun payroll", () => {
    expect(can(adminIt, "hris.talent_pool.read:all")).toBe(false);
    expect(can(adminIt, "hris.recruitment.read:all")).toBe(false);
    expect(can(adminIt, "hris.payroll.read:all")).toBe(false);
  });

  it("4. finance dan staff biasa tidak bisa mengakses Rekrutmen maupun CV Vault", () => {
    expect(can(finance, "hris.talent_pool.read:all")).toBe(false);
    expect(can(finance, "hris.recruitment.read:all")).toBe(false);
    expect(can(staff, "hris.talent_pool.read:all")).toBe(false);
    expect(can(staff, "hris.recruitment.read:all")).toBe(false);
  });

  it("5. manager default tidak memiliki akses CV Vault / Rekrutmen kecuali diberi permission khusus", () => {
    expect(can(manager, "hris.talent_pool.read:all")).toBe(false);
    expect(can(manager, "hris.recruitment.read:all")).toBe(false);
  });

  it("6. Tim Ops (read-only) dapat mencari di CV Vault namun tidak bisa ekspor, kontak, hapus, atau buka payroll", () => {
    expect(can(timOpsReadOnly, "hris.talent_pool.read:all")).toBe(true);
    expect(can(timOpsReadOnly, "hris.talent_pool.export:all")).toBe(false);
    expect(can(timOpsReadOnly, "hris.talent_pool.contact:all")).toBe(false);
    expect(can(timOpsReadOnly, "hris.talent_pool.purge:all")).toBe(false);
    expect(can(timOpsReadOnly, "hris.payroll.read:all")).toBe(false);
    expect(can(timOpsReadOnly, "hris.employee.read:all")).toBe(false);
  });

  it("7. Tim Ops (contact + export) bisa menghubungi & ekspor ZIP tanpa menyentuh catatan HR rekrutmen", () => {
    expect(can(timOpsContact, "hris.talent_pool.contact:all")).toBe(true);
    expect(can(timOpsContact, "hris.talent_pool.export:all")).toBe(true);
    expect(can(timOpsContact, "hris.recruitment.read:all")).toBe(false);
    expect(can(timOpsContact, "hris.talent_pool.purge:all")).toBe(false);
  });

  it("8. Tim Ops Rekrutmen bisa kelola seleksi tetapi tetap tidak bisa publish tanpa izin publish:all", () => {
    expect(can(timOpsRecruitment, "hris.recruitment.read:all")).toBe(true);
    expect(can(timOpsRecruitment, "hris.recruitment.manage:all")).toBe(true);
    expect(can(timOpsRecruitment, "hris.recruitment.publish:all")).toBe(false);
  });

  it("9. Pemisahan izin hapus permanen (UU PDP): hanya pemegang hris.talent_pool.purge:all yang berhak", () => {
    expect(can(timOpsRecruitment, "hris.talent_pool.purge:all")).toBe(false);
    expect(can(adminHr, "hris.talent_pool.purge:all")).toBe(true);
  });

  it("10. manager default memiliki izin hris.recruitment.review:assigned untuk pelamar yang ditugaskan HR", () => {
    expect(can(manager, "hris.recruitment.review:assigned")).toBe(true);
    expect(can(manager, "hris.recruitment.read:all")).toBe(false);
    expect(can(manager, "hris.recruitment.manage:all")).toBe(false);
  });
});
