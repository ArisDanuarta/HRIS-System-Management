"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit, getModuleFlags, isModuleActive } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, ForbiddenError } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import {
  findHighestAssetTagSequence,
  formatAssetTagWithSequence,
  getAssetTagPrefix,
} from "../../lib/asset-tag";
import {
  createAssetSchema,
  updateAssetSchema,
  deleteAssetSchema,
  checkoutAssetSchema,
  checkinAssetSchema,
  importAssetsBatchSchema,
  CreateAssetInput,
  UpdateAssetInput,
  DeleteAssetInput,
  CheckoutAssetInput,
  CheckinAssetInput,
  ImportAssetsBatchInput,
} from "../schemas/asset.schema";

class AssetActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssetActionValidationError";
  }
}

function formatAssetErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input data aset tidak valid.";
  }
  if (err instanceof ForbiddenError || err instanceof AssetActionValidationError) {
    return err.message;
  }
  return fallback;
}

async function getActorInfo(
  requiredPermission: "sysmgmt.asset.write:all" | "sysmgmt.asset.import:all" = "sysmgmt.asset.write:all",
) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new AssetActionValidationError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new AssetActionValidationError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  // Wajib memiliki izin aksi aset terkait
  assertCan(authCtx, requiredPermission);

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    authCtx,
    ip,
    userAgent,
  };
}

async function assertAssetModuleEnabled(
  moduleKey: "asset_management" | "asset_assignment",
): Promise<{ ok: false; error: string } | null> {
  const flags = await getModuleFlags(prisma);
  if (!isModuleActive(flags, moduleKey)) {
    return {
      ok: false as const,
      error:
        moduleKey === "asset_management"
          ? "Modul Inventaris Aset sedang dinonaktifkan di Tata Kelola Modul."
          : "Sub-modul Serah Terima Aset sedang dinonaktifkan di Tata Kelola Modul.",
    };
  }
  return null;
}

/**
 * Server Action: Mengambil saran tag aset unik terbaru langsung dari database.
 */
export async function getNextAssetTagAction(category: "IT" | "NON_IT") {
  try {
    await getActorInfo("sysmgmt.asset.write:all");
    const moduleError = await assertAssetModuleEnabled("asset_management");
    if (moduleError) return moduleError;
    const prefix = getAssetTagPrefix(category);
    const existingAssets = await prisma.asset.findMany({
      where: { assetTag: { startsWith: prefix } },
      select: { assetTag: true },
    });
    const highestSeq = findHighestAssetTagSequence(
      existingAssets.map((a) => a.assetTag),
      prefix,
    );
    return {
      ok: true as const,
      assetTag: formatAssetTagWithSequence(prefix, highestSeq + 1),
    };
  } catch (error: unknown) {
    return {
      ok: false as const,
      error: formatAssetErrorMessage(error, "Gagal mengambil nomor urut tag aset terbaru."),
    };
  }
}

/**
 * Server Action: Menambahkan data aset baru ke katalog inventaris.
 */
export async function createAssetAction(rawInput: CreateAssetInput) {
  try {
    const actor = await getActorInfo();
    const moduleError = await assertAssetModuleEnabled("asset_management");
    if (moduleError) return moduleError;
    const parsed = createAssetSchema.parse(rawInput);

    // Cek duplikasi tag aset
    const existing = await prisma.asset.findUnique({
      where: { assetTag: parsed.assetTag },
    });

    if (existing) {
      return {
        ok: false as const,
        error: `Tag aset "${parsed.assetTag}" sudah digunakan oleh barang lain. Silakan gunakan tag unik.`,
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.create({
        data: {
          category: parsed.category,
          type: parsed.type,
          name: parsed.name,
          brand: parsed.brand || null,
          model: parsed.model || null,
          serialNumber: parsed.serialNumber || null,
          assetTag: parsed.assetTag,
          purchaseDate: parsed.purchaseDate ? new Date(parsed.purchaseDate) : null,
          purchasePrice: parsed.purchasePrice !== undefined && parsed.purchasePrice !== null ? parsed.purchasePrice : null,
          status: parsed.status || "IN_STOCK",
          location: parsed.location || null,
          notes: parsed.notes || null,
          imageKey: parsed.imageKey || null,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "Asset",
          entityId: asset.id,
          after: {
            assetTag: asset.assetTag,
            name: asset.name,
            category: asset.category,
            status: asset.status,
            imageKey: asset.imageKey,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return asset;
    });

    revalidatePath("/aset");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { id: created.id, assetTag: created.assetTag },
      message: `Aset "${created.name}" (${created.assetTag}) berhasil ditambahkan ke inventaris.`,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat menambahkan aset.") };
  }
}

/**
 * Server Action: Memperbarui data aset yang sudah ada.
 */
export async function updateAssetAction(rawInput: UpdateAssetInput) {
  try {
    const actor = await getActorInfo();
    const moduleError = await assertAssetModuleEnabled("asset_management");
    if (moduleError) return moduleError;
    const parsed = updateAssetSchema.parse(rawInput);

    const existing = await prisma.asset.findUnique({
      where: { id: parsed.id },
    });

    if (!existing) {
      return { ok: false as const, error: "Data aset tidak ditemukan." };
    }

    // Jika tag aset diubah, cek keunikan
    if (parsed.assetTag !== existing.assetTag) {
      const duplicateTag = await prisma.asset.findUnique({
        where: { assetTag: parsed.assetTag },
      });
      if (duplicateTag) {
        return {
          ok: false as const,
          error: `Tag aset "${parsed.assetTag}" sudah digunakan oleh barang lain.`,
        };
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.update({
        where: { id: parsed.id },
        data: {
          category: parsed.category,
          type: parsed.type,
          name: parsed.name,
          brand: parsed.brand || null,
          model: parsed.model || null,
          serialNumber: parsed.serialNumber || null,
          assetTag: parsed.assetTag,
          purchaseDate: parsed.purchaseDate ? new Date(parsed.purchaseDate) : null,
          purchasePrice: parsed.purchasePrice !== undefined && parsed.purchasePrice !== null ? parsed.purchasePrice : null,
          status: parsed.status,
          location: parsed.location || null,
          notes: parsed.notes || null,
          imageKey: parsed.imageKey !== undefined ? (parsed.imageKey || null) : existing.imageKey,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "Asset",
          entityId: asset.id,
          before: {
            name: existing.name,
            assetTag: existing.assetTag,
            status: existing.status,
            location: existing.location,
            imageKey: existing.imageKey,
          },
          after: {
            name: asset.name,
            assetTag: asset.assetTag,
            status: asset.status,
            location: asset.location,
            imageKey: asset.imageKey,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return asset;
    });

    // Orphan file cleanup: bersihkan berkas fisik lama setelah transaksi DB berhasil
    if (
      parsed.imageKey !== undefined &&
      existing.imageKey &&
      existing.imageKey !== (parsed.imageKey || null)
    ) {
      try {
        const storage = getStorageProvider();
        await storage.delete(existing.imageKey);
      } catch (storageErr) {
        console.error("Gagal membersihkan berkas gambar lama di storage:", storageErr);
      }
    }

    revalidatePath("/aset");
    revalidatePath(`/aset/${parsed.id}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { id: updated.id, assetTag: updated.assetTag },
      message: `Data aset "${updated.name}" berhasil diperbarui.`,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat memperbarui aset.") };
  }
}

/**
 * Server Action: Menghapus data aset dari katalog inventaris.
 */
export async function deleteAssetAction(rawInput: DeleteAssetInput) {
  try {
    const actor = await getActorInfo();
    const moduleError = await assertAssetModuleEnabled("asset_management");
    if (moduleError) return moduleError;
    const parsed = deleteAssetSchema.parse(rawInput);

    const existing = await prisma.asset.findUnique({
      where: { id: parsed.id },
      include: {
        assignments: {
          where: { returnedAt: null },
        },
      },
    });

    if (!existing) {
      return { ok: false as const, error: "Data aset tidak ditemukan." };
    }

    // Cegah penghapusan jika sedang dipinjamkan
    if (existing.assignments.length > 0) {
      return {
        ok: false as const,
        error: "Aset sedang dipinjamkan kepada karyawan. Harap selesaikan proses serah terima kembali (check-in) terlebih dahulu sebelum menghapus.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.asset.delete({
        where: { id: parsed.id },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "Asset",
          entityId: existing.id,
          before: {
            name: existing.name,
            assetTag: existing.assetTag,
            serialNumber: existing.serialNumber,
            imageKey: existing.imageKey,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    // Orphan file cleanup: bersihkan foto fisik aset setelah transaksi DB berhasil
    if (existing.imageKey) {
      try {
        const storage = getStorageProvider();
        await storage.delete(existing.imageKey);
      } catch (storageErr) {
        console.error("Gagal membersihkan berkas gambar aset yang dihapus di storage:", storageErr);
      }
    }

    revalidatePath("/aset");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      message: `Aset "${existing.name}" (${existing.assetTag}) berhasil dihapus.`,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat menghapus aset.") };
  }
}

/**
 * Server Action: Melakukan serah terima aset ke pegawai (Checkout).
 * Memeriksa keteraktifan sub-fitur `module.asset_assignment.enabled`.
 */
export async function checkoutAssetAction(rawInput: CheckoutAssetInput) {
  try {
    const actor = await getActorInfo();

    // Verifikasi keteraktifan feature flag sub-fitur serah terima dan modul inventaris aset
    const assignmentModuleError = await assertAssetModuleEnabled("asset_assignment");
    if (assignmentModuleError) return assignmentModuleError;
    const assetModuleError = await assertAssetModuleEnabled("asset_management");
    if (assetModuleError) return assetModuleError;

    const parsed = checkoutAssetSchema.parse(rawInput);

    // Ambil pegawai penerima (pastikan aktif dan tidak di-soft-delete)
    const employee = await prisma.employee.findUnique({
      where: { id: parsed.employeeId },
      select: { id: true, fullName: true, status: true, deletedAt: true },
    });

    if (!employee || employee.deletedAt !== null || employee.status !== "ACTIVE") {
      return {
        ok: false as const,
        error: "Pegawai penerima tidak ditemukan atau statusnya tidak aktif.",
      };
    }

    const assignedDate = parsed.assignedAt ? new Date(parsed.assignedAt) : new Date();

    const txResult = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUnique({
        where: { id: parsed.assetId },
        select: { id: true, name: true, assetTag: true, status: true },
      });

      if (!asset) {
        throw new AssetActionValidationError("Aset tidak ditemukan.");
      }

      // Update bersyarat untuk mencegah race condition double-checkout
      const updated = await tx.asset.updateMany({
        where: {
          id: asset.id,
          status: { not: "ASSIGNED" },
          assignments: { none: { returnedAt: null } },
        },
        data: { status: "ASSIGNED" },
      });

      if (updated.count === 0) {
        throw new AssetActionValidationError(
          `Aset "${asset.name}" (${asset.assetTag}) sedang dipinjamkan kepada staf lain.`,
        );
      }

      const assignment = await tx.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employee.id,
          assignedAt: assignedDate,
          conditionOut: parsed.conditionOut || "Baik / Normal",
          notes: parsed.notes || null,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CHECKOUT",
          entityType: "AssetAssignment",
          entityId: assignment.id,
          before: { assetStatus: asset.status },
          after: {
            assetId: asset.id,
            assetTag: asset.assetTag,
            employeeId: employee.id,
            employeeName: employee.fullName,
            conditionOut: parsed.conditionOut || "Baik / Normal",
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { asset, assignment };
    });

    revalidatePath("/aset");
    revalidatePath(`/aset/${txResult.asset.id}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { assignmentId: txResult.assignment.id },
      message: `Aset "${txResult.asset.name}" berhasil diserahkan kepada ${employee.fullName}.`,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat serah terima aset.") };
  }
}

/**
 * Server Action: Menerima pengembalian aset dari staf (Checkin).
 * Memeriksa keteraktifan sub-fitur `module.asset_assignment.enabled`.
 */
export async function checkinAssetAction(rawInput: CheckinAssetInput) {
  try {
    const actor = await getActorInfo();

    const assignmentModuleError = await assertAssetModuleEnabled("asset_assignment");
    if (assignmentModuleError) return assignmentModuleError;
    const assetModuleError = await assertAssetModuleEnabled("asset_management");
    if (assetModuleError) return assetModuleError;

    const parsed = checkinAssetSchema.parse(rawInput);
    const returnDate = parsed.returnedAt ? new Date(parsed.returnedAt) : new Date();

    const assignment = await prisma.$transaction(async (tx) => {
      const existingAssignment = await tx.assetAssignment.findUnique({
        where: { id: parsed.assignmentId },
        include: {
          asset: true,
          employee: { select: { fullName: true } },
        },
      });

      if (!existingAssignment) {
        throw new AssetActionValidationError("Data serah terima tidak ditemukan.");
      }

      // Update bersyarat untuk mencegah race condition double-checkin
      const updated = await tx.assetAssignment.updateMany({
        where: {
          id: existingAssignment.id,
          returnedAt: null,
        },
        data: {
          returnedAt: returnDate,
          conditionIn: parsed.conditionIn || "Baik / Lengkap",
          notes: parsed.notes
            ? `${existingAssignment.notes ? existingAssignment.notes + " | " : ""}${parsed.notes}`
            : existingAssignment.notes,
        },
      });

      if (updated.count === 0) {
        throw new AssetActionValidationError("Aset ini sudah tercatat telah dikembalikan sebelumnya.");
      }

      await tx.asset.update({
        where: { id: existingAssignment.assetId },
        data: { status: parsed.nextStatus },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CHECKIN",
          entityType: "AssetAssignment",
          entityId: existingAssignment.id,
          before: {
            assetStatus: existingAssignment.asset.status,
            returnedAt: null,
          },
          after: {
            returnedAt: returnDate,
            conditionIn: parsed.conditionIn || "Baik / Lengkap",
            nextStatus: parsed.nextStatus,
            employeeName: existingAssignment.employee.fullName,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return existingAssignment;
    });

    revalidatePath("/aset");
    revalidatePath(`/aset/${assignment.assetId}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      message: `Pengembalian aset "${assignment.asset.name}" dari ${assignment.employee.fullName} berhasil dicatat. Status aset kini: ${parsed.nextStatus}.`,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat mencatat pengembalian aset.") };
  }
}

export interface FailedImportRow {
  row: number;
  name: string;
  assetTag?: string;
  reason: string;
}

/**
 * Server Action: Impor massal data aset dari spreadsheet Excel (.xlsx).
 * Menangani validasi tag unik, auto-generate tag jika kosong, batch insert, dan audit log.
 */
export async function importAssetsBatchAction(rawInput: ImportAssetsBatchInput) {
  try {
    const actor = await getActorInfo("sysmgmt.asset.import:all");
    const moduleError = await assertAssetModuleEnabled("asset_management");
    if (moduleError) return moduleError;
    const parsed = importAssetsBatchSchema.parse(rawInput);
    const { rows } = parsed;

    if (rows.length === 0) {
      return { ok: false as const, error: "Tidak ada baris data aset untuk diimpor." };
    }

    const currentYear = new Date().getFullYear();
    const failedRows: FailedImportRow[] = [];
    const validRowsToCreate: Array<{
      category: "IT" | "NON_IT";
      type: string;
      name: string;
      brand: string | null;
      model: string | null;
      serialNumber: string | null;
      assetTag: string;
      purchaseDate: Date | null;
      purchasePrice: number | null;
      status: "IN_STOCK" | "ASSIGNED" | "MAINTENANCE" | "RETIRED" | "LOST";
      location: string | null;
      notes: string | null;
    }> = [];

    // Kumpulkan tag aset yang sudah ada di database untuk deteksi duplikasi dan sequence tertinggi numerik
    const existingAssets = await prisma.asset.findMany({
      select: { assetTag: true },
    });
    const existingTagList = existingAssets.map((a) => a.assetTag);
    const existingTags = new Set(existingTagList.map((tag) => tag.toUpperCase()));

    const prefixIt = getAssetTagPrefix("IT", currentYear);
    const prefixNonIt = getAssetTagPrefix("NON_IT", currentYear);

    let nextItSeq = findHighestAssetTagSequence(existingTagList, prefixIt);
    let nextNonItSeq = findHighestAssetTagSequence(existingTagList, prefixNonIt);

    const batchTagsInFlight = new Set<string>();

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      const rowNum = i + 1; // 1-indexed

      let targetTag = (row.assetTag || "").trim();

      if (targetTag.length > 0) {
        const upperTag = targetTag.toUpperCase();
        if (existingTags.has(upperTag)) {
          failedRows.push({
            row: rowNum,
            name: row.name,
            assetTag: targetTag,
            reason: `Tag aset "${targetTag}" sudah terdaftar di database.`,
          });
          continue;
        }

        if (batchTagsInFlight.has(upperTag)) {
          failedRows.push({
            row: rowNum,
            name: row.name,
            assetTag: targetTag,
            reason: `Tag aset "${targetTag}" duplikat di dalam berkas impor ini.`,
          });
          continue;
        }

        batchTagsInFlight.add(upperTag);
      } else {
        // Auto-generate tag berurutan
        let generatedTag = "";
        if (row.category === "IT") {
          do {
            nextItSeq += 1;
            generatedTag = `${prefixIt}${String(nextItSeq).padStart(4, "0")}`;
          } while (
            existingTags.has(generatedTag.toUpperCase()) ||
            batchTagsInFlight.has(generatedTag.toUpperCase())
          );
        } else {
          do {
            nextNonItSeq += 1;
            generatedTag = `${prefixNonIt}${String(nextNonItSeq).padStart(4, "0")}`;
          } while (
            existingTags.has(generatedTag.toUpperCase()) ||
            batchTagsInFlight.has(generatedTag.toUpperCase())
          );
        }

        targetTag = generatedTag;
        batchTagsInFlight.add(targetTag.toUpperCase());
      }

      // Validasi tanggal
      let parsedDate: Date | null = null;
      if (row.purchaseDate) {
        const d = new Date(row.purchaseDate);
        if (!isNaN(d.getTime())) {
          parsedDate = d;
        }
      }

      validRowsToCreate.push({
        category: row.category,
        type: row.type.trim(),
        name: row.name.trim(),
        brand: row.brand ? row.brand.trim() : null,
        model: row.model ? row.model.trim() : null,
        serialNumber: row.serialNumber ? row.serialNumber.trim() : null,
        assetTag: targetTag,
        purchaseDate: parsedDate,
        purchasePrice:
          row.purchasePrice !== undefined && row.purchasePrice !== null ? row.purchasePrice : null,
        status: row.status || "IN_STOCK",
        location: row.location ? row.location.trim() : null,
        notes: row.notes ? row.notes.trim() : null,
      });
    }

    // Eksekusi insert massal dan audit log dalam satu transaksi
    const importedCount = await prisma.$transaction(async (tx) => {
      let count = 0;
      if (validRowsToCreate.length > 0) {
        const created = await tx.asset.createMany({
          data: validRowsToCreate.map((item) => ({
            category: item.category,
            type: item.type,
            name: item.name,
            brand: item.brand,
            model: item.model,
            serialNumber: item.serialNumber,
            assetTag: item.assetTag,
            purchaseDate: item.purchaseDate,
            purchasePrice: item.purchasePrice,
            status: item.status,
            location: item.location,
            notes: item.notes,
          })),
        });
        count = created.count;
      }

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "IMPORT",
          entityType: "Asset",
          entityId: "batch",
          after: {
            totalSubmitted: rows.length,
            importedCount: count,
            failedCount: failedRows.length,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return count;
    });

    revalidatePath("/aset");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      importedCount,
      failedRows,
      totalProcessed: rows.length,
    };
  } catch (error: unknown) {
    return { ok: false as const, error: formatAssetErrorMessage(error, "Terjadi kesalahan saat memproses impor massal aset.") };
  }
}
