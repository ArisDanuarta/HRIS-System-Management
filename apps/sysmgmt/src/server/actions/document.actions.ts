"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import crypto from "node:crypto";
import { prisma, writeAudit, DocumentVisibility, DocumentStatus } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { can, AuthContext, ForbiddenError } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import {
  createDocumentSchema,
  uploadDocumentVersionSchema,
  updateDocumentMetadataSchema,
  archiveDocumentSchema,
  deleteDocumentSchema,
} from "../schemas/document.schema";

const DEFAULT_MAX_UPLOAD_MB = 25;

const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "image/png",
  "image/jpeg",
  "text/plain",
];

class DocumentActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentActionValidationError";
  }
}

function formatDocumentErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ForbiddenError || err instanceof DocumentActionValidationError) {
    return err.message;
  }
  return fallback;
}

async function getMaxDocumentUploadConfig(): Promise<{ maxMb: number; maxBytes: number }> {
  try {
    const setting = await prisma.systemSetting?.findUnique?.({
      where: { key: "system.max_upload_mb" },
      select: { value: true },
    });
    const parsedMb = setting?.value ? Number(setting.value) : NaN;
    if (Number.isFinite(parsedMb) && parsedMb > 0) {
      return { maxMb: parsedMb, maxBytes: parsedMb * 1024 * 1024 };
    }
  } catch {
    // Fallback ke batas default bila pengaturan tidak tersedia
  }
  return {
    maxMb: DEFAULT_MAX_UPLOAD_MB,
    maxBytes: DEFAULT_MAX_UPLOAD_MB * 1024 * 1024,
  };
}

function isValidDocumentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length === 0) return false;

  if (mimeType === "application/pdf") {
    return (
      buffer.length >= 5 &&
      buffer[0] === 0x25 && // %
      buffer[1] === 0x50 && // P
      buffer[2] === 0x44 && // D
      buffer[3] === 0x46 && // F
      buffer[4] === 0x2d // -
    );
  }

  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    // Office OpenXML (ZIP archive): PK\x03\x04 / PK\x05\x06 / PK\x07\x08
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
        (buffer[2] === 0x05 && buffer[3] === 0x06) ||
        (buffer[2] === 0x07 && buffer[3] === 0x08))
    );
  }

  if (mimeType === "application/msword" || mimeType === "application/vnd.ms-excel") {
    // OLE2 Compound File: D0 CF 11 E0 A1 B1 1A E1
    return (
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1
    );
  }

  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === "text/plain") {
    // Pastikan tidak mengandung null byte atau karakter kontrol biner berbahaya
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    for (const byte of sample) {
      if (byte === 0x00) return false;
      if (byte < 0x09 || (byte > 0x0d && byte < 0x20 && byte !== 0x1b)) {
        return false;
      }
    }
    return true;
  }

  return false;
}

async function getAuthenticatedUser(): Promise<{
  userId: string;
  userEmail: string;
  userName: string;
  ip: string;
  userAgent: string;
  authCtx: AuthContext;
}> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new DocumentActionValidationError("Sesi Anda telah berakhir. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new DocumentActionValidationError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  const ip = extractClientIp(reqHeaders) || "127.0.0.1";
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    userEmail: session.user.email || "system@pspk.id",
    userName: session.user.name || "Administrator",
    ip,
    userAgent,
    authCtx,
  };
}

function getSafeFileExtension(fileName: string, mimeType: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".doc")) return "doc";
  if (lower.endsWith(".xlsx")) return "xlsx";
  if (lower.endsWith(".xls")) return "xls";
  if (lower.endsWith(".png")) return "png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "jpg";

  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.includes("wordprocessingml") || mimeType.includes("msword")) return "docx";
  if (mimeType.includes("spreadsheetml") || mimeType.includes("ms-excel")) return "xlsx";
  return "bin";
}

/**
 * Server Action: Unggah Dokumen Baru (membuat Document dan Versi v1).
 */
export async function createDocumentAction(formData: FormData) {
  try {
    const { userId, userEmail, userName, ip, userAgent, authCtx } = await getAuthenticatedUser();

    // Verifikasi Hak Kelola Dokumen
    const hasManageAll = can(authCtx, "sysmgmt.document.manage:all");
    const hasManageHr = can(authCtx, "sysmgmt.document.manage:hr");

    if (!hasManageAll && !hasManageHr) {
      return {
        success: false,
        message: "Anda tidak memiliki wewenang untuk mengunggah dokumen baru.",
      };
    }

    const rawCode = (formData.get("code") as string)?.trim().toUpperCase();
    const rawTitle = (formData.get("title") as string)?.trim();
    const rawCategory = (formData.get("category") as string)?.trim();
    const rawVisibility = formData.get("visibility") as DocumentVisibility;
    const rawStatus = (formData.get("status") as DocumentStatus) || DocumentStatus.ACTIVE;
    const rawEffectiveDate = formData.get("effectiveDate") as string | null;
    const rawChangeNote =
      (formData.get("changeNote") as string)?.trim() || "Rilis versi awal dokumen";
    const file = formData.get("file") as File | null;

    // Jika Admin HR tanpa manage:all, tidak boleh membuat dokumen IT_ONLY
    if (!hasManageAll && rawVisibility === DocumentVisibility.IT_ONLY) {
      return {
        success: false,
        message: "Admin HR tidak memiliki wewenang untuk membuat dokumen kategori IT Only.",
      };
    }

    const parsed = createDocumentSchema.safeParse({
      code: rawCode,
      title: rawTitle,
      category: rawCategory,
      visibility: rawVisibility,
      status: rawStatus,
      effectiveDate: rawEffectiveDate || null,
      changeNote: rawChangeNote,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: parsed.error.issues[0]?.message || "Input dokumen tidak valid.",
      };
    }

    if (!file || !(file instanceof File) || file.size === 0) {
      return {
        success: false,
        message: "Silakan pilih berkas dokumen yang hendak diunggah.",
      };
    }

    const { maxMb, maxBytes } = await getMaxDocumentUploadConfig();
    if (file.size > maxBytes) {
      return {
        success: false,
        message: `Ukuran berkas melebihi batas maksimal ${maxMb} MB.`,
      };
    }

    if (!file.type || !ALLOWED_MIME_TYPES.includes(file.type)) {
      return {
        success: false,
        message:
          "Format berkas tidak didukung. Harap unggah dokumen PDF, DOCX, DOC, XLSX, XLS, PNG, JPG, atau TXT resmi.",
      };
    }

    // Cek duplikasi kode dokumen
    const existing = await prisma.document.findUnique({
      where: { code: parsed.data.code },
      select: { id: true },
    });
    if (existing) {
      return {
        success: false,
        message: `Kode dokumen "${parsed.data.code}" sudah digunakan oleh dokumen lain.`,
      };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isValidDocumentMagicBytes(buffer, file.type)) {
      return {
        success: false,
        message: "Validasi isi berkas gagal: format konten biner tidak sesuai dengan tipe berkas.",
      };
    }

    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const ext = getSafeFileExtension(file.name, file.type);
    const sanitizedCode = parsed.data.code.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
    const randomHex = crypto.randomUUID().slice(0, 8);
    const fileKey = `sysmgmt/documents/${sanitizedCode}/v1-${Date.now()}-${randomHex}.${ext}`;

    // Simpan ke storage provider
    const storage = getStorageProvider();
    await storage.put(fileKey, buffer, {
      contentType: file.type,
    });

    const effectiveDateObj = parsed.data.effectiveDate
      ? new Date(parsed.data.effectiveDate)
      : new Date();

    // Sinkronisasi categoryId jika terdapat DocumentCategory yang cocok
    let matchedCategoryId: string | null = null;
    let finalCategoryName = parsed.data.category;

    try {
      const dbCat = await prisma.documentCategory.findFirst({
        where: {
          OR: [
            { id: parsed.data.category },
            { name: { equals: parsed.data.category, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true },
      });
      if (dbCat) {
        matchedCategoryId = dbCat.id;
        finalCategoryName = dbCat.name;
      }
    } catch {
      // Abaikan jika query kategori gagal
    }

    // Transaksi database: Buat Document + Versi 1 + Audit Log secara atomik
    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        const doc = await tx.document.create({
          data: {
            code: parsed.data.code,
            title: parsed.data.title,
            category: finalCategoryName,
            categoryId: matchedCategoryId,
            visibility: parsed.data.visibility,
            status: parsed.data.status,
            ownerId: userId,
          },
        });

        const version = await tx.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNo: 1,
            fileKey,
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            sha256,
            changeNote: parsed.data.changeNote,
            effectiveDate: effectiveDateObj,
            createdById: userId,
          },
        });

        const updatedDoc = await tx.document.update({
          where: { id: doc.id },
          data: { currentVersionId: version.id },
        });

        await writeAudit(
          {
            actorUserId: userId,
            actorEmail: userEmail,
            app: "sysmgmt",
            action: "CREATE",
            entityType: "Document",
            entityId: updatedDoc.id,
            after: {
              code: updatedDoc.code,
              title: updatedDoc.title,
              category: updatedDoc.category,
              visibility: updatedDoc.visibility,
              versionNo: 1,
              fileName: file.name,
              sizeBytes: file.size,
              sha256,
              uploader: userName,
            },
            ip,
            userAgent,
          },
          tx,
        );

        return { doc: updatedDoc, version };
      });
    } catch (txErr) {
      await storage.delete(fileKey).catch(() => {});
      throw txErr;
    }

    revalidatePath("/dokumen");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Dokumen "${result.doc.code}" berhasil diterbitkan (Versi 1).`,
      documentId: result.doc.id,
    };
  } catch (err: unknown) {
    console.error("createDocumentAction error:", err);
    return {
      success: false,
      message: formatDocumentErrorMessage(err, "Terjadi kesalahan saat mengunggah dokumen."),
    };
  }
}

/**
 * Server Action: Unggah Versi Baru Dokumen (vCurrent + 1).
 */
export async function uploadDocumentVersionAction(formData: FormData) {
  try {
    const { userId, userEmail, userName, ip, userAgent, authCtx } = await getAuthenticatedUser();

    const hasManageAll = can(authCtx, "sysmgmt.document.manage:all");
    const hasManageHr = can(authCtx, "sysmgmt.document.manage:hr");

    if (!hasManageAll && !hasManageHr) {
      return {
        success: false,
        message: "Anda tidak memiliki wewenang untuk memperbarui versi dokumen.",
      };
    }

    const documentId = formData.get("documentId") as string;
    const rawChangeNote = (formData.get("changeNote") as string)?.trim();
    const rawEffectiveDate = formData.get("effectiveDate") as string | null;
    const file = formData.get("file") as File | null;

    const parsed = uploadDocumentVersionSchema.safeParse({
      documentId,
      changeNote: rawChangeNote,
      effectiveDate: rawEffectiveDate || null,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: parsed.error.issues[0]?.message || "Input pembaruan versi tidak valid.",
      };
    }

    const doc = await prisma.document.findUnique({
      where: { id: parsed.data.documentId },
      include: {
        versions: {
          orderBy: { versionNo: "desc" },
          take: 1,
        },
      },
    });

    if (!doc) {
      return { success: false, message: "Dokumen tidak ditemukan." };
    }

    if (!hasManageAll && doc.visibility === DocumentVisibility.IT_ONLY) {
      return {
        success: false,
        message: "Hanya Admin IT yang berwenang memperbarui dokumen IT Only.",
      };
    }

    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, message: "Silakan pilih berkas versi baru." };
    }

    const { maxMb, maxBytes } = await getMaxDocumentUploadConfig();
    if (file.size > maxBytes) {
      return { success: false, message: `Ukuran berkas melebihi batas ${maxMb} MB.` };
    }

    if (!file.type || !ALLOWED_MIME_TYPES.includes(file.type)) {
      return {
        success: false,
        message: "Format berkas tidak didukung. Harap unggah PDF, DOCX, DOC, XLSX, XLS, PNG, JPG, atau TXT.",
      };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isValidDocumentMagicBytes(buffer, file.type)) {
      return {
        success: false,
        message: "Validasi isi berkas gagal: format konten biner tidak sesuai dengan tipe berkas.",
      };
    }

    const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
    const ext = getSafeFileExtension(file.name, file.type);
    const sanitizedCode = doc.code.toLowerCase().replace(/[^a-z0-9_-]/g, "_");
    const randomHex = crypto.randomUUID().slice(0, 8);
    const provisionalVersionNo = (doc.versions[0]?.versionNo || 0) + 1;
    const fileKey = `sysmgmt/documents/${sanitizedCode}/v${provisionalVersionNo}-${Date.now()}-${randomHex}.${ext}`;

    const storage = getStorageProvider();
    await storage.put(fileKey, buffer, {
      contentType: file.type,
    });

    const effectiveDateObj = parsed.data.effectiveDate
      ? new Date(parsed.data.effectiveDate)
      : new Date();

    let result;
    try {
      result = await prisma.$transaction(async (tx) => {
        const latestInTx = await tx.documentVersion?.findFirst?.({
          where: { documentId: doc.id },
          orderBy: { versionNo: "desc" },
          select: { versionNo: true },
        });
        const nextVersionNo = (latestInTx?.versionNo ?? doc.versions[0]?.versionNo ?? 0) + 1;

        const version = await tx.documentVersion.create({
          data: {
            documentId: doc.id,
            versionNo: nextVersionNo,
            fileKey,
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            sha256,
            changeNote: parsed.data.changeNote,
            effectiveDate: effectiveDateObj,
            createdById: userId,
          },
        });

        await tx.document.update({
          where: { id: doc.id },
          data: {
            currentVersionId: version.id,
            updatedAt: new Date(),
          },
        });

        await writeAudit(
          {
            actorUserId: userId,
            actorEmail: userEmail,
            app: "sysmgmt",
            action: "CREATE",
            entityType: "DocumentVersion",
            entityId: version.id,
            after: {
              documentId: doc.id,
              code: doc.code,
              versionNo: nextVersionNo,
              fileName: file.name,
              sizeBytes: file.size,
              sha256,
              changeNote: parsed.data.changeNote,
              uploader: userName,
            },
            ip,
            userAgent,
          },
          tx,
        );

        return { version, nextVersionNo };
      });
    } catch (txErr) {
      await storage.delete(fileKey).catch(() => {});
      throw txErr;
    }

    revalidatePath(`/dokumen`);
    revalidatePath(`/dokumen/${doc.id}`);
    revalidatePath(`/dashboard`);

    return {
      success: true,
      message: `Versi baru v${result.nextVersionNo} untuk dokumen "${doc.code}" berhasil diterbitkan.`,
      versionId: result.version.id,
    };
  } catch (err: unknown) {
    console.error("uploadDocumentVersionAction error:", err);
    return {
      success: false,
      message: formatDocumentErrorMessage(err, "Gagal menerbitkan versi baru dokumen."),
    };
  }
}

/**
 * Server Action: Ubah Metadata Dokumen (Judul, Kategori, Visibilitas, Status).
 */
export async function updateDocumentMetadataAction(formData: FormData) {
  try {
    const { userId, userEmail, userName, ip, userAgent, authCtx } = await getAuthenticatedUser();

    const hasManageAll = can(authCtx, "sysmgmt.document.manage:all");
    const hasManageHr = can(authCtx, "sysmgmt.document.manage:hr");

    if (!hasManageAll && !hasManageHr) {
      return {
        success: false,
        message: "Anda tidak memiliki wewenang untuk mengubah data dokumen.",
      };
    }

    const id = formData.get("id") as string;
    const title = (formData.get("title") as string)?.trim();
    const category = (formData.get("category") as string)?.trim();
    const visibility = formData.get("visibility") as DocumentVisibility;
    const status = formData.get("status") as DocumentStatus;

    const parsed = updateDocumentMetadataSchema.safeParse({
      id,
      title,
      category,
      visibility,
      status,
    });

    if (!parsed.success) {
      return {
        success: false,
        message: parsed.error.issues[0]?.message || "Input metadata tidak valid.",
      };
    }

    const doc = await prisma.document.findUnique({
      where: { id: parsed.data.id },
      select: { id: true, code: true, visibility: true },
    });

    if (!doc) {
      return { success: false, message: "Dokumen tidak ditemukan." };
    }

    if (!hasManageAll && doc.visibility === DocumentVisibility.IT_ONLY) {
      return {
        success: false,
        message: "Hanya Admin IT yang berwenang mengubah dokumen IT Only.",
      };
    }

    if (!hasManageAll && parsed.data.visibility === DocumentVisibility.IT_ONLY) {
      return {
        success: false,
        message: "Admin HR tidak memiliki wewenang untuk mengubah visibilitas dokumen menjadi IT Only.",
      };
    }

    let matchedCategoryId: string | null = null;
    let finalCategoryName = parsed.data.category;

    try {
      const dbCat = await prisma.documentCategory.findFirst({
        where: {
          OR: [
            { id: parsed.data.category },
            { name: { equals: parsed.data.category, mode: "insensitive" } },
          ],
        },
        select: { id: true, name: true },
      });
      if (dbCat) {
        matchedCategoryId = dbCat.id;
        finalCategoryName = dbCat.name;
      }
    } catch {
      // Abaikan jika pencarian gagal
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedDoc = await tx.document.update({
        where: { id: parsed.data.id },
        data: {
          title: parsed.data.title,
          category: finalCategoryName,
          categoryId: matchedCategoryId,
          visibility: parsed.data.visibility,
          status: parsed.data.status,
        },
      });

      await writeAudit(
        {
          actorUserId: userId,
          actorEmail: userEmail,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "Document",
          entityId: updatedDoc.id,
          after: {
            code: updatedDoc.code,
            title: updatedDoc.title,
            category: updatedDoc.category,
            visibility: updatedDoc.visibility,
            status: updatedDoc.status,
            updater: userName,
          },
          ip,
          userAgent,
        },
        tx,
      );

      return updatedDoc;
    });

    revalidatePath(`/dokumen`);
    revalidatePath(`/dokumen/${updated.id}`);
    revalidatePath(`/dashboard`);

    return {
      success: true,
      message: `Metadata dokumen "${updated.code}" berhasil diperbarui.`,
    };
  } catch (err: unknown) {
    console.error("updateDocumentMetadataAction error:", err);
    return {
      success: false,
      message: formatDocumentErrorMessage(err, "Gagal memperbarui metadata dokumen."),
    };
  }
}

/**
 * Server Action: Arsipkan Dokumen.
 */
export async function archiveDocumentAction(id: string, reason?: string) {
  try {
    const { userId, userEmail, userName, ip, userAgent, authCtx } = await getAuthenticatedUser();

    const hasManageAll = can(authCtx, "sysmgmt.document.manage:all");
    const hasManageHr = can(authCtx, "sysmgmt.document.manage:hr");

    if (!hasManageAll && !hasManageHr) {
      return {
        success: false,
        message: "Anda tidak memiliki wewenang untuk mengarsipkan dokumen.",
      };
    }

    const parsed = archiveDocumentSchema.safeParse({ id, reason });
    if (!parsed.success) {
      return { success: false, message: "ID dokumen tidak valid." };
    }

    const doc = await prisma.document.findUnique({
      where: { id: parsed.data.id },
      select: { id: true, code: true, visibility: true, status: true },
    });

    if (!doc) {
      return { success: false, message: "Dokumen tidak ditemukan." };
    }

    if (!hasManageAll && doc.visibility === DocumentVisibility.IT_ONLY) {
      return {
        success: false,
        message: "Hanya Admin IT yang dapat mengarsipkan dokumen IT Only.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: parsed.data.id },
        data: { status: DocumentStatus.ARCHIVED },
      });

      await writeAudit(
        {
          actorUserId: userId,
          actorEmail: userEmail,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "Document",
          entityId: doc.id,
          before: { status: doc.status },
          after: {
            code: doc.code,
            previousStatus: doc.status,
            newStatus: "ARCHIVED",
            reason: parsed.data.reason || "Pengarsipan manual oleh administrator",
            archivedBy: userName,
          },
          ip,
          userAgent,
        },
        tx,
      );
    });

    revalidatePath(`/dokumen`);
    revalidatePath(`/dokumen/${doc.id}`);
    revalidatePath(`/dashboard`);

    return {
      success: true,
      message: `Dokumen "${doc.code}" berhasil diarsipkan.`,
    };
  } catch (err: unknown) {
    console.error("archiveDocumentAction error:", err);
    return {
      success: false,
      message: formatDocumentErrorMessage(err, "Gagal mengarsipkan dokumen."),
    };
  }
}

/**
 * Server Action: Hapus Dokumen Permanen (Khusus Super Admin / Admin IT).
 */
export async function deleteDocumentAction(id: string) {
  try {
    const { userId, userEmail, userName, ip, userAgent, authCtx } = await getAuthenticatedUser();

    if (!can(authCtx, "sysmgmt.document.manage:all")) {
      return {
        success: false,
        message: "Hanya Super Admin atau Admin IT yang memiliki izin menghapus dokumen secara permanen.",
      };
    }

    const parsed = deleteDocumentSchema.safeParse({ id });
    if (!parsed.success) {
      return { success: false, message: "ID dokumen tidak valid." };
    }

    const doc = await prisma.document.findUnique({
      where: { id: parsed.data.id },
      include: { versions: { select: { fileKey: true } } },
    });

    if (!doc) {
      return { success: false, message: "Dokumen tidak ditemukan." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.document.delete({
        where: { id: parsed.data.id },
      });

      await writeAudit(
        {
          actorUserId: userId,
          actorEmail: userEmail,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "Document",
          entityId: doc.id,
          after: {
            code: doc.code,
            title: doc.title,
            deletedBy: userName,
          },
          ip,
          userAgent,
        },
        tx,
      );
    });

    // Bersihkan file fisik di storage setelah transaksi DB sukses
    const storage = getStorageProvider();
    for (const v of doc.versions || []) {
      try {
        await storage.delete(v.fileKey);
      } catch (storageErr) {
        console.warn(`Gagal menghapus berkas storage: ${v.fileKey}`, storageErr);
      }
    }

    revalidatePath("/dokumen");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Dokumen "${doc.code}" berhasil dihapus secara permanen.`,
    };
  } catch (err: unknown) {
    console.error("deleteDocumentAction error:", err);
    return {
      success: false,
      message: formatDocumentErrorMessage(err, "Gagal menghapus dokumen."),
    };
  }
}

/**
 * Server Action: Dapatkan saran nomor kode dokumen berikutnya secara dinamis.
 */
export async function getNextDocumentCodeAction(category: string): Promise<string> {
  const { authCtx } = await getAuthenticatedUser();
  if (
    !can(authCtx, "sysmgmt.document.manage:all") &&
    !can(authCtx, "sysmgmt.document.manage:hr") &&
    !can(authCtx, "sysmgmt.document.read:all")
  ) {
    throw new ForbiddenError("sysmgmt.document.manage");
  }
  const { getNextDocumentCode } = await import("../queries/document.queries");
  return getNextDocumentCode(category);
}

