import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { extractClientIp } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import { canUserViewDocument } from "@/server/queries/document.queries";

export const dynamic = "force-dynamic";

const INLINE_PREVIEW_MIME_TYPES = new Set(["application/pdf", "image/png", "image/jpeg"]);

function sanitizeDispositionFileName(fileName: string): {
  asciiFallback: string;
  encodedUtf8: string;
} {
  const cleaned = fileName.replace(/[\r\n\0]/g, "").trim() || "dokumen";
  const asciiFallback =
    cleaned
      .replace(/["\\;]/g, "_")
      .replace(/[^\x20-\x7E]/g, "_")
      .trim() || "dokumen";
  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return { asciiFallback, encodedUtf8 };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user) {
      return new Response("Unauthorized: Sesi tidak valid atau telah berakhir.", {
        status: 401,
      });
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return new Response("Forbidden: Akun tidak aktif atau konteks otorisasi tidak valid.", {
        status: 403,
      });
    }

    const canReadDocument =
      can(authCtx, "sysmgmt.document.read:all") ||
      can(authCtx, "sysmgmt.document.read:team") ||
      can(authCtx, "sysmgmt.document.read:own");

    if (!canReadDocument) {
      return new Response(
        "Forbidden: Anda tidak memiliki izin untuk mengakses repositori dokumen.",
        { status: 403 },
      );
    }

    const resolvedParams = await params;
    const versionId = resolvedParams.versionId;

    if (!versionId) {
      return new Response("Bad Request: ID versi dokumen tidak valid.", { status: 400 });
    }

    // Ambil data versi dokumen dan induk dokumen
    const version = await prisma.documentVersion.findUnique({
      where: { id: versionId },
      include: {
        document: true,
      },
    });

    if (!version || !version.document) {
      return new Response("Not Found: Dokumen atau versi tidak ditemukan.", { status: 404 });
    }

    // Verifikasi izin visibilitas peran
    const isAllowed = canUserViewDocument(authCtx.roles, version.document.visibility);
    if (!isAllowed) {
      return new Response(
        "Forbidden: Anda tidak memiliki wewenang untuk mengakses berkas dengan visibilitas ini.",
        { status: 403 },
      );
    }

    const storage = getStorageProvider();
    const exists = await storage.exists(version.fileKey);
    if (!exists) {
      return new Response("Not Found: Berkas dokumen fisik tidak ditemukan di sistem penyimpanan.", {
        status: 404,
      });
    }

    const file = await storage.get(version.fileKey);

    // Konversi node stream ke Web ReadableStream dengan pembersihan saat cancel
    const webStream = new ReadableStream({
      start(controller) {
        file.stream.on("data", (chunk) => controller.enqueue(chunk));
        file.stream.on("end", () => controller.close());
        file.stream.on("error", (err) => controller.error(err));
      },
      cancel() {
        file.stream.destroy();
      },
    });

    // Cek apakah mode inline preview diminta (?preview=true); batasi hanya untuk PDF/PNG/JPEG
    const { searchParams } = new URL(request.url);
    const requestedPreview = searchParams.get("preview") === "true";
    const mimeType = version.mimeType || "application/octet-stream";
    const isPreview = requestedPreview && INLINE_PREVIEW_MIME_TYPES.has(mimeType);
    const dispositionType = isPreview ? "inline" : "attachment";

    // Catat audit log pengunduhan / akses berkas
    const ip = extractClientIp(reqHeaders) || "127.0.0.1";
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "system@pspk.id",
      app: "sysmgmt",
      action: isPreview ? "VIEW" : "EXPORT",
      entityType: "DocumentVersion",
      entityId: version.id,
      after: {
        documentId: version.document.id,
        documentCode: version.document.code,
        versionNo: version.versionNo,
        fileName: version.fileName,
        sizeBytes: version.sizeBytes,
        mode: isPreview ? "preview" : "download",
      },
      ip,
      userAgent,
    });

    const { asciiFallback, encodedUtf8 } = sanitizeDispositionFileName(version.fileName);

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": String(file.size),
        "Content-Disposition": `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (err: unknown) {
    console.error("GET /api/documents/[versionId]/download error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}
