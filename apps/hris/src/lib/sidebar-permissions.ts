import { PERMISSIONS, SYSTEM_ROLES } from "@pspk/rbac";

export type PreviewRoleKey = "admin_hr" | "manager" | "staff";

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
