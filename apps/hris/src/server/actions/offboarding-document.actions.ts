"use server";

import crypto from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import { getCaseRole } from "../services/offboarding/access";

export const MAX_OFFBOARDING_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const VALID_DOC_CATEGORIES = z.enum(["RESIGN_LETTER", "HANDOVER", "OTHER"]);
export type OffboardingDocumentCategory = z.infer<typeof VALID_DOC_CATEGORIES>;

export type FileValidationResult =
  | { ok: true; mimeType: "application/pdf" | "image/png" | "image/jpeg" }
  | { ok: false; message: string };

function isPdfMagic(buf: Buffer): boolean {
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

function isPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isJpegMagic(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/**
 * Memvalidasi ukuran (maks. 5 MB), magic bytes (PDF/JPG/PNG), dan keutuhan PDF (menolak PDF terenkripsi atau rusak).
 */
export function validateOffboardingFileBuffer(
  buffer: Buffer,
  fileName: string,
): FileValidationResult {
  if (!buffer || buffer.length === 0) {
    return { ok: false, message: "Berkas tidak boleh kosong." };
  }

  if (buffer.length > MAX_OFFBOARDING_FILE_BYTES) {
    return { ok: false, message: "Ukuran berkas melebihi batas maksimal 5 MB." };
  }

  const lowerName = fileName.toLowerCase();

  if (isPdfMagic(buffer)) {
    const rawText = buffer.toString("latin1");
    if (/\/Encrypt\b/.test(rawText)) {
      return {
        ok: false,
        message:
          "Berkas PDF terenkripsi atau dilindungi kata sandi tidak dapat diunggah. Mohon buka proteksi terlebih dahulu.",
      };
    }
    if (!rawText.includes("%%EOF")) {
      return {
        ok: false,
        message: "Berkas PDF tampak rusak atau tidak utuh. Mohon unggah berkas PDF yang valid.",
      };
    }
    return { ok: true, mimeType: "application/pdf" };
  }

  if (isPngMagic(buffer)) {
    if (lowerName.endsWith(".pdf")) {
      return { ok: false, message: "Isi berkas tidak sesuai dengan ekstensi .pdf." };
    }
    return { ok: true, mimeType: "image/png" };
  }

  if (isJpegMagic(buffer)) {
    if (lowerName.endsWith(".pdf")) {
      return { ok: false, message: "Isi berkas tidak sesuai dengan ekstensi .pdf." };
    }
    return { ok: true, mimeType: "image/jpeg" };
  }

  return {
    ok: false,
    message: "Format isi berkas tidak didukung. Hanya PDF, JPG, dan PNG yang diizinkan.",
  };
}

function sanitizeFileName(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").trim() || "dokumen";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

/**
 * Inti unggah dokumen offboarding (dipakai oleh Server Action dan Route Handler 5 MB).
 */
export async function saveOffboardingDocumentFromFormData(formData: FormData) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);
    if (!session?.user) {
      return { success: false as const, message: "Sesi Anda telah berakhir. Silakan masuk kembali." };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return { success: false as const, message: "Pengguna tidak aktif atau hak akses tidak valid." };
    }

    const rawCaseId = String(formData.get("caseId") ?? "").trim();
    const rawCategory = String(formData.get("category") ?? "").trim();
    const fileEntry = formData.get("file");

    if (!rawCaseId) {
      return { success: false as const, message: "ID kasus offboarding tidak valid." };
    }

    const categoryParsed = VALID_DOC_CATEGORIES.safeParse(rawCategory);
    if (!categoryParsed.success) {
      return { success: false as const, message: "Kategori dokumen tidak valid." };
    }

    if (!(fileEntry instanceof File)) {
      return { success: false as const, message: "Berkas wajib dipilih sebelum diunggah." };
    }

    const current = await prisma.offboardingCase.findUnique({
      where: { id: rawCaseId },
      select: {
        id: true,
        employeeId: true,
        approverManagerId: true,
        finalApproverId: true,
        status: true,
      },
    });
    if (!current) {
      return { success: false as const, message: "Kasus offboarding tidak ditemukan." };
    }

    const isHr = can(authCtx, "hris.offboarding.manage:all");
    const role = getCaseRole({
      caseRow: current,
      actorEmployeeId: authCtx.employeeId,
      isHr,
    });
    if (!role.isOwner && !role.isHr) {
      return {
        success: false as const,
        message: "Anda tidak memiliki izin untuk mengunggah dokumen pada kasus ini.",
      };
    }

    if (
      current.status === "COMPLETED" ||
      current.status === "REJECTED" ||
      current.status === "CANCELLED"
    ) {
      return {
        success: false as const,
        message: "Dokumen tidak dapat diunggah pada kasus yang sudah berakhir.",
      };
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const validation = validateOffboardingFileBuffer(buffer, fileEntry.name);
    if (!validation.ok) {
      return { success: false as const, message: validation.message };
    }

    const safeName = sanitizeFileName(fileEntry.name);
    const fileKey = `offboarding/${current.id}/${crypto.randomUUID()}_${safeName}`;
    const storage = getStorageProvider();
    const putResult = await storage.put(fileKey, buffer, { contentType: validation.mimeType });

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.offboardingDocument.create({
        data: {
          caseId: current.id,
          category: categoryParsed.data,
          fileName: safeName,
          fileKey: putResult.key,
          fileSize: putResult.size,
          mimeType: validation.mimeType,
          sha256: putResult.sha256,
          uploadedById: session.user.id,
        },
        select: {
          id: true,
          category: true,
          fileName: true,
          fileKey: true,
          fileSize: true,
          mimeType: true,
          sha256: true,
        },
      });

      await tx.offboardingEvent.create({
        data: {
          caseId: current.id,
          actorId: session.user.id,
          action: "DOCUMENT_UPLOADED",
          fromStatus: current.status,
          toStatus: current.status,
          note: `Dokumen (${categoryParsed.data}) diunggah: ${safeName}`,
        },
      });

      await writeAudit(
        {
          actorUserId: session.user.id,
          actorEmail: session.user.email || "system@pspk.id",
          app: "hris",
          action: "CREATE",
          entityType: "OffboardingDocument",
          entityId: created.id,
          after: {
            caseId: current.id,
            category: categoryParsed.data,
            fileName: safeName,
            fileSize: putResult.size,
            mimeType: validation.mimeType,
          },
          ip,
          userAgent,
        },
        tx,
      );

      return created;
    });

    revalidatePath("/resign-saya");
    revalidatePath(`/offboarding/${current.id}`);
    revalidatePath(`/persetujuan-offboarding/${current.id}`);

    return {
      success: true as const,
      message: "Dokumen berhasil diunggah.",
      data: {
        id: doc.id,
        category: doc.category,
        fileName: doc.fileName,
        fileSize: doc.fileSize,
        mimeType: doc.mimeType,
        sha256: doc.sha256,
        accessPath: `/api/documents/${doc.fileKey}`,
      },
    };
  } catch (err) {
    console.error(
      "uploadOffboardingDocument error:",
      err instanceof Error ? err.message : "unknown",
    );
    return {
      success: false as const,
      message: "Terjadi kesalahan saat mengunggah dokumen offboarding.",
    };
  }
}

export async function uploadOffboardingDocumentAction(formData: FormData) {
  return saveOffboardingDocumentFromFormData(formData);
}
