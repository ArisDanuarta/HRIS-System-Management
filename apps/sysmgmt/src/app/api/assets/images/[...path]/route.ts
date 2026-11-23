import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { getStorageProvider } from "@pspk/storage";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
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
      return new Response("Forbidden: Akses ditolak.", { status: 403 });
    }

    // Seluruh pengguna internal dengan hak akses baca aset diizinkan melihat foto inventaris
    const canReadAsset =
      can(authCtx, "sysmgmt.asset.read:all") ||
      can(authCtx, "sysmgmt.asset.read:own") ||
      authCtx.roles.some((r) =>
        ["super_admin", "admin_it", "admin_hr", "manager", "staff", "finance"].includes(r),
      );

    if (!canReadAsset) {
      return new Response(
        "Forbidden: Anda tidak memiliki wewenang untuk melihat foto inventaris aset.",
        { status: 403 },
      );
    }

    const resolvedParams = await params;
    const pathSegments = resolvedParams.path || [];

    if (pathSegments.length === 0) {
      return new Response("Bad Request: Path gambar tidak ditentukan.", { status: 400 });
    }

    const rawKey = pathSegments.join("/");

    // Sanitasi pencegahan Path Traversal & Null Byte Injection
    if (rawKey.includes("..") || rawKey.includes("\0")) {
      return new Response("Bad Request: Path berkas tidak valid.", { status: 400 });
    }

    // Normalisasi prefix assets/images/
    const fullKey = rawKey.startsWith("assets/images/")
      ? rawKey
      : rawKey.startsWith("images/")
        ? `assets/${rawKey}`
        : `assets/images/${rawKey}`;

    if (!fullKey.startsWith("assets/images/")) {
      return new Response("Bad Request: Path berkas di luar cakupan aset gambar.", { status: 400 });
    }

    const storage = getStorageProvider();
    const exists = await storage.exists(fullKey);

    if (!exists) {
      return new Response("Not Found: Berkas gambar fisik tidak ditemukan di sistem penyimpanan.", {
        status: 404,
      });
    }

    const file = await storage.get(fullKey);

    // Konversi node stream ke Web ReadableStream
    const webStream = new ReadableStream({
      start(controller) {
        file.stream.on("data", (chunk) => controller.enqueue(chunk));
        file.stream.on("end", () => controller.close());
        file.stream.on("error", (err) => controller.error(err));
      },
    });

    const contentType =
      file.contentType ||
      (fullKey.endsWith(".png")
        ? "image/png"
        : fullKey.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg");

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(file.size),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error: unknown) {
    console.error("GET /api/assets/images/[...path] error:", error);
    return new Response("Internal Server Error", { status: 500 });
  }
}
