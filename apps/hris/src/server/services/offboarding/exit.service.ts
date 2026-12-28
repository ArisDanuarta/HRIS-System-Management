import { Prisma, writeAudit } from "@pspk/db";

/**
 * Status kasus offboarding yang dianggap masih aktif (selaras dengan indeks unik parsial
 * `offboarding_one_active_case` di PostgreSQL).
 */
export const ACTIVE_OFFBOARDING_STATUSES = [
  "PENDING_MANAGER",
  "PENDING_HR",
  "IN_PROGRESS",
  "PENDING_APPROVAL",
  "APPROVED",
] as const;

export type ExitActor =
  | {
      id: string;
      email: string;
      ip?: string | null;
      userAgent?: string | null;
    }
  | "SYSTEM";

export interface ApplyEmployeeExitParams {
  employeeId: string;
  status: "RESIGNED" | "TERMINATED";
  lastWorkingDate: Date;
  contractOutcome: "TERMINATED" | "EXPIRED";
  actor: ExitActor;
  caseId?: string;
  reasonLabel?: string;
  previousStatus?: string;
  skipAudit?: boolean;
}

/**
 * Mengirim notifikasi ke Admin IT bila pegawai yang keluar masih memiliki tanggungan
 * aset belum dikembalikan atau kredensial aktif sebagai PIC.
 */
export async function notifyAdminItOnEmployeeOffboarding(
  tx: Prisma.TransactionClient,
  params: {
    employeeId: string;
    fullName: string;
    employeeNo: string;
    status: string;
  },
): Promise<void> {
  const [unreturnedAssets, managedCredentials] = await Promise.all([
    tx.assetAssignment.findMany({
      where: { employeeId: params.employeeId, returnedAt: null },
      select: { asset: { select: { assetTag: true, name: true } } },
    }),
    tx.credential.findMany({
      where: { picEmployeeId: params.employeeId, isActive: true },
      select: { title: true },
    }),
  ]);

  if (unreturnedAssets.length === 0 && managedCredentials.length === 0) {
    return;
  }

  const adminItUsers = await tx.userRole.findMany({
    where: {
      role: { key: "admin_it" },
      user: { isActive: true },
    },
    select: { userId: true },
  });

  const recipientUserIds = Array.from(new Set(adminItUsers.map((ur) => ur.userId)));
  if (recipientUserIds.length === 0) {
    return;
  }

  const pendingItems: string[] = [];
  if (unreturnedAssets.length > 0) {
    const assetPreview = unreturnedAssets
      .slice(0, 3)
      .map((a) => `${a.asset.name} (${a.asset.assetTag})`)
      .join(", ");
    pendingItems.push(`${unreturnedAssets.length} aset belum dikembalikan (${assetPreview})`);
  }
  if (managedCredentials.length > 0) {
    const credPreview = managedCredentials
      .slice(0, 3)
      .map((c) => c.title)
      .join(", ");
    pendingItems.push(`${managedCredentials.length} kredensial aktif sebagai PIC (${credPreview})`);
  }

  const statusLabel =
    params.status === "RESIGNED" ? "mengundurkan diri (Resigned)" : "dinonaktifkan (Terminated)";
  await tx.notification.createMany({
    data: recipientUserIds.map((userId) => ({
      userId,
      title: "Tindak Lanjut Offboarding Pegawai",
      message: `${params.fullName} (${params.employeeNo}) berstatus ${statusLabel} dengan tanggungan ${pendingItems.join(" dan ")}. Harap segera proses pengembalian aset dan rotasi kredensial.`,
      type: "ACTION_REQUIRED",
      category: "SYSTEM",
      link: unreturnedAssets.length > 0 ? "/aset" : "/kredensial",
      isRead: false,
    })),
  });
}

/**
 * Penjaga: menolak penonaktifan langsung atau perubahan status berhenti lewat form ubah
 * apabila pegawai sedang memiliki kasus offboarding yang masih aktif.
 */
export async function assertNoActiveOffboardingCase(
  tx: Prisma.TransactionClient,
  employeeId: string,
): Promise<void> {
  const activeCase = await tx.offboardingCase.findFirst({
    where: {
      employeeId,
      status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
    },
    select: { id: true },
  });

  if (activeCase) {
    throw new Error(
      `Ada proses offboarding berjalan untuk pegawai ini. Selesaikan melalui halaman Offboarding (/offboarding/${activeCase.id}).`,
    );
  }
}

/**
 * Penjaga entri historis pada form ubah pegawai:
 * hanya boleh dilakukan HR dan hanya untuk tanggal terakhir bekerja yang sudah lewat.
 */
export function assertHistoricalExitAllowed(p: {
  lastWorkingDate: Date | null;
  isHr: boolean;
  today: string;
}): void {
  if (!p.isHr) {
    throw new Error("Entri status berhenti historis hanya dapat dilakukan oleh HR.");
  }

  if (!p.lastWorkingDate || Number.isNaN(p.lastWorkingDate.getTime())) {
    throw new Error(
      "Tanggal terakhir bekerja wajib diisi untuk pencatatan data berhenti historis.",
    );
  }

  const lastDateStr = p.lastWorkingDate.toISOString().slice(0, 10);
  if (lastDateStr >= p.today) {
    throw new Error(
      "Tanggal terakhir bekerja hari ini atau di masa depan wajib diproses melalui menu Offboarding.",
    );
  }
}

/**
 * Mesin penonaktifan pegawai bersama (dipakai jalur offboarding otomatis/manual,
 * nonaktifkan langsung, dan entri historis). Harus dijalankan di dalam transaksi Prisma.
 */
export async function applyEmployeeExit(
  tx: Prisma.TransactionClient,
  p: ApplyEmployeeExitParams,
): Promise<void> {
  const employee = await tx.employee.findUnique({
    where: { id: p.employeeId },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      status: true,
      userId: true,
    },
  });

  if (!employee) {
    throw new Error("Data pegawai tidak ditemukan.");
  }

  // 1. Perbarui status pegawai dan tanggal terakhir bekerja (pertahankan arsip, deletedAt tetap null)
  await tx.employee.update({
    where: { id: p.employeeId },
    data: {
      status: p.status,
      endDate: p.lastWorkingDate,
      deletedAt: null,
    },
  });

  // 2. Tutup seluruh kontrak aktif sesuai hasil kontrak (TERMINATED atau EXPIRED)
  await tx.employmentContract.updateMany({
    where: { employeeId: p.employeeId, status: "ACTIVE" },
    data: {
      status: p.contractOutcome,
      endDate: p.lastWorkingDate,
    },
  });

  // 3. Tutup riwayat jabatan aktif yang belum memiliki endDate
  await tx.employmentHistory.updateMany({
    where: { employeeId: p.employeeId, endDate: null },
    data: {
      endDate: p.lastWorkingDate,
    },
  });

  // 4. Nonaktifkan akun login, cabut seluruh sesi aktif, dan hanguskan token reset kata sandi bila terhubung ke User
  if (employee.userId) {
    await tx.user.update({
      where: { id: employee.userId },
      data: { isActive: false },
    });
    await tx.session.deleteMany({
      where: { userId: employee.userId },
    });
    await tx.verification.deleteMany({
      where: {
        value: employee.userId,
        identifier: { startsWith: "reset-password:" },
      },
    });
  }

  // 5. Kirim notifikasi ke Admin IT bila masih ada tanggungan aset/kredensial
  await notifyAdminItOnEmployeeOffboarding(tx, {
    employeeId: employee.id,
    fullName: employee.fullName,
    employeeNo: employee.employeeNo,
    status: p.status,
  });

  // 6. Catat rekam jejak audit (bisa dilewati jika pemanggil menulis entri audit terpadu)
  if (p.skipAudit) {
    return;
  }

  const { actor } = p;
  const endDateIso = p.lastWorkingDate.toISOString().slice(0, 10);

  await writeAudit(
    {
      actorUserId: actor === "SYSTEM" ? null : actor.id,
      actorEmail: actor === "SYSTEM" ? "system@pspk.id" : actor.email,
      app: "hris",
      action: "UPDATE",
      entityType: "Employee",
      entityId: employee.id,
      before: {
        fullName: employee.fullName,
        employeeNo: employee.employeeNo,
        status: p.previousStatus ?? employee.status,
      },
      after: {
        status: p.status,
        endDate: endDateIso,
        contractOutcome: p.contractOutcome,
        ...(actor === "SYSTEM" ? { executedBy: "Sistem" } : {}),
        ...(p.caseId ? { offboardingCaseId: p.caseId } : {}),
        ...(p.reasonLabel ? { reasonLabel: p.reasonLabel } : {}),
      },
      ip: actor === "SYSTEM" ? null : actor.ip,
      userAgent: actor === "SYSTEM" ? null : actor.userAgent,
    },
    tx,
  );
}
