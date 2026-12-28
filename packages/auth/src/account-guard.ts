export const OFFBOARDED_EMPLOYEE_STATUSES = ["RESIGNED", "TERMINATED"] as const;

export type OffboardedEmployeeStatus = (typeof OFFBOARDED_EMPLOYEE_STATUSES)[number];

export interface AccountEligibilitySubject {
  isActive: boolean;
  employee?: {
    status?: string | null;
    deletedAt?: Date | null;
  } | null;
}

/**
 * Memeriksa apakah status kepegawaian termasuk kategori sudah keluar/berhenti.
 */
export function isOffboardedEmployeeStatus(status: string | null | undefined): boolean {
  return (
    typeof status === "string" &&
    (OFFBOARDED_EMPLOYEE_STATUSES as readonly string[]).includes(status)
  );
}

/**
 * Satu sumber kebenaran kelayakan akun untuk login, sesi aktif, dan reset kata sandi:
 * - User wajib ada dan `isActive === true`.
 * - Akun sistem tanpa relasi `employee` (mis. super_admin / admin_it) tetap diizinkan.
 * - Bila terhubung ke pegawai yang berstatus RESIGNED atau TERMINATED, akun selalu ditolak.
 */
export function isUserAccountEligible(
  user: AccountEligibilitySubject | null | undefined,
): boolean {
  if (!user || !user.isActive) {
    return false;
  }

  if (user.employee && isOffboardedEmployeeStatus(user.employee.status)) {
    return false;
  }

  return true;
}
