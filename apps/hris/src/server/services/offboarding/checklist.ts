import type { ClearanceResponsible, ClearanceSource, Prisma } from "@pspk/db";

export const HRIS_ACCOUNT_REF_ID = "HRIS_ACCOUNT";

export interface BuildClearanceResult {
  totalCreated: number;
  itItemTitles: string[];
}

/**
 * Membangun checklist fasilitas otomatis saat HR menyetujui kasus (PENDING_HR -> IN_PROGRESS):
 * - Aset aktif yang dipinjam (`AssetAssignment.returnedAt = null`) -> HR
 * - Kredensial aktif sebagai PIC (`Credential.picEmployeeId = employeeId`), HANYA judul tanpa `passwordEnc` -> IT
 * - Template akun tetap: Akun login komputer (IT), Email kantor (IT), Akun HRIS (HR, otomatis selesai saat akses dicabut)
 * Idempoten: bila item checklist untuk kasus sudah ada, tidak membuat duplikat.
 */
export async function buildClearanceItems(
  tx: Prisma.TransactionClient,
  caseId: string,
  employeeId: string,
): Promise<BuildClearanceResult> {
  const existingCount = await tx.clearanceItem.count({ where: { caseId } });
  if (existingCount > 0) {
    return { totalCreated: 0, itItemTitles: [] };
  }

  const [activeAssets, managedCredentials] = await Promise.all([
    tx.assetAssignment.findMany({
      where: { employeeId, returnedAt: null },
      select: {
        id: true,
        asset: {
          select: {
            assetTag: true,
            name: true,
            serialNumber: true,
          },
        },
      },
    }),
    tx.credential.findMany({
      where: { picEmployeeId: employeeId, isActive: true },
      select: {
        id: true,
        title: true,
      },
    }),
  ]);

  const items: Array<{
    caseId: string;
    source: ClearanceSource;
    responsible: ClearanceResponsible;
    refId: string | null;
    title: string;
    detail: string | null;
  }> = [];

  for (const asg of activeAssets) {
    const title = `${asg.asset.name} (${asg.asset.assetTag})`;
    const detail = asg.asset.serialNumber ? `Nomor seri: ${asg.asset.serialNumber}` : null;
    items.push({
      caseId,
      source: "ASSET",
      responsible: "HR",
      refId: asg.id,
      title,
      detail,
    });
  }

  const itItemTitles: string[] = [];

  for (const cred of managedCredentials) {
    items.push({
      caseId,
      source: "CREDENTIAL",
      responsible: "IT",
      refId: cred.id,
      title: cred.title,
      detail: "Alihkan PIC dan ganti kata sandi akun di luar sistem ini.",
    });
    itItemTitles.push(cred.title);
  }

  items.push(
    {
      caseId,
      source: "ACCOUNT",
      responsible: "IT",
      refId: "COMPUTER_LOGIN",
      title: "Akun login komputer",
      detail: "Cabut akses login perangkat kerja kantor.",
    },
    {
      caseId,
      source: "ACCOUNT",
      responsible: "IT",
      refId: "WORK_EMAIL",
      title: "Email kantor",
      detail: "Cabut atau alihkan akses email kantor @pspk.id.",
    },
    {
      caseId,
      source: "ACCOUNT",
      responsible: "HR",
      refId: HRIS_ACCOUNT_REF_ID,
      title: "Akun HRIS",
      detail: "Otomatis selesai saat sistem mencabut akses login pegawai.",
    },
  );
  itItemTitles.push("Akun login komputer", "Email kantor");

  await tx.clearanceItem.createMany({ data: items });

  return {
    totalCreated: items.length,
    itItemTitles,
  };
}
