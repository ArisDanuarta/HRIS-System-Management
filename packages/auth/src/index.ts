import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@pspk/db";
import { cleanIpAddress } from "@pspk/shared";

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

export * from "./session";
