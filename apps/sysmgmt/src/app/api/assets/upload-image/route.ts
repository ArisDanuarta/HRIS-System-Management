import { NextRequest } from "next/server";
import { headers } from "next/headers";
import crypto from "node:crypto";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { getStorageProvider } from "@pspk/storage";
import { writeAudit } from "@pspk/db";

export const dynamic = "force-dynamic";

export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const MAX_IMAGE_SIZE_BYTES = 3 * 1024 * 1024; // 3 MB

/**
 * Validasi biner magic bytes untuk gambar JPG, PNG, dan WebP guna mencegah file injection & polyglot.
 */
export function isValidImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;

  // JPEG: FF D8 FF
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mimeType === "image/png") {
    return (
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

  // WebP: RIFF....WEBP (52 49 46 46 .... 57 45 42 50)
  if (mimeType === "image/webp") {
    return (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    );
  }

  return false;
}

export async function POST(request: NextRequest) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return Response.json(
        { error: "Sesi tidak valid atau telah berakhir. Harap login kembali." },
        { status: 401 },
      );
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return Response.json(
        { error: "Akses ditolak: Data otentikasi tidak ditemukan." },
        { status: 403 },
      );
    }

    // Hanya pengguna dengan hak akses sysmgmt.asset.write:all (Admin IT & Super Admin) yang diizinkan mengunggah foto aset
    const canWriteAsset =
      can(authCtx, "sysmgmt.asset.write:all") ||
      authCtx.roles.some((r) => ["super_admin", "admin_it"].includes(r));

    if (!canWriteAsset) {
      return Response.json(
        { error: "Akses ditolak: Anda tidak memiliki izin untuk mengunggah foto inventaris aset." },
        { status: 403 },
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return Response.json(
        { error: "Permintaan tidak valid: Gagal memproses form-data." },
        { status: 400 },
      );
    }

    const file = formData.get("file") as File | null;
    if (!file || typeof file.size !== "number" || file.size === 0) {
      return Response.json(
        { error: "Berkas gambar tidak ditemukan atau kosong. Harap pilih gambar yang valid." },
        { status: 400 },
      );
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      return Response.json(
        { error: "Ukuran gambar melebihi batas maksimum 3 MB. Harap perkecil ukuran berkas." },
        { status: 400 },
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return Response.json(
        { error: "Format berkas tidak didukung. Harap unggah gambar bertipe JPG, PNG, atau WebP." },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (!isValidImageMagicBytes(buffer, file.type)) {
      return Response.json(
        { error: "Validasi biner berkas gagal: Konten berkas bukan gambar valid." },
        { status: 400 },
      );
    }

    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    };
    const ext = extMap[file.type] || "jpg";
    const key = `assets/images/${crypto.randomUUID()}_${Date.now()}.${ext}`;

    const storage = getStorageProvider();
    await storage.put(key, buffer, { contentType: file.type });

    const ip = reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "system@pspk.id",
      app: "sysmgmt",
      action: "CREATE",
      entityType: "AssetImage",
      entityId: key,
      after: {
        key,
        fileName: file.name,
        sizeBytes: file.size,
        mimeType: file.type,
      },
      ip,
      userAgent,
    });

    return Response.json({
      ok: true,
      key,
      url: `/api/assets/images/${key}`,
      message: "Foto aset berhasil diunggah.",
    });
  } catch (error: unknown) {
    console.error("POST /api/assets/upload-image error:", error);
    return Response.json(
      { error: "Terjadi kesalahan pada server saat mengunggah foto aset." },
      { status: 500 },
    );
  }
}
