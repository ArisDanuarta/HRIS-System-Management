"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit, getModuleFlags, isModuleActive } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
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

function formatAssetErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input data aset tidak valid.";
  }
  return err instanceof Error ? err.message : fallback;
}

async function getActorInfo() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  // Wajib memiliki izin tulis aset
  assertCan(authCtx, "sysmgmt.asset.write:all");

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

/**
 * Server Action: Menambahkan data aset baru ke katalog inventaris.
 */
export async function createAssetAction(rawInput: CreateAssetInput) {
  try {
    const actor = await getActorInfo();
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

    const created = await prisma.asset.create({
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

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "sysmgmt",
      action: "CREATE",
      entityType: "Asset",
      entityId: created.id,
      after: {
        assetTag: created.assetTag,
        name: created.name,
        category: created.category,
        status: created.status,
        imageKey: created.imageKey,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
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

    const updated = await prisma.asset.update({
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

    // Orphan file cleanup: jika foto aset diubah atau dihapus, bersihkan berkas fisik lama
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

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "sysmgmt",
      action: "UPDATE",
      entityType: "Asset",
      entityId: updated.id,
      before: {
        name: existing.name,
        assetTag: existing.assetTag,
        status: existing.status,
        location: existing.location,
        imageKey: existing.imageKey,
      },
      after: {
        name: updated.name,
        assetTag: updated.assetTag,
        status: updated.status,
        location: updated.location,
        imageKey: updated.imageKey,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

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

    await prisma.asset.delete({
      where: { id: parsed.id },
    });

    // Orphan file cleanup: bersihkan foto fisik aset di storage jika ada
    if (existing.imageKey) {
      try {
        const storage = getStorageProvider();
        await storage.delete(existing.imageKey);
      } catch (storageErr) {
        console.error("Gagal membersihkan berkas gambar aset yang dihapus di storage:", storageErr);
      }
    }

    await writeAudit({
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
    });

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

    // Verifikasi keteraktifan feature flag sub-fitur serah terima
    const flags = await getModuleFlags(prisma);
    if (!isModuleActive(flags, "asset_assignment")) {
      return {
        ok: false as const,
        error: "Sub-modul Serah Terima Aset sedang dinonaktifkan di Tata Kelola Modul.",
      };
    }

    const parsed = checkoutAssetSchema.parse(rawInput);

    // Ambil aset
    const asset = await prisma.asset.findUnique({
      where: { id: parsed.assetId },
      include: {
        assignments: {
          where: { returnedAt: null },
        },
      },
    });

    if (!asset) {
      return { ok: false as const, error: "Aset tidak ditemukan." };
    }

    if (asset.assignments.length > 0 || asset.status === "ASSIGNED") {
      return {
        ok: false as const,
        error: `Aset "${asset.name}" (${asset.assetTag}) sedang dipinjamkan kepada staf lain.`,
      };
    }

    // Ambil pegawai penerima
    const employee = await prisma.employee.findUnique({
      where: { id: parsed.employeeId },
      select: { id: true, fullName: true, status: true },
    });

    if (!employee || employee.status !== "ACTIVE") {
      return {
        ok: false as const,
        error: "Pegawai penerima tidak ditemukan atau statusnya tidak aktif.",
      };
    }

    const assignedDate = parsed.assignedAt ? new Date(parsed.assignedAt) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      // 1. Buat record peminjaman
      const assignment = await tx.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: employee.id,
          assignedAt: assignedDate,
          conditionOut: parsed.conditionOut || "Baik / Normal",
          notes: parsed.notes || null,
        },
      });

      // 2. Update status aset ke ASSIGNED
      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "ASSIGNED" },
      });

      return assignment;
    });

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "sysmgmt",
      action: "CHECKOUT",
      entityType: "AssetAssignment",
      entityId: result.id,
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
    });

    revalidatePath("/aset");
    revalidatePath(`/aset/${asset.id}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { assignmentId: result.id },
      message: `Aset "${asset.name}" berhasil diserahkan kepada ${employee.fullName}.`,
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

    const flags = await getModuleFlags(prisma);
    if (!isModuleActive(flags, "asset_assignment")) {
      return {
        ok: false as const,
        error: "Sub-modul Serah Terima Aset sedang dinonaktifkan di Tata Kelola Modul.",
      };
    }

    const parsed = checkinAssetSchema.parse(rawInput);

    const assignment = await prisma.assetAssignment.findUnique({
      where: { id: parsed.assignmentId },
      include: {
        asset: true,
        employee: { select: { fullName: true } },
      },
    });

    if (!assignment) {
      return { ok: false as const, error: "Data serah terima tidak ditemukan." };
    }

    if (assignment.returnedAt !== null) {
      return { ok: false as const, error: "Aset ini sudah tercatat telah dikembalikan sebelumnya." };
    }

    const returnDate = parsed.returnedAt ? new Date(parsed.returnedAt) : new Date();

    await prisma.$transaction(async (tx) => {
      // 1. Tutup assignment dengan returnedAt & conditionIn
      await tx.assetAssignment.update({
        where: { id: assignment.id },
        data: {
          returnedAt: returnDate,
          conditionIn: parsed.conditionIn || "Baik / Lengkap",
          notes: parsed.notes ? `${assignment.notes ? assignment.notes + " | " : ""}${parsed.notes}` : assignment.notes,
        },
      });

      // 2. Update status aset (IN_STOCK / MAINTENANCE / RETIRED)
      await tx.asset.update({
        where: { id: assignment.assetId },
        data: { status: parsed.nextStatus },
      });
    });

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "sysmgmt",
      action: "CHECKIN",
      entityType: "AssetAssignment",
      entityId: assignment.id,
      before: {
        assetStatus: assignment.asset.status,
        returnedAt: null,
      },
      after: {
        returnedAt: returnDate,
        conditionIn: parsed.conditionIn || "Baik / Lengkap",
        nextStatus: parsed.nextStatus,
        employeeName: assignment.employee.fullName,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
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
    const actor = await getActorInfo();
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

    // Kumpulkan tag aset yang sudah ada di database untuk deteksi duplikasi
    const existingAssets = await prisma.asset.findMany({
      select: { assetTag: true },
    });
    const existingTags = new Set(existingAssets.map((a) => a.assetTag.toUpperCase()));

    // Kumpulkan sequence tertinggi terkini untuk auto-generate tag
    const prefixIt = `PSPK-IT-${currentYear}-`;
    const prefixNonIt = `PSPK-NON_IT-${currentYear}-`;

    const [latestItTag, latestNonItTag] = await Promise.all([
      prisma.asset.findFirst({
        where: { assetTag: { startsWith: prefixIt } },
        orderBy: { assetTag: "desc" },
        select: { assetTag: true },
      }),
      prisma.asset.findFirst({
        where: { assetTag: { startsWith: prefixNonIt } },
        orderBy: { assetTag: "desc" },
        select: { assetTag: true },
      }),
    ]);

    const getSeqFromTag = (tag: string | null | undefined): number => {
      if (!tag) return 0;
      const m = tag.match(/-(\d+)$/);
      return m && m[1] ? parseInt(m[1], 10) : 0;
    };

    let nextItSeq = getSeqFromTag(latestItTag?.assetTag);
    let nextNonItSeq = getSeqFromTag(latestNonItTag?.assetTag);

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

    // Eksekusi insert massal dalam transaksi
    let importedCount = 0;
    if (validRowsToCreate.length > 0) {
      await prisma.$transaction(async (tx) => {
        for (const item of validRowsToCreate) {
          await tx.asset.create({
            data: {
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
            },
          });
          importedCount += 1;
        }
      });
    }

    // Tulis Audit Log
    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "sysmgmt",
      action: "IMPORT",
      entityType: "Asset",
      entityId: "batch",
      after: {
        totalSubmitted: rows.length,
        importedCount,
        failedCount: failedRows.length,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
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
