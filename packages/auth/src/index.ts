import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma, writeAudit } from "@pspk/db";
import { cleanIpAddress, resolveEmployeeDeliveryEmail } from "@pspk/shared";
import {
  sendPasswordResetSuccessEmail,
  sendResetPasswordEmail,
} from "./reset-password-email";
import { isUserAccountEligible } from "./account-guard";

const authCookieDomain = process.env.AUTH_COOKIE_DOMAIN?.trim();

export function resolveAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (secret) {
    return secret;
  }

  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "Konfigurasi keamanan tidak lengkap: BETTER_AUTH_SECRET atau AUTH_SECRET wajib diatur di environment produksi.",
    );
  }

  return "development-and-build-secret-key-minimum-32-chars";
}

async function resolveActiveResetRecipient(userId: string) {
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      isActive: true,
      employee: {
        select: {
          workEmail: true,
          personalEmail: true,
          fullName: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!dbUser || !isUserAccountEligible(dbUser)) {
    return null;
  }

  // Sesuai kebijakan email PSPK: prioritaskan akun @pspk.id bila ada, fallback ke email pribadi jika hanya punya pribadi
  const delivery = dbUser.employee
    ? resolveEmployeeDeliveryEmail({
        workEmail: dbUser.employee.workEmail,
        personalEmail: dbUser.employee.personalEmail,
      })
    : { email: null };

  return {
    to: delivery.email || dbUser.email,
    fullName: dbUser.employee?.fullName || dbUser.name,
    accountEmail: dbUser.email,
  };
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
      passwordChangedAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    resetPasswordTokenExpiresIn: 3600,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const recipient = await resolveActiveResetRecipient(user.id);
      if (!recipient) {
        // Akun nonaktif (termasuk mantan pegawai offboarding) diblokir diam-diam tanpa bocor status
        return;
      }

      const sendRes = await sendResetPasswordEmail({
        to: recipient.to,
        fullName: recipient.fullName,
        accountEmail: recipient.accountEmail,
        resetUrl: url,
      });

      if (!sendRes.success) {
        console.error("[AUTH] Gagal mengirim tautan atur ulang kata sandi:", sendRes.error || sendRes.message);
      }
    },
    onPasswordReset: async ({ user }) => {
      const now = new Date();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          mustChangePassword: false,
          passwordChangedAt: now,
        },
      });

      const recipient = await resolveActiveResetRecipient(user.id);

      await writeAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        app: "system",
        action: "PASSWORD_RESET",
        entityType: "User",
        entityId: user.id,
        after: {
          mustChangePassword: false,
          notificationEmail: recipient?.to ?? user.email,
          revokedOtherSessions: true,
        },
      });

      if (recipient) {
        await sendPasswordResetSuccessEmail({
          to: recipient.to,
          fullName: recipient.fullName,
          accountEmail: recipient.accountEmail,
          changedAt: now,
        }).catch(() => undefined);
      }
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    storage: "memory",
    customRules: {
      "/sign-in/email": {
        window: 60,
        max: 5,
      },
      "/request-password-reset": {
        window: 60,
        max: 3,
      },
      "/reset-password": {
        window: 60,
        max: 5,
      },
    },
  },
  secret: resolveAuthSecret(),
  baseURL: process.env.HRIS_URL || process.env.NEXT_PUBLIC_HRIS_URL || "http://localhost:3001",
  trustedOrigins: Array.from(
    new Set(
      [
        process.env.HRIS_URL,
        process.env.NEXT_PUBLIC_HRIS_URL,
        process.env.SYSMGMT_URL,
        process.env.NEXT_PUBLIC_SYSMGMT_URL,
        "http://localhost:3001",
        "http://localhost:3002",
      ].filter((origin): origin is string => typeof origin === "string" && origin.length > 0),
    ),
  ),
  advanced: {
    defaultCookieAttributes: {
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
    },
    ...(authCookieDomain
      ? {
          crossSubDomainCookies: {
            enabled: true,
            domain: authCookieDomain,
          },
        }
      : {}),
    ipAddress: {
      ipAddressHeaders: [
        "cf-connecting-ip",
        "x-real-ip",
        "true-client-ip",
        "x-client-ip",
        "x-forwarded-for",
      ],
      trustedProxies: ["127.0.0.1", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"],
      ipv6Subnet: 128,
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          const dbUser = await prisma.user.findUnique({
            where: { id: session.userId },
            select: {
              isActive: true,
              employee: { select: { status: true, deletedAt: true } },
            },
          });
          if (!isUserAccountEligible(dbUser)) {
            throw APIError.from("FORBIDDEN", {
              message:
                "Akun Anda berstatus nonaktif dan tidak dapat masuk ke sistem. Hubungi Admin HR atau Administrator TI.",
              code: "INACTIVE_USER",
            });
          }

          return {
            data: {
              ...session,
              ipAddress: cleanIpAddress(session.ipAddress),
            },
          };
        },
      },
    },
  },
});

import { toNextJsHandler } from "better-auth/next-js";

export const authHandlers = toNextJsHandler(auth);

export { hashPassword } from "better-auth/crypto";

export * from "./account-guard";
export * from "./session";
