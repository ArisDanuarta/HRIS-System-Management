import { prisma, type OffboardingType } from "@pspk/db";
import { ACTIVE_OFFBOARDING_STATUSES } from "./exit.service";

/**
 * Menentukan label tampilan status keluar karyawan berdasarkan OffboardingType (bagian 7 spesifikasi):
 * - CONTRACT_END -> "Kontrak Berakhir"
 * - RETIREMENT   -> "Pensiun"
 * - RESIGNATION  -> "Mengundurkan Diri"
 * - Tanpa kasus: RESIGNED -> "Mengundurkan Diri", TERMINATED -> "Diberhentikan"
 */
export function resolveEmployeeExitLabel(
  employeeStatus: string,
  latestOffboardingType: OffboardingType | string | null | undefined,
): string | null {
  if (employeeStatus !== "RESIGNED" && employeeStatus !== "TERMINATED") {
    return null;
  }

  if (latestOffboardingType === "CONTRACT_END") {
    return "Kontrak Berakhir";
  }
  if (latestOffboardingType === "RETIREMENT") {
    return "Pensiun";
  }
  if (latestOffboardingType === "RESIGNATION") {
    return "Mengundurkan Diri";
  }

  return employeeStatus === "RESIGNED" ? "Mengundurkan Diri" : "Diberhentikan";
}

/**
 * Mengambil label status keluar karyawan dari basis data berdasarkan kasus offboarding terakhir.
 */
export async function getEmployeeExitLabel(employeeId: string): Promise<string | null> {
  const emp = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      status: true,
      offboardingCases: {
        where: {
          status: { notIn: ["CANCELLED", "REJECTED"] },
        },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { type: true },
      },
    },
  });

  if (!emp) return null;
  return resolveEmployeeExitLabel(emp.status, emp.offboardingCases[0]?.type ?? null);
}

/**
 * Mengembalikan ID kasus offboarding aktif milik pegawai (atau null jika tidak ada).
 */
export async function getActiveOffboardingCaseId(employeeId: string): Promise<string | null> {
  const active = await prisma.offboardingCase.findFirst({
    where: {
      employeeId,
      status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return active?.id ?? null;
}
