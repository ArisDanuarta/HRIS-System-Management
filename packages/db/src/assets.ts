import type { AssetStatus, Prisma } from "@prisma/client";

export interface ReturnAssetAssignmentParams {
  assignmentId: string;
  conditionIn: string | null;
  nextStatus: "IN_STOCK" | "MAINTENANCE" | "LOST" | "RETIRED";
  notes?: string | null;
  returnedAt?: Date;
}

export interface ReturnAssetAssignmentResult {
  alreadyReturned: boolean;
  assetId: string;
  assetName: string;
  assetStatusBefore: AssetStatus;
  employeeName: string;
  returnedAt: Date;
  conditionIn: string;
}

/**
 * Fungsi bersama (dipakai oleh System Management `checkinAssetAction` dan HRIS Offboarding)
 * untuk mencatat pengembalian aset fisik di dalam satu transaksi Prisma secara idempoten.
 * - Bila aset sudah memiliki `returnedAt` atau kalah race condition (`count === 0`),
 *   mengembalikan `{ alreadyReturned: true }` tanpa menimpa kondisi atau status aset.
 */
export async function returnAssetAssignment(
  tx: Prisma.TransactionClient,
  p: ReturnAssetAssignmentParams,
): Promise<ReturnAssetAssignmentResult> {
  const existingAssignment = await tx.assetAssignment.findUnique({
    where: { id: p.assignmentId },
    include: {
      asset: true,
      employee: { select: { fullName: true } },
    },
  });

  if (!existingAssignment) {
    throw new Error("Data serah terima tidak ditemukan.");
  }

  const normalizedConditionIn = p.conditionIn?.trim() || "Baik / Lengkap";
  const returnDate = p.returnedAt ?? new Date();

  if (existingAssignment.returnedAt) {
    return {
      alreadyReturned: true,
      assetId: existingAssignment.assetId,
      assetName: existingAssignment.asset.name,
      assetStatusBefore: existingAssignment.asset.status,
      employeeName: existingAssignment.employee.fullName,
      returnedAt: existingAssignment.returnedAt,
      conditionIn: existingAssignment.conditionIn || normalizedConditionIn,
    };
  }

  const trimmedNotes = p.notes?.trim();
  const nextNotes = trimmedNotes
    ? `${existingAssignment.notes ? `${existingAssignment.notes} | ` : ""}${trimmedNotes}`
    : existingAssignment.notes;

  const updated = await tx.assetAssignment.updateMany({
    where: {
      id: existingAssignment.id,
      returnedAt: null,
    },
    data: {
      returnedAt: returnDate,
      conditionIn: normalizedConditionIn,
      notes: nextNotes,
    },
  });

  if (updated.count === 0) {
    return {
      alreadyReturned: true,
      assetId: existingAssignment.assetId,
      assetName: existingAssignment.asset.name,
      assetStatusBefore: existingAssignment.asset.status,
      employeeName: existingAssignment.employee.fullName,
      returnedAt: returnDate,
      conditionIn: normalizedConditionIn,
    };
  }

  await tx.asset.update({
    where: { id: existingAssignment.assetId },
    data: { status: p.nextStatus },
  });

  return {
    alreadyReturned: false,
    assetId: existingAssignment.assetId,
    assetName: existingAssignment.asset.name,
    assetStatusBefore: existingAssignment.asset.status,
    employeeName: existingAssignment.employee.fullName,
    returnedAt: returnDate,
    conditionIn: normalizedConditionIn,
  };
}
