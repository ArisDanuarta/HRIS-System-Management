"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma, writeAudit, TIMESHEET_SETTING_KEYS, DEFAULT_TIMESHEET_CONFIG } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, ForbiddenError } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import {
  createDocumentCategorySchema,
  updateDocumentCategorySchema,
  deleteDocumentCategorySchema,
  toggleDocumentCategoryStatusSchema,
  createAssetTypeSchema,
  updateAssetTypeSchema,
  deleteAssetTypeSchema,
  toggleAssetTypeStatusSchema,
  createAssetLocationSchema,
  updateAssetLocationSchema,
  deleteAssetLocationSchema,
  toggleAssetLocationStatusSchema,
  updateSystemPreferencesSchema,
  updateTimesheetSettingsSchema,
  CreateDocumentCategoryInput,
  UpdateDocumentCategoryInput,
  CreateAssetTypeInput,
  UpdateAssetTypeInput,
  CreateAssetLocationInput,
  UpdateAssetLocationInput,
  UpdateSystemPreferencesInput,
  UpdateTimesheetSettingsInput,
} from "../schemas/settings.schema";

class SettingsActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsActionValidationError";
  }
}

function formatSettingsErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof SettingsActionValidationError || error instanceof ForbiddenError) {
    return error.message;
  }

  return fallback;
}

async function getActorInfo() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new SettingsActionValidationError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new SettingsActionValidationError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  assertCan(authCtx, "sysmgmt.settings.manage");

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    ip,
    userAgent,
  };
}

// ==========================================
// 1. ACTION KATEGORI DOKUMEN
// ==========================================

export async function createDocumentCategoryAction(rawInput: CreateDocumentCategoryInput) {
  try {
    const actor = await getActorInfo();
    const parsed = createDocumentCategorySchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data kategori dokumen tidak valid.",
      };
    }

    const { name, codePrefix, description, color, isActive } = parsed.data;

    const category = await prisma.$transaction(async (tx) => {
      // Cek duplikasi nama
      const existingName = await tx.documentCategory.findUnique({ where: { name } });
      if (existingName) {
        throw new SettingsActionValidationError(`Kategori dengan nama "${name}" sudah terdaftar.`);
      }

      // Cek duplikasi prefix
      const existingPrefix = await tx.documentCategory.findUnique({ where: { codePrefix } });
      if (existingPrefix) {
        throw new SettingsActionValidationError(
          `Prefix kode "${codePrefix}" sudah digunakan oleh kategori lain.`,
        );
      }

      const created = await tx.documentCategory.create({
        data: {
          name,
          codePrefix,
          description: description ?? null,
          color: color ?? "blue",
          isActive: isActive ?? true,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "DocumentCategory",
          entityId: created.id,
          after: {
            id: created.id,
            name: created.name,
            codePrefix: created.codePrefix,
            color: created.color,
            isActive: created.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/dokumen");

    return { ok: true as const, data: category };
  } catch (error) {
    console.error("Gagal membuat kategori dokumen:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat membuat kategori.",
      ),
    };
  }
}

export async function updateDocumentCategoryAction(rawInput: UpdateDocumentCategoryInput) {
  try {
    const actor = await getActorInfo();
    const parsed = updateDocumentCategorySchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data kategori dokumen tidak valid.",
      };
    }

    const { id, name, codePrefix, description, color, isActive } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.documentCategory.findUnique({ where: { id } });
      if (!existing) {
        throw new SettingsActionValidationError("Kategori dokumen tidak ditemukan.");
      }

      // Cek duplikasi nama jika berubah
      if (name !== existing.name) {
        const duplicateName = await tx.documentCategory.findUnique({ where: { name } });
        if (duplicateName) {
          throw new SettingsActionValidationError(`Kategori dengan nama "${name}" sudah terdaftar.`);
        }
      }

      // Cek duplikasi prefix jika berubah
      if (codePrefix !== existing.codePrefix) {
        const duplicatePrefix = await tx.documentCategory.findUnique({ where: { codePrefix } });
        if (duplicatePrefix) {
          throw new SettingsActionValidationError(
            `Prefix kode "${codePrefix}" sudah digunakan oleh kategori lain.`,
          );
        }
      }

      const nextCategory = await tx.documentCategory.update({
        where: { id },
        data: {
          name,
          codePrefix,
          description: description ?? null,
          color: color ?? existing.color,
          isActive: isActive !== undefined ? isActive : existing.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "DocumentCategory",
          entityId: id,
          before: {
            name: existing.name,
            codePrefix: existing.codePrefix,
            color: existing.color,
            isActive: existing.isActive,
          },
          after: {
            name: nextCategory.name,
            codePrefix: nextCategory.codePrefix,
            color: nextCategory.color,
            isActive: nextCategory.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextCategory;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/dokumen");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal memperbarui kategori dokumen:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat memperbarui kategori.",
      ),
    };
  }
}

export async function toggleDocumentCategoryStatusAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = toggleDocumentCategoryStatusSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID kategori dokumen wajib disertakan." };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.documentCategory.findUnique({ where: { id: parsed.data.id } });
      if (!existing) {
        throw new SettingsActionValidationError("Kategori dokumen tidak ditemukan.");
      }

      const nextCategory = await tx.documentCategory.update({
        where: { id: existing.id },
        data: { isActive: !existing.isActive },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "DocumentCategory",
          entityId: existing.id,
          before: { isActive: existing.isActive },
          after: { isActive: nextCategory.isActive },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextCategory;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/dokumen");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal mengubah status kategori:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat mengubah status kategori.",
      ),
    };
  }
}

export async function deleteDocumentCategoryAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = deleteDocumentCategorySchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID kategori dokumen wajib disertakan." };
    }

    const deletedId = await prisma.$transaction(async (tx) => {
      const existing = await tx.documentCategory.findUnique({
        where: { id: parsed.data.id },
        include: {
          _count: {
            select: { documents: true },
          },
        },
      });

      if (!existing) {
        throw new SettingsActionValidationError("Kategori dokumen tidak ditemukan.");
      }

      // Cek keterikatan dokumen
      const legacyDocCount = await tx.document.count({
        where: {
          OR: [{ categoryId: existing.id }, { category: existing.name }],
        },
      });

      if (existing._count.documents > 0 || legacyDocCount > 0) {
        const count = Math.max(existing._count.documents, legacyDocCount);
        throw new SettingsActionValidationError(
          `Kategori "${existing.name}" tidak dapat dihapus karena masih digunakan oleh ${count} dokumen. Anda dapat menonaktifkannya agar tidak muncul di form dokumen baru.`,
        );
      }

      await tx.documentCategory.delete({ where: { id: existing.id } });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "DocumentCategory",
          entityId: existing.id,
          before: {
            id: existing.id,
            name: existing.name,
            codePrefix: existing.codePrefix,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return existing.id;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/dokumen");

    return { ok: true as const, id: deletedId };
  } catch (error) {
    console.error("Gagal menghapus kategori dokumen:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat menghapus kategori dokumen.",
      ),
    };
  }
}

// ==========================================
// 2. ACTION MASTER TIPE ASET
// ==========================================

export async function createAssetTypeAction(rawInput: CreateAssetTypeInput) {
  try {
    const actor = await getActorInfo();
    const parsed = createAssetTypeSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data tipe aset tidak valid.",
      };
    }

    const { name, category, description, isActive } = parsed.data;

    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetType.findUnique({ where: { name } });
      if (existing) {
        throw new SettingsActionValidationError(`Tipe aset "${name}" sudah terdaftar.`);
      }

      const nextAssetType = await tx.assetType.create({
        data: {
          name,
          category,
          description: description ?? null,
          isActive: isActive ?? true,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "AssetType",
          entityId: nextAssetType.id,
          after: {
            id: nextAssetType.id,
            name: nextAssetType.name,
            category: nextAssetType.category,
            isActive: nextAssetType.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextAssetType;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: created };
  } catch (error) {
    console.error("Gagal membuat tipe aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat membuat tipe aset.",
      ),
    };
  }
}

export async function updateAssetTypeAction(rawInput: UpdateAssetTypeInput) {
  try {
    const actor = await getActorInfo();
    const parsed = updateAssetTypeSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data tipe aset tidak valid.",
      };
    }

    const { id, name, category, description, isActive } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetType.findUnique({ where: { id } });
      if (!existing) {
        throw new SettingsActionValidationError("Tipe aset tidak ditemukan.");
      }

      if (name !== existing.name) {
        const duplicate = await tx.assetType.findUnique({ where: { name } });
        if (duplicate) {
          throw new SettingsActionValidationError(`Tipe aset "${name}" sudah terdaftar.`);
        }
      }

      const nextAssetType = await tx.assetType.update({
        where: { id },
        data: {
          name,
          category,
          description: description ?? null,
          isActive: isActive !== undefined ? isActive : existing.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "AssetType",
          entityId: id,
          before: {
            name: existing.name,
            category: existing.category,
            isActive: existing.isActive,
          },
          after: {
            name: nextAssetType.name,
            category: nextAssetType.category,
            isActive: nextAssetType.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextAssetType;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal memperbarui tipe aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat memperbarui tipe aset.",
      ),
    };
  }
}

export async function toggleAssetTypeStatusAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = toggleAssetTypeStatusSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID tipe aset wajib disertakan." };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetType.findUnique({ where: { id: parsed.data.id } });
      if (!existing) {
        throw new SettingsActionValidationError("Tipe aset tidak ditemukan.");
      }

      const nextAssetType = await tx.assetType.update({
        where: { id: existing.id },
        data: { isActive: !existing.isActive },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "AssetType",
          entityId: existing.id,
          before: { isActive: existing.isActive },
          after: { isActive: nextAssetType.isActive },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextAssetType;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal mengubah status tipe aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat mengubah status tipe aset.",
      ),
    };
  }
}

export async function deleteAssetTypeAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = deleteAssetTypeSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID tipe aset wajib disertakan." };
    }

    const deletedId = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetType.findUnique({ where: { id: parsed.data.id } });
      if (!existing) {
        throw new SettingsActionValidationError("Tipe aset tidak ditemukan.");
      }

      const assetCount = await tx.asset.count({
        where: { type: existing.name },
      });

      if (assetCount > 0) {
        throw new SettingsActionValidationError(
          `Tipe aset "${existing.name}" tidak dapat dihapus karena tercatat pada ${assetCount} inventaris aset aktif. Anda dapat menonaktifkannya.`,
        );
      }

      await tx.assetType.delete({ where: { id: existing.id } });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "AssetType",
          entityId: existing.id,
          before: { id: existing.id, name: existing.name, category: existing.category },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return existing.id;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, id: deletedId };
  } catch (error) {
    console.error("Gagal menghapus tipe aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat menghapus tipe aset.",
      ),
    };
  }
}

// ==========================================
// 3. ACTION MASTER LOKASI ASET
// ==========================================

export async function createAssetLocationAction(rawInput: CreateAssetLocationInput) {
  try {
    const actor = await getActorInfo();
    const parsed = createAssetLocationSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data lokasi aset tidak valid.",
      };
    }

    const { name, building, floor, description, isActive } = parsed.data;

    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetLocation.findUnique({ where: { name } });
      if (existing) {
        throw new SettingsActionValidationError(`Lokasi/ruangan "${name}" sudah terdaftar.`);
      }

      const nextLocation = await tx.assetLocation.create({
        data: {
          name,
          building: building ?? null,
          floor: floor ?? null,
          description: description ?? null,
          isActive: isActive ?? true,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "AssetLocation",
          entityId: nextLocation.id,
          after: {
            id: nextLocation.id,
            name: nextLocation.name,
            building: nextLocation.building,
            floor: nextLocation.floor,
            isActive: nextLocation.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextLocation;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: created };
  } catch (error) {
    console.error("Gagal membuat lokasi aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat membuat lokasi aset.",
      ),
    };
  }
}

export async function updateAssetLocationAction(rawInput: UpdateAssetLocationInput) {
  try {
    const actor = await getActorInfo();
    const parsed = updateAssetLocationSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data lokasi aset tidak valid.",
      };
    }

    const { id, name, building, floor, description, isActive } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetLocation.findUnique({ where: { id } });
      if (!existing) {
        throw new SettingsActionValidationError("Lokasi aset tidak ditemukan.");
      }

      if (name !== existing.name) {
        const duplicate = await tx.assetLocation.findUnique({ where: { name } });
        if (duplicate) {
          throw new SettingsActionValidationError(`Lokasi/ruangan "${name}" sudah terdaftar.`);
        }
      }

      const nextLocation = await tx.assetLocation.update({
        where: { id },
        data: {
          name,
          building: building ?? null,
          floor: floor ?? null,
          description: description ?? null,
          isActive: isActive !== undefined ? isActive : existing.isActive,
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "AssetLocation",
          entityId: id,
          before: {
            name: existing.name,
            building: existing.building,
            isActive: existing.isActive,
          },
          after: {
            name: nextLocation.name,
            building: nextLocation.building,
            isActive: nextLocation.isActive,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextLocation;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal memperbarui lokasi aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat memperbarui lokasi aset.",
      ),
    };
  }
}

export async function toggleAssetLocationStatusAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = toggleAssetLocationStatusSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID lokasi aset wajib disertakan." };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetLocation.findUnique({ where: { id: parsed.data.id } });
      if (!existing) {
        throw new SettingsActionValidationError("Lokasi aset tidak ditemukan.");
      }

      const nextLocation = await tx.assetLocation.update({
        where: { id: existing.id },
        data: { isActive: !existing.isActive },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "AssetLocation",
          entityId: existing.id,
          before: { isActive: existing.isActive },
          after: { isActive: nextLocation.isActive },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextLocation;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, data: updated };
  } catch (error) {
    console.error("Gagal mengubah status lokasi aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat mengubah status lokasi aset.",
      ),
    };
  }
}

export async function deleteAssetLocationAction(input: { id: string }) {
  try {
    const actor = await getActorInfo();
    const parsed = deleteAssetLocationSchema.safeParse(input);

    if (!parsed.success) {
      return { ok: false as const, error: "ID lokasi aset wajib disertakan." };
    }

    const deletedId = await prisma.$transaction(async (tx) => {
      const existing = await tx.assetLocation.findUnique({ where: { id: parsed.data.id } });
      if (!existing) {
        throw new SettingsActionValidationError("Lokasi aset tidak ditemukan.");
      }

      const assetCount = await tx.asset.count({
        where: { location: existing.name },
      });

      if (assetCount > 0) {
        throw new SettingsActionValidationError(
          `Lokasi "${existing.name}" tidak dapat dihapus karena tercatat pada ${assetCount} inventaris aset. Anda dapat menonaktifkannya.`,
        );
      }

      await tx.assetLocation.delete({ where: { id: existing.id } });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "AssetLocation",
          entityId: existing.id,
          before: { id: existing.id, name: existing.name, building: existing.building },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return existing.id;
    });

    revalidatePath("/pengaturan");
    revalidatePath("/aset");

    return { ok: true as const, id: deletedId };
  } catch (error) {
    console.error("Gagal menghapus lokasi aset:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat menghapus lokasi aset.",
      ),
    };
  }
}

// ==========================================
// 4. ACTION PREFERENSI SISTEM GLOBAL
// ==========================================

export async function updateSystemPreferencesAction(rawInput: UpdateSystemPreferencesInput) {
  try {
    const actor = await getActorInfo();
    const parsed = updateSystemPreferencesSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Nilai preferensi sistem tidak valid.",
      };
    }

    const { maxUploadMb, auditRetentionDays, sessionTimeoutMins } = parsed.data;

    await prisma.$transaction(async (tx) => {
      // Ambil preferensi lama
      const oldSettings = await tx.systemSetting.findMany({
        where: {
          key: {
            in: [
              "system.max_upload_mb",
              "system.audit_retention_days",
              "system.session_timeout_mins",
            ],
          },
        },
      });

      const oldMap = new Map<string, string>();
      for (const s of oldSettings) {
        oldMap.set(s.key, s.value);
      }

      const preferenceSpecs = [
        {
          key: "system.max_upload_mb",
          value: String(maxUploadMb),
          description: "Batas ukuran maksimal berkas yang diunggah (MB)",
        },
        {
          key: "system.audit_retention_days",
          value: String(auditRetentionDays),
          description: "Masa retensi penyimpanan log audit sistem (Hari)",
        },
        {
          key: "system.session_timeout_mins",
          value: String(sessionTimeoutMins),
          description: "Masa aktif kedaluwarsa sesi login pengguna (Menit)",
        },
      ];

      for (const spec of preferenceSpecs) {
        await tx.systemSetting.upsert({
          where: { key: spec.key },
          update: { value: spec.value, updatedBy: actor.email },
          create: {
            key: spec.key,
            value: spec.value,
            category: "PREFERENCE",
            description: spec.description,
            updatedBy: actor.email,
          },
        });
      }

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "SystemSetting",
          entityId: "SYSTEM_PREFERENCES",
          before: {
            maxUploadMb: oldMap.get("system.max_upload_mb") ?? "25",
            auditRetentionDays: oldMap.get("system.audit_retention_days") ?? "365",
            sessionTimeoutMins: oldMap.get("system.session_timeout_mins") ?? "1440",
          },
          after: {
            maxUploadMb: String(maxUploadMb),
            auditRetentionDays: String(auditRetentionDays),
            sessionTimeoutMins: String(sessionTimeoutMins),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/pengaturan");

    return {
      ok: true as const,
      data: { maxUploadMb, auditRetentionDays, sessionTimeoutMins },
    };
  } catch (error) {
    console.error("Gagal memperbarui preferensi sistem:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat memperbarui preferensi.",
      ),
    };
  }
}

// ==========================================
// 5. ACTION PENGATURAN TIMESHEET PER JAM
// ==========================================

export async function updateTimesheetSettingsAction(rawInput: UpdateTimesheetSettingsInput) {
  try {
    const actor = await getActorInfo();
    const parsed = updateTimesheetSettingsSchema.safeParse(rawInput);

    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Pengaturan timesheet tidak valid.",
      };
    }

    const { cutoffDay, backdateDays, maxAttachmentsPerEntry, maxAttachmentMb, timezone } =
      parsed.data;

    const settingSpecs = [
      {
        key: TIMESHEET_SETTING_KEYS.CUTOFF_DAY,
        value: String(cutoffDay),
        defaultValue: String(DEFAULT_TIMESHEET_CONFIG.cutoffDay),
        description: "Tanggal cutoff akhir periode timesheet bulanan (1-28)",
      },
      {
        key: TIMESHEET_SETTING_KEYS.BACKDATE_DAYS,
        value: String(backdateDays),
        defaultValue: String(DEFAULT_TIMESHEET_CONFIG.backdateDays),
        description: "Batas hari pengisian mundur tanpa wajib alasan keterlambatan",
      },
      {
        key: TIMESHEET_SETTING_KEYS.MAX_ATTACHMENTS_PER_ENTRY,
        value: String(maxAttachmentsPerEntry),
        defaultValue: String(DEFAULT_TIMESHEET_CONFIG.maxAttachmentsPerEntry),
        description: "Jumlah maksimal lampiran bukti per entri harian timesheet",
      },
      {
        key: TIMESHEET_SETTING_KEYS.MAX_ATTACHMENT_MB,
        value: String(maxAttachmentMb),
        defaultValue: String(DEFAULT_TIMESHEET_CONFIG.maxAttachmentMb),
        description: "Ukuran maksimal per berkas lampiran bukti timesheet (MB)",
      },
      {
        key: TIMESHEET_SETTING_KEYS.TIMEZONE,
        value: timezone,
        defaultValue: DEFAULT_TIMESHEET_CONFIG.timezone,
        description: "Zona waktu standar kantor untuk cutoff, payroll, pengingat, dan audit timesheet",
      },
    ];

    await prisma.$transaction(async (tx) => {
      const oldSettings = await tx.systemSetting.findMany({
        where: {
          key: { in: settingSpecs.map((s) => s.key) },
        },
      });

      const oldMap = new Map<string, string>();
      for (const s of oldSettings) {
        oldMap.set(s.key, s.value);
      }

      for (const spec of settingSpecs) {
        await tx.systemSetting.upsert({
          where: { key: spec.key },
          update: { value: spec.value, updatedBy: actor.email },
          create: {
            key: spec.key,
            value: spec.value,
            category: "TIMESHEET",
            description: spec.description,
            updatedBy: actor.email,
          },
        });
      }

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "SystemSetting",
          entityId: "TIMESHEET_SETTINGS",
          before: {
            cutoffDay:
              oldMap.get(TIMESHEET_SETTING_KEYS.CUTOFF_DAY) ??
              String(DEFAULT_TIMESHEET_CONFIG.cutoffDay),
            backdateDays:
              oldMap.get(TIMESHEET_SETTING_KEYS.BACKDATE_DAYS) ??
              String(DEFAULT_TIMESHEET_CONFIG.backdateDays),
            maxAttachmentsPerEntry:
              oldMap.get(TIMESHEET_SETTING_KEYS.MAX_ATTACHMENTS_PER_ENTRY) ??
              String(DEFAULT_TIMESHEET_CONFIG.maxAttachmentsPerEntry),
            maxAttachmentMb:
              oldMap.get(TIMESHEET_SETTING_KEYS.MAX_ATTACHMENT_MB) ??
              String(DEFAULT_TIMESHEET_CONFIG.maxAttachmentMb),
            timezone: oldMap.get(TIMESHEET_SETTING_KEYS.TIMEZONE) ?? DEFAULT_TIMESHEET_CONFIG.timezone,
          },
          after: {
            cutoffDay: String(cutoffDay),
            backdateDays: String(backdateDays),
            maxAttachmentsPerEntry: String(maxAttachmentsPerEntry),
            maxAttachmentMb: String(maxAttachmentMb),
            timezone,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/pengaturan");

    return {
      ok: true as const,
      data: { cutoffDay, backdateDays, maxAttachmentsPerEntry, maxAttachmentMb, timezone },
    };
  } catch (error) {
    console.error("Gagal memperbarui pengaturan timesheet:", error);
    return {
      ok: false as const,
      error: formatSettingsErrorMessage(
        error,
        "Terjadi kesalahan sistem saat memperbarui pengaturan timesheet.",
      ),
    };
  }
}
