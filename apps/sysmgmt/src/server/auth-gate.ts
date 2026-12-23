import { NextResponse } from "next/server";
import { authHandlers } from "@pspk/auth";
import { prisma, writeAudit } from "@pspk/db";
import { extractClientIp } from "@pspk/shared";

export const SYSMGMT_ALLOWED_ROLE_KEYS = ["super_admin", "admin_it"] as const;
export const SYSMGMT_ACCESS_DENIED_CODE = "SYSMGMT_ACCESS_DENIED";
export const SYSMGMT_ACCESS_DENIED_MESSAGE =
  "Akun tidak ditemukan atau tidak memiliki akses ke portal System Management.";

interface SignInSuccessPayload {
  token?: string;
  user?: {
    id?: string;
    email?: string;
  };
}

function extractSessionTokenFromCookies(headers: Headers): string | null {
  const rawCookie = headers.get("set-cookie");
  if (!rawCookie) return null;
  const match = rawCookie.match(/(?:__Secure-)?better-auth\.session_token=([^;]+)/);
  if (!match?.[1]) return null;
  const decoded = decodeURIComponent(match[1]);
  const dotIndex = decoded.indexOf(".");
  return dotIndex > 0 ? decoded.slice(0, dotIndex) : decoded;
}

/**
 * Membungkus handler POST Better Auth khusus portal System Management.
 * Hanya akun dengan role `super_admin` atau `admin_it` yang diizinkan membuat sesi di portal ini.
 */
export function createSysmgmtAuthPostHandler(
  authPostHandler: (request: Request) => Promise<Response> = authHandlers.POST,
) {
  return async function handleSysmgmtAuthPost(request: Request): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (!pathname.endsWith("/sign-in/email")) {
      return authPostHandler(request);
    }

    const response = await authPostHandler(request);
    if (!response.ok) {
      return response;
    }

    const payload = (await response
      .clone()
      .json()
      .catch(() => null)) as SignInSuccessPayload | null;

    const userId = payload?.user?.id;
    if (!userId) {
      return response;
    }

    const allowedRole = await prisma.userRole.findFirst({
      where: {
        userId,
        role: {
          key: { in: [...SYSMGMT_ALLOWED_ROLE_KEYS] },
        },
      },
      select: { roleId: true },
    });

    if (allowedRole) {
      return response;
    }

    // Cabut hanya sesi yang baru dibuat oleh percobaan login ini (tidak memutus sesi HRIS aktif)
    const sessionToken = payload?.token || extractSessionTokenFromCookies(response.headers);
    if (sessionToken) {
      await prisma.session
        .deleteMany({
          where: { token: sessionToken },
        })
        .catch(() => undefined);
    }

    await writeAudit({
      actorUserId: userId,
      actorEmail: payload?.user?.email || "unknown@pspk.id",
      app: "sysmgmt",
      action: "LOGIN_FAILED",
      entityType: "User",
      entityId: userId,
      after: {
        reason: "NO_SYSMGMT_ROLE",
        portal: "sysmgmt",
      },
      ip: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent") || "unknown",
    });

    return NextResponse.json(
      {
        code: SYSMGMT_ACCESS_DENIED_CODE,
        message: SYSMGMT_ACCESS_DENIED_MESSAGE,
      },
      { status: 403 },
    );
  };
}
