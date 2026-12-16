import { PrismaClient } from "@prisma/client";
import { PERMISSIONS, SYSTEM_ROLES } from "@pspk/rbac";
import { resolveStatutorySourceUrl } from "@pspk/shared";
import { SYSTEM_MODULE_DEFINITIONS } from "./modules";
import {
  BASE_STATUTORY_RATES,
  DEFAULT_ASSET_LOCATIONS,
  DEFAULT_ASSET_TYPES,
  DEFAULT_DOCUMENT_CATEGORIES,
  DEFAULT_EMPLOYMENT_TYPES,
  DEFAULT_LEAVE_TYPES,
  DEFAULT_PAYROLL_SETTING,
  DEFAULT_SYSTEM_PREFERENCES,
  DEFAULT_TIMESHEET_SETTINGS,
  DEFAULT_WORK_SCHEDULE,
  SALARY_COMPONENT_SEEDS,
} from "./reference-data";

export interface SyncProdSummary {
  permissionsCreated: number;
  permissionsUpdated: number;
  rolesSynced: number;
  rolePermissionsLinked: number;
  settingsCreated: number;
  settingsDescriptionUpdated: number;
  leaveTypesCreated: number;
  employmentTypesCreated: number;
  workScheduleCreated: boolean;
  payrollSettingCreated: boolean;
  salaryComponentsSynced: number;
  statutoryRatesCreated: number;
  statutoryRateUrlsBackfilled: number;
  documentCategoriesCreated: number;
  assetTypesCreated: number;
  assetLocationsCreated: number;
}

/**
 * Menjalankan sinkronisasi idempoten dan aman untuk data referensi sistem & RBAC production.
 * - Tidak menyentuh tabel user/account/password maupun data transaksional.
 * - Tidak menimpa nilai konfigurasi SystemSetting yang sudah diubah admin di UI.
 * - Mempertahankan kustomisasi role non-super_admin yang pernah diubah di Matriks Peran,
 *   sambil tetap menautkan permission baru yang belum pernah ada di database.
 */
export async function syncProductionData(
  db: PrismaClient,
  options?: { logger?: (message: string) => void },
): Promise<SyncProdSummary> {
  const log = options?.logger ?? ((msg: string) => console.log(msg));
  const summary: SyncProdSummary = {
    permissionsCreated: 0,
    permissionsUpdated: 0,
    rolesSynced: 0,
    rolePermissionsLinked: 0,
    settingsCreated: 0,
    settingsDescriptionUpdated: 0,
    leaveTypesCreated: 0,
    employmentTypesCreated: 0,
    workScheduleCreated: false,
    payrollSettingCreated: false,
    salaryComponentsSynced: 0,
    statutoryRatesCreated: 0,
    statutoryRateUrlsBackfilled: 0,
    documentCategoriesCreated: 0,
    assetTypesCreated: 0,
    assetLocationsCreated: 0,
  };

  // 1. Sinkronisasi Permissions (core.permissions)
  const existingPermissions = await db.permission.findMany({
    select: { id: true, key: true, module: true, description: true },
  });
  const existingPermByKey = new Map(existingPermissions.map((p) => [p.key, p]));
  const newlyCreatedPermKeys = new Set<string>();

  const missingPermissions = PERMISSIONS.filter((p) => !existingPermByKey.has(p.key));
  if (missingPermissions.length > 0) {
    await db.permission.createMany({
      data: missingPermissions.map((p) => ({
        key: p.key,
        module: p.module,
        description: p.description,
      })),
      skipDuplicates: true,
    });
    for (const p of missingPermissions) {
      newlyCreatedPermKeys.add(p.key);
    }
    summary.permissionsCreated = missingPermissions.length;
  }

  const permUpdates: Array<{ key: string; module: string; description: string }> = [];
  for (const perm of PERMISSIONS) {
    const existing = existingPermByKey.get(perm.key);
    if (
      existing &&
      (existing.module !== perm.module || (existing.description ?? "") !== perm.description)
    ) {
      permUpdates.push({
        key: perm.key,
        module: perm.module,
        description: perm.description,
      });
    }
  }
  for (const upd of permUpdates) {
    await db.permission.update({
      where: { key: upd.key },
      data: { module: upd.module, description: upd.description },
    });
  }
  summary.permissionsUpdated = permUpdates.length;

  const allDbPermissions = await db.permission.findMany({
    select: { id: true, key: true },
  });
  const permIdByKey = new Map(allDbPermissions.map((p) => [p.key, p.id]));

  // 2. Sinkronisasi Roles & RolePermissions (core.roles & core.role_permissions)
  const [existingRoles, customizedRoleAudits] = await Promise.all([
    db.role.findMany({ select: { id: true, key: true, name: true, description: true, isSystem: true } }),
    db.auditLog.findMany({
      where: {
        action: "PERMISSION_CHANGE",
        entityType: { in: ["RolePermission", "RolePermissionReset"] },
        entityId: { not: null },
      },
      select: { entityId: true },
    }),
  ]);
  const existingRoleByKey = new Map(existingRoles.map((r) => [r.key, r]));
  const customizedRoleIds = new Set(
    customizedRoleAudits.map((a) => a.entityId).filter((id): id is string => Boolean(id)),
  );

  for (const roleDef of SYSTEM_ROLES) {
    const existingRole = existingRoleByKey.get(roleDef.key);
    const isNewRole = !existingRole;
    const role = await db.role.upsert({
      where: { key: roleDef.key },
      update: {
        name: roleDef.name,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
      },
      create: {
        key: roleDef.key,
        name: roleDef.name,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
      },
    });
    summary.rolesSynced++;

    // super_admin selalu mendapat semua permission; role baru atau yang belum pernah dikustomisasi
    // mendapat seluruh permission bawaannya; role yang pernah dikustomisasi hanya mendapat permission baru.
    const shouldSyncAllRoleDefaults =
      roleDef.key === "super_admin" || isNewRole || !customizedRoleIds.has(role.id);

    const targetKeys = shouldSyncAllRoleDefaults
      ? roleDef.permissions
      : roleDef.permissions.filter((k) => newlyCreatedPermKeys.has(k));

    if (targetKeys.length > 0) {
      const targetPermIds = targetKeys
        .map((k) => permIdByKey.get(k))
        .filter((id): id is string => Boolean(id));

      if (targetPermIds.length > 0) {
        const res = await db.rolePermission.createMany({
          data: targetPermIds.map((permissionId) => ({
            roleId: role.id,
            permissionId,
          })),
          skipDuplicates: true,
        });
        summary.rolePermissionsLinked += res.count;
      }
    }
  }
  log(
    `🛡️ RBAC tersinkron: ${PERMISSIONS.length} izin (+${summary.permissionsCreated} baru), ${summary.rolesSynced} peran (+${summary.rolePermissionsLinked} tautan baru).`,
  );

  // 3. Sinkronisasi SystemSetting (Module Flags, Preferensi Global, Timesheet) tanpa menimpa value
  const desiredSettings = [
    ...SYSTEM_MODULE_DEFINITIONS.map((mod) => ({
      key: mod.key,
      value: String(mod.defaultEnabled),
      category: "MODULE",
      description: mod.description,
    })),
    ...DEFAULT_SYSTEM_PREFERENCES.map((pref) => ({ ...pref })),
    ...DEFAULT_TIMESHEET_SETTINGS.map((ts) => ({ ...ts })),
  ];

  const existingSettings = await db.systemSetting.findMany({
    where: { key: { in: desiredSettings.map((s) => s.key) } },
    select: { key: true, category: true, description: true },
  });
  const existingSettingMap = new Map(existingSettings.map((s) => [s.key, s]));

  const missingSettings = desiredSettings.filter((s) => !existingSettingMap.has(s.key));
  if (missingSettings.length > 0) {
    const res = await db.systemSetting.createMany({
      data: missingSettings.map((s) => ({
        key: s.key,
        value: s.value,
        category: s.category,
        description: s.description,
        updatedBy: "system_sync",
      })),
      skipDuplicates: true,
    });
    summary.settingsCreated = res.count;
  }

  for (const s of desiredSettings) {
    const existing = existingSettingMap.get(s.key);
    if (
      existing &&
      ((existing.description ?? "") !== s.description || existing.category !== s.category)
    ) {
      await db.systemSetting.update({
        where: { key: s.key },
        data: { description: s.description, category: s.category },
      });
      summary.settingsDescriptionUpdated++;
    }
  }
  log(
    `⚙️ SystemSetting tersinkron: +${summary.settingsCreated} baru, ${summary.settingsDescriptionUpdated} deskripsi diperbarui.`,
  );

  // 4. Master Referensi Dasar (hanya tambah jika belum ada, tidak menimpa perubahan HR)
  const existingLeaveTypes = await db.leaveType.findMany({ select: { name: true } });
  const existingLeaveNames = new Set(existingLeaveTypes.map((l) => l.name));
  const missingLeaveTypes = DEFAULT_LEAVE_TYPES.filter((lt) => !existingLeaveNames.has(lt.name));
  if (missingLeaveTypes.length > 0) {
    const res = await db.leaveType.createMany({
      data: missingLeaveTypes.map((lt) => ({ ...lt })),
    });
    summary.leaveTypesCreated = res.count;
  }

  const existingEmpTypes = await db.employmentTypeMaster.findMany({ select: { code: true } });
  const existingEmpTypeCodes = new Set(existingEmpTypes.map((et) => et.code));
  const missingEmpTypes = DEFAULT_EMPLOYMENT_TYPES.filter((et) => !existingEmpTypeCodes.has(et.code));
  if (missingEmpTypes.length > 0) {
    const res = await db.employmentTypeMaster.createMany({
      data: missingEmpTypes.map((et) => ({ ...et })),
      skipDuplicates: true,
    });
    summary.employmentTypesCreated = res.count;
  }

  const defaultSchedule = await db.workScheduleSetting.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  if (!defaultSchedule) {
    await db.workScheduleSetting.create({ data: DEFAULT_WORK_SCHEDULE });
    summary.workScheduleCreated = true;
  }

  const defaultPayrollSetting = await db.payrollSetting.findFirst({
    where: { isDefault: true },
    select: { id: true },
  });
  if (!defaultPayrollSetting) {
    await db.payrollSetting.create({ data: DEFAULT_PAYROLL_SETTING });
    summary.payrollSettingCreated = true;
  }

  // 5. Komponen Gaji Pinned & Sistem (Slip Gaji v2)
  for (const sc of SALARY_COMPONENT_SEEDS) {
    await db.salaryComponent.upsert({
      where: { code: sc.code },
      update: {
        category: sc.category,
        taxTreatment: sc.taxTreatment,
        inBpjsBase: sc.inBpjsBase,
        isPinned: sc.isPinned,
        slotCode: sc.slotCode,
        sortOrder: sc.sortOrder,
        isSystem: sc.isSystem,
        ...(sc.code === "ALW_DAILY" ? { calcType: sc.calcType } : {}),
      },
      create: sc,
    });
    summary.salaryComponentsSynced++;
  }
  log(`🧾 ${summary.salaryComponentsSynced} komponen gaji pinned & sistem tersinkron.`);

  // 6. Tarif Iuran BPJS Berversi (StatutoryRate) + Backfill sourceUrl
  const existingRates = await db.statutoryRate.findMany({
    select: { id: true, program: true, party: true, riskClass: true, effectiveFrom: true, sourceUrl: true },
  });
  const rateKey = (
    program: string,
    party: string,
    riskClass: string | null | undefined,
    effectiveFrom: Date,
  ) => `${program}|${party}|${riskClass ?? ""}|${effectiveFrom.toISOString().slice(0, 10)}`;

  const existingRateMap = new Map(
    existingRates.map((r) => [rateKey(r.program, r.party, r.riskClass, r.effectiveFrom), r]),
  );

  for (const item of BASE_STATUTORY_RATES) {
    const resolvedSourceUrl = resolveStatutorySourceUrl(null, item.sourceRef);
    const existing = existingRateMap.get(
      rateKey(item.program, item.party, item.riskClass ?? null, item.effectiveFrom),
    );
    if (!existing) {
      await db.statutoryRate.create({
        data: {
          program: item.program,
          party: item.party,
          riskClass: item.riskClass ?? null,
          rate: item.rate,
          wageCap: item.wageCap,
          effectiveFrom: item.effectiveFrom,
          effectiveTo: item.effectiveTo ?? null,
          note: item.note,
          sourceRef: item.sourceRef,
          sourceUrl: resolvedSourceUrl,
        },
      });
      summary.statutoryRatesCreated++;
    } else if (!existing.sourceUrl && resolvedSourceUrl) {
      await db.statutoryRate.update({
        where: { id: existing.id },
        data: { sourceUrl: resolvedSourceUrl },
      });
      summary.statutoryRateUrlsBackfilled++;
    }
  }
  log(
    `📊 StatutoryRate tersinkron (+${summary.statutoryRatesCreated} baru, ${summary.statutoryRateUrlsBackfilled} tautan diperbarui).`,
  );

  // 7. Master Referensi Dasar SysMgmt (hanya tambah jika belum ada, tidak menimpa perubahan admin)
  const existingDocCategories = await db.documentCategory.findMany({
    select: { name: true, codePrefix: true },
  });
  const existingDocCatNames = new Set(existingDocCategories.map((c) => c.name));
  const existingDocCatPrefixes = new Set(existingDocCategories.map((c) => c.codePrefix));
  const missingDocCategories = DEFAULT_DOCUMENT_CATEGORIES.filter(
    (cat) => !existingDocCatNames.has(cat.name) && !existingDocCatPrefixes.has(cat.codePrefix),
  );
  if (missingDocCategories.length > 0) {
    const res = await db.documentCategory.createMany({
      data: missingDocCategories.map((cat) => ({
        name: cat.name,
        codePrefix: cat.codePrefix,
        color: cat.color,
        description: cat.description,
        isActive: true,
      })),
      skipDuplicates: true,
    });
    summary.documentCategoriesCreated = res.count;
  }

  const existingAssetTypes = await db.assetType.findMany({
    select: { name: true },
  });
  const existingAssetTypeNames = new Set(existingAssetTypes.map((t) => t.name));
  const missingAssetTypes = DEFAULT_ASSET_TYPES.filter(
    (at) => !existingAssetTypeNames.has(at.name),
  );
  if (missingAssetTypes.length > 0) {
    const res = await db.assetType.createMany({
      data: missingAssetTypes.map((at) => ({
        name: at.name,
        category: at.category,
        description: at.description,
        isActive: true,
      })),
      skipDuplicates: true,
    });
    summary.assetTypesCreated = res.count;
  }

  const existingAssetLocations = await db.assetLocation.findMany({
    select: { name: true },
  });
  const existingAssetLocationNames = new Set(existingAssetLocations.map((l) => l.name));
  const missingAssetLocations = DEFAULT_ASSET_LOCATIONS.filter(
    (loc) => !existingAssetLocationNames.has(loc.name),
  );
  if (missingAssetLocations.length > 0) {
    const res = await db.assetLocation.createMany({
      data: missingAssetLocations.map((loc) => ({
        name: loc.name,
        building: loc.building,
        floor: loc.floor,
        description: loc.description,
        isActive: true,
      })),
      skipDuplicates: true,
    });
    summary.assetLocationsCreated = res.count;
  }

  log(
    `🗂️ Master SysMgmt tersinkron: +${summary.documentCategoriesCreated} kategori dokumen, +${summary.assetTypesCreated} tipe aset, +${summary.assetLocationsCreated} lokasi aset.`,
  );

  return summary;
}
