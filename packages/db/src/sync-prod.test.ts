import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { PERMISSIONS, SYSTEM_ROLES } from "@pspk/rbac";
import { syncProductionData } from "./sync-prod";

interface FakePermission {
  id: string;
  key: string;
  module: string;
  description: string | null;
}

interface FakeRole {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
}

interface FakeRolePermission {
  roleId: string;
  permissionId: string;
}

interface FakeSystemSetting {
  key: string;
  value: string;
  category: string;
  description: string | null;
  updatedBy: string | null;
}

interface FakeStatutoryRate {
  id: string;
  program: string;
  party: string;
  riskClass: string | null;
  rate: number;
  wageCap: number | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  note: string | null;
  sourceRef: string | null;
  sourceUrl: string | null;
}

interface FakeDocumentCategory {
  name: string;
  codePrefix: string;
  color: string | null;
  description: string | null;
  isActive: boolean;
}

interface FakeAssetType {
  name: string;
  category: string;
  description: string | null;
  isActive: boolean;
}

interface FakeAssetLocation {
  name: string;
  building: string | null;
  floor: string | null;
  description: string | null;
  isActive: boolean;
}

function createMockDb(seed?: {
  permissions?: FakePermission[];
  roles?: FakeRole[];
  rolePermissions?: FakeRolePermission[];
  auditLogs?: Array<{ entityId: string | null }>;
  systemSettings?: FakeSystemSetting[];
  statutoryRates?: FakeStatutoryRate[];
  documentCategories?: FakeDocumentCategory[];
  assetTypes?: FakeAssetType[];
  assetLocations?: FakeAssetLocation[];
}) {
  const permissions: FakePermission[] = [...(seed?.permissions ?? [])];
  const roles: FakeRole[] = [...(seed?.roles ?? [])];
  const rolePermissions: FakeRolePermission[] = [...(seed?.rolePermissions ?? [])];
  const auditLogs = [...(seed?.auditLogs ?? [])];
  const systemSettings: FakeSystemSetting[] = [...(seed?.systemSettings ?? [])];
  const salaryComponents = new Map<string, Record<string, unknown>>();
  const statutoryRates: FakeStatutoryRate[] = [...(seed?.statutoryRates ?? [])];
  const leaveTypes: Array<{ name: string }> = [];
  const employmentTypes: Array<{ code: string }> = [];
  const documentCategories: FakeDocumentCategory[] = [...(seed?.documentCategories ?? [])];
  const assetTypes: FakeAssetType[] = [...(seed?.assetTypes ?? [])];
  const assetLocations: FakeAssetLocation[] = [...(seed?.assetLocations ?? [])];
  let hasWorkSchedule = false;
  let hasPayrollSetting = false;

  let seq = 1;
  const nextId = (prefix: string) => `mock-${prefix}-${seq++}`;

  const userMock = {
    upsert: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  };
  const accountMock = {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };

  const db = {
    user: userMock,
    account: accountMock,
    permission: {
      findMany: vi.fn(async () => permissions.map((p) => ({ ...p }))),
      createMany: vi.fn(async ({ data }: { data: Array<{ key: string; module: string; description: string }> }) => {
        let count = 0;
        for (const item of data) {
          if (!permissions.some((p) => p.key === item.key)) {
            permissions.push({
              id: nextId("perm"),
              key: item.key,
              module: item.module,
              description: item.description,
            });
            count++;
          }
        }
        return { count };
      }),
      update: vi.fn(async ({ where, data }: { where: { key: string }; data: { module: string; description: string } }) => {
        const found = permissions.find((p) => p.key === where.key);
        if (found) {
          found.module = data.module;
          found.description = data.description;
        }
        return found;
      }),
    },
    role: {
      findMany: vi.fn(async () => roles.map((r) => ({ ...r }))),
      upsert: vi.fn(async ({ where, update, create }: { where: { key: string }; update: Partial<FakeRole>; create: Omit<FakeRole, "id"> }) => {
        let found = roles.find((r) => r.key === where.key);
        if (found) {
          Object.assign(found, update);
          return { ...found };
        }
        found = { id: nextId("role"), ...create };
        roles.push(found);
        return { ...found };
      }),
    },
    auditLog: {
      findMany: vi.fn(async () => auditLogs),
    },
    rolePermission: {
      createMany: vi.fn(async ({ data }: { data: FakeRolePermission[] }) => {
        let count = 0;
        for (const row of data) {
          if (!rolePermissions.some((rp) => rp.roleId === row.roleId && rp.permissionId === row.permissionId)) {
            rolePermissions.push({ ...row });
            count++;
          }
        }
        return { count };
      }),
    },
    systemSetting: {
      findMany: vi.fn(async () => systemSettings.map((s) => ({ ...s }))),
      createMany: vi.fn(async ({ data }: { data: FakeSystemSetting[] }) => {
        let count = 0;
        for (const item of data) {
          if (!systemSettings.some((s) => s.key === item.key)) {
            systemSettings.push({ ...item });
            count++;
          }
        }
        return { count };
      }),
      update: vi.fn(async ({ where, data }: { where: { key: string }; data: { description: string; category: string } }) => {
        const found = systemSettings.find((s) => s.key === where.key);
        if (found) {
          found.description = data.description;
          found.category = data.category;
        }
        return found;
      }),
    },
    leaveType: {
      findMany: vi.fn(async () => leaveTypes),
      createMany: vi.fn(async ({ data }: { data: Array<{ name: string }> }) => {
        leaveTypes.push(...data);
        return { count: data.length };
      }),
    },
    employmentTypeMaster: {
      findMany: vi.fn(async () => employmentTypes),
      createMany: vi.fn(async ({ data }: { data: Array<{ code: string }> }) => {
        employmentTypes.push(...data);
        return { count: data.length };
      }),
    },
    workScheduleSetting: {
      findFirst: vi.fn(async () => (hasWorkSchedule ? { id: "ws-1" } : null)),
      create: vi.fn(async () => {
        hasWorkSchedule = true;
        return { id: "ws-1" };
      }),
    },
    payrollSetting: {
      findFirst: vi.fn(async () => (hasPayrollSetting ? { id: "ps-1" } : null)),
      create: vi.fn(async () => {
        hasPayrollSetting = true;
        return { id: "ps-1" };
      }),
    },
    salaryComponent: {
      upsert: vi.fn(async ({ where, update, create }: { where: { code: string }; update: Record<string, unknown>; create: Record<string, unknown> }) => {
        const existing = salaryComponents.get(where.code);
        if (existing) {
          const updated = { ...existing, ...update };
          salaryComponents.set(where.code, updated);
          return updated;
        }
        salaryComponents.set(where.code, { ...create });
        return create;
      }),
    },
    statutoryRate: {
      findMany: vi.fn(async () => statutoryRates),
      create: vi.fn(async ({ data }: { data: Omit<FakeStatutoryRate, "id"> }) => {
        const row = { id: nextId("rate"), ...data };
        statutoryRates.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { sourceUrl: string } }) => {
        const found = statutoryRates.find((r) => r.id === where.id);
        if (found) found.sourceUrl = data.sourceUrl;
        return found;
      }),
    },
    documentCategory: {
      findMany: vi.fn(async () => documentCategories.map((c) => ({ ...c }))),
      createMany: vi.fn(async ({ data }: { data: FakeDocumentCategory[] }) => {
        let count = 0;
        for (const item of data) {
          if (
            !documentCategories.some(
              (c) => c.name === item.name || c.codePrefix === item.codePrefix,
            )
          ) {
            documentCategories.push({ ...item });
            count++;
          }
        }
        return { count };
      }),
    },
    assetType: {
      findMany: vi.fn(async () => assetTypes.map((t) => ({ ...t }))),
      createMany: vi.fn(async ({ data }: { data: FakeAssetType[] }) => {
        let count = 0;
        for (const item of data) {
          if (!assetTypes.some((t) => t.name === item.name)) {
            assetTypes.push({ ...item });
            count++;
          }
        }
        return { count };
      }),
    },
    assetLocation: {
      findMany: vi.fn(async () => assetLocations.map((l) => ({ ...l }))),
      createMany: vi.fn(async ({ data }: { data: FakeAssetLocation[] }) => {
        let count = 0;
        for (const item of data) {
          if (!assetLocations.some((l) => l.name === item.name)) {
            assetLocations.push({ ...item });
            count++;
          }
        }
        return { count };
      }),
    },
  };

  return {
    db: db as unknown as PrismaClient,
    state: {
      permissions,
      roles,
      rolePermissions,
      systemSettings,
      salaryComponents,
      statutoryRates,
      documentCategories,
      assetTypes,
      assetLocations,
      userMock,
      accountMock,
    },
  };
}

describe("syncProductionData", () => {
  it("menambahkan permission Rekrutmen & CV Vault yang hilang ke database dan menautkannya ke admin_hr serta super_admin", async () => {
    // Simulasikan DB VPS sebelum sinkronisasi: semua permission selain recruitment & talent_pool ada,
    // role super_admin & admin_hr sudah ada.
    const legacyPerms: FakePermission[] = PERMISSIONS.filter(
      (p) => !p.key.startsWith("hris.recruitment.") && !p.key.startsWith("hris.talent_pool."),
    ).map((p, idx) => ({
      id: `legacy-perm-${idx}`,
      key: p.key,
      module: p.module,
      description: p.description,
    }));

    const { db, state } = createMockDb({
      permissions: legacyPerms,
      roles: [
        { id: "role-super", key: "super_admin", name: "Super Admin", description: null, isSystem: true },
        { id: "role-hr", key: "admin_hr", name: "Admin HR", description: null, isSystem: true },
      ],
    });

    const summary = await syncProductionData(db, { logger: () => {} });

    expect(summary.permissionsCreated).toBe(PERMISSIONS.length - legacyPerms.length);
    expect(state.permissions).toHaveLength(PERMISSIONS.length);

    const hrRole = state.roles.find((r) => r.key === "admin_hr")!;
    const hrPermIds = new Set(
      state.rolePermissions.filter((rp) => rp.roleId === hrRole.id).map((rp) => rp.permissionId),
    );
    const hrPermKeys = new Set(
      state.permissions.filter((p) => hrPermIds.has(p.id)).map((p) => p.key),
    );

    expect(hrPermKeys.has("hris.recruitment.read:all")).toBe(true);
    expect(hrPermKeys.has("hris.recruitment.manage:all")).toBe(true);
    expect(hrPermKeys.has("hris.recruitment.publish:all")).toBe(true);
    expect(hrPermKeys.has("hris.talent_pool.read:all")).toBe(true);
    expect(hrPermKeys.has("hris.talent_pool.manage:all")).toBe(true);
    expect(hrPermKeys.has("hris.talent_pool.contact:all")).toBe(true);
    expect(hrPermKeys.has("hris.talent_pool.export:all")).toBe(true);
    expect(hrPermKeys.has("hris.talent_pool.purge:all")).toBe(true);

    // Idempoten saat dijalankan kedua kali
    const secondRun = await syncProductionData(db, { logger: () => {} });
    expect(secondRun.permissionsCreated).toBe(0);
    expect(secondRun.rolePermissionsLinked).toBe(0);
  });

  it("tidak menimpa kustomisasi role non-super_admin yang pernah diubah di sysmgmt, namun tetap menambahkan permission baru", async () => {
    const existingPerms: FakePermission[] = PERMISSIONS.filter(
      (p) => p.key !== "hris.recruitment.read:all" && p.key !== "hris.calendar.read:own",
    ).map((p, idx) => ({
      id: `perm-${idx}`,
      key: p.key,
      module: p.module,
      description: p.description,
    }));

    const { db, state } = createMockDb({
      permissions: existingPerms,
      roles: [
        { id: "role-staff", key: "staff", name: "Karyawan (Staff)", description: null, isSystem: true },
        { id: "role-hr", key: "admin_hr", name: "Admin HR", description: null, isSystem: true },
      ],
      // Anggap staff pernah dikustomisasi oleh Admin IT sehingga hanya memiliki 1 permission saja
      rolePermissions: [{ roleId: "role-staff", permissionId: "perm-0" }],
      auditLogs: [{ entityId: "role-staff" }],
    });

    await syncProductionData(db, { logger: () => {} });

    const staffPermKeys = new Set(
      state.rolePermissions
        .filter((rp) => rp.roleId === "role-staff")
        .map((rp) => state.permissions.find((p) => p.id === rp.permissionId)?.key),
    );
    // Kustomisasi staff tetap terjaga (tidak dipaksa mengembalikan seluruh default staff),
    // namun permission baru yang sebelumnya belum ada di DB (hris.calendar.read:own) tetap ditautkan.
    expect(staffPermKeys.size).toBe(2);
    expect(staffPermKeys.has("hris.calendar.read:own")).toBe(true);
    expect(staffPermKeys.has("hris.recruitment.read:all")).toBe(false);

    // Sementara admin_hr (yang belum dikustomisasi) mendapat seluruh permission default termasuk yang baru
    const hrPermKeys = new Set(
      state.rolePermissions
        .filter((rp) => rp.roleId === "role-hr")
        .map((rp) => state.permissions.find((p) => p.id === rp.permissionId)?.key),
    );
    const hrExpected = SYSTEM_ROLES.find((r) => r.key === "admin_hr")!.permissions;
    for (const expectedKey of hrExpected) {
      expect(hrPermKeys.has(expectedKey)).toBe(true);
    }
  });

  it("tidak menimpa nilai SystemSetting yang sudah diubah admin, tidak menyentuh User/Account, dan melakukan backfill StatutoryRate", async () => {
    const { db, state } = createMockDb({
      systemSettings: [
        {
          key: "module.recruitment.enabled",
          value: "false",
          category: "MODULE",
          description: "Lama",
          updatedBy: "admin_it",
        },
      ],
      statutoryRates: [
        {
          id: "rate-1",
          program: "BPJS_KES",
          party: "EMPLOYER",
          riskClass: null,
          rate: 0.04,
          wageCap: 12000000,
          effectiveFrom: new Date("2020-01-01"),
          effectiveTo: null,
          note: "BPJS Kesehatan",
          sourceRef: "Perpres 64/2020",
          sourceUrl: null,
        },
      ],
    });

    const summary = await syncProductionData(db, { logger: () => {} });

    const recruitmentModule = state.systemSettings.find(
      (s) => s.key === "module.recruitment.enabled",
    );
    expect(recruitmentModule?.value).toBe("false");
    expect(summary.statutoryRateUrlsBackfilled).toBe(1);
    expect(state.statutoryRates[0]?.sourceUrl).toBeTruthy();

    // Memastikan user dan account tidak pernah disentuh
    expect(state.userMock.upsert).not.toHaveBeenCalled();
    expect(state.accountMock.update).not.toHaveBeenCalled();
    expect(state.accountMock.create).not.toHaveBeenCalled();
  });

  it("menyinkronkan master SysMgmt (DocumentCategory, AssetType, AssetLocation) secara idempoten tanpa menimpa perubahan admin", async () => {
    const { db, state } = createMockDb({
      documentCategories: [
        {
          name: "Kebijakan Yayasan (Custom Admin)",
          codePrefix: "KBJ-",
          color: "rose",
          description: "Diubah admin",
          isActive: false,
        },
      ],
      assetTypes: [
        {
          name: "Laptop",
          category: "IT",
          description: "Kustomisasi deskripsi Laptop oleh admin",
          isActive: false,
        },
      ],
      assetLocations: [
        {
          name: "Ruang Server & IT",
          building: "Gedung Baru",
          floor: "Lt. 5",
          description: "Dipindah admin",
          isActive: true,
        },
      ],
    });

    const summary = await syncProductionData(db, { logger: () => {} });

    expect(summary.documentCategoriesCreated).toBe(4);
    expect(summary.assetTypesCreated).toBe(7);
    expect(summary.assetLocationsCreated).toBe(4);

    // Kustomisasi admin tidak tertimpa dan prefix KBJ- tidak diduplikasi
    const customCat = state.documentCategories.find((c) => c.codePrefix === "KBJ-");
    expect(customCat?.name).toBe("Kebijakan Yayasan (Custom Admin)");
    expect(customCat?.isActive).toBe(false);
    expect(state.documentCategories.filter((c) => c.codePrefix === "KBJ-")).toHaveLength(1);

    const customType = state.assetTypes.find((t) => t.name === "Laptop");
    expect(customType?.description).toBe("Kustomisasi deskripsi Laptop oleh admin");
    expect(customType?.isActive).toBe(false);

    const customLoc = state.assetLocations.find((l) => l.name === "Ruang Server & IT");
    expect(customLoc?.building).toBe("Gedung Baru");
    expect(customLoc?.floor).toBe("Lt. 5");

    // Idempoten pada run kedua
    const secondRun = await syncProductionData(db, { logger: () => {} });
    expect(secondRun.documentCategoriesCreated).toBe(0);
    expect(secondRun.assetTypesCreated).toBe(0);
    expect(secondRun.assetLocationsCreated).toBe(0);
  });
});
