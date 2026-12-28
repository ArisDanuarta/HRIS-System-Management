import { describe, it, expect, afterEach, vi } from "vitest";
import { prisma } from "@pspk/db";
import {
  auth,
  hashPassword,
  authHandlers,
  getSession,
  getAuthContext,
  getUserProfile,
  resolveAuthSecret,
} from "./index";

describe("@pspk/auth configuration and exports", () => {
  it("harus mengekspor auth instance dengan properti handler yang valid", () => {
    expect(auth).toBeDefined();
    expect(typeof auth.handler).toBe("function");
    expect(auth.api).toBeDefined();
  });

  it("harus mengekspor authHandlers untuk Next.js App Router API route", () => {
    expect(authHandlers).toBeDefined();
    expect(typeof authHandlers.GET).toBe("function");
    expect(typeof authHandlers.POST).toBe("function");
  });

  it("harus dapat melakukan hash password dengan hashPassword utility", async () => {
    const raw = "SuperSecretPassword123!";
    const hashed = await hashPassword(raw);
    expect(hashed).toBeDefined();
    expect(typeof hashed).toBe("string");
    expect(hashed.length).toBeGreaterThan(10);
    expect(hashed).not.toBe(raw);
  });

  it("harus mengekspor helper session yang valid", () => {
    expect(typeof getSession).toBe("function");
    expect(typeof getAuthContext).toBe("function");
    expect(typeof getUserProfile).toBe("function");
  });

  it("harus menerapkan konfigurasi keamanan ketat (disableSignUp, minPasswordLength 8, resetPassword, rateLimit)", () => {
    const emailAndPasswordOpts = auth.options.emailAndPassword;
    expect(emailAndPasswordOpts).toBeDefined();
    expect(emailAndPasswordOpts?.disableSignUp).toBe(true);
    expect(emailAndPasswordOpts?.minPasswordLength).toBe(8);
    expect(emailAndPasswordOpts?.resetPasswordTokenExpiresIn).toBe(3600);
    expect(emailAndPasswordOpts?.revokeSessionsOnPasswordReset).toBe(true);
    expect(typeof emailAndPasswordOpts?.sendResetPassword).toBe("function");
    expect(typeof emailAndPasswordOpts?.onPasswordReset).toBe("function");

    const rateLimitOpts = auth.options.rateLimit;
    expect(rateLimitOpts).toBeDefined();
    expect(rateLimitOpts?.enabled).toBe(true);
    expect(rateLimitOpts?.customRules?.["/sign-in/email"]).toEqual({
      window: 60,
      max: 5,
    });
    expect(rateLimitOpts?.customRules?.["/request-password-reset"]).toEqual({
      window: 60,
      max: 3,
    });
    expect(rateLimitOpts?.customRules?.["/reset-password"]).toEqual({
      window: 60,
      max: 5,
    });
  });

  it("harus mendaftarkan additionalFields mustChangePassword pada konfigurasi user", () => {
    const additionalFields = auth.options.user?.additionalFields;
    expect(additionalFields).toBeDefined();
    expect(additionalFields?.mustChangePassword).toBeDefined();
    expect(additionalFields?.mustChangePassword.type).toBe("boolean");
  });

  it("harus menerapkan defaultCookieAttributes sameSite lax secara konsisten", () => {
    expect(auth.options.advanced?.defaultCookieAttributes?.sameSite).toBe("lax");
  });

  describe("resolveAuthSecret fail-closed behavior", () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it("menolak startup production tanpa BETTER_AUTH_SECRET atau AUTH_SECRET di luar fase build", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      delete env.BETTER_AUTH_SECRET;
      delete env.AUTH_SECRET;
      delete env.NEXT_PHASE;

      expect(() => resolveAuthSecret()).toThrow(/BETTER_AUTH_SECRET/);
    });

    it("mengizinkan fase build Next.js tanpa secret runtime dan mengembalikan secret jika tersedia", () => {
      const env = process.env as Record<string, string | undefined>;
      env.NODE_ENV = "production";
      delete env.BETTER_AUTH_SECRET;
      delete env.AUTH_SECRET;
      env.NEXT_PHASE = "phase-production-build";

      expect(resolveAuthSecret().length).toBeGreaterThanOrEqual(32);

      delete env.NEXT_PHASE;
      env.BETTER_AUTH_SECRET = "super-secure-prod-secret-value-at-least-32-chars";
      expect(resolveAuthSecret()).toBe("super-secure-prod-secret-value-at-least-32-chars");
    });
  });

  describe("databaseHooks.session.create.before", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("menolak pembuatan sesi ketika user nonaktif (isActive = false)", async () => {
      const spy = vi
        .spyOn(prisma.user, "findUnique")
        .mockResolvedValueOnce({ isActive: false } as never);

      const hook = auth.options.databaseHooks?.session?.create?.before;
      expect(typeof hook).toBe("function");

      await expect(
        hook!({
          id: "sess-1",
          userId: "user-inactive",
          token: "tok",
          expiresAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ipAddress: "::ffff:127.0.0.1",
          userAgent: "Vitest",
        }),
      ).rejects.toThrow(/nonaktif/i);

      expect(spy).toHaveBeenCalledWith({
        where: { id: "user-inactive" },
        select: {
          isActive: true,
          employee: { select: { status: true, deletedAt: true } },
        },
      });
    });

    it("menolak pembuatan sesi ketika pegawai terhubung berstatus RESIGNED meski user.isActive = true", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
        isActive: true,
        employee: { status: "RESIGNED", deletedAt: null },
      } as never);

      const hook = auth.options.databaseHooks?.session?.create?.before;
      expect(typeof hook).toBe("function");

      await expect(
        hook!({
          id: "sess-resigned",
          userId: "user-resigned",
          token: "tok-resigned",
          expiresAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ipAddress: "127.0.0.1",
          userAgent: "Vitest",
        }),
      ).rejects.toThrow(/nonaktif/i);
    });

    it("menolak pembuatan sesi ketika pegawai terhubung berstatus TERMINATED meski user.isActive = true", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
        isActive: true,
        employee: { status: "TERMINATED", deletedAt: null },
      } as never);

      const hook = auth.options.databaseHooks?.session?.create?.before;

      await expect(
        hook!({
          id: "sess-terminated",
          userId: "user-terminated",
          token: "tok-terminated",
          expiresAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ipAddress: "127.0.0.1",
          userAgent: "Vitest",
        }),
      ).rejects.toThrow(/nonaktif/i);
    });

    it("mengizinkan pembuatan sesi untuk user aktif tanpa relasi employee (admin sistem) dan menormalisasi IPv4-mapped IP", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
        isActive: true,
        employee: null,
      } as never);

      const hook = auth.options.databaseHooks?.session?.create?.before;
      const result = (await hook!({
        id: "sess-2",
        userId: "user-active",
        token: "tok2",
        expiresAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ipAddress: "::ffff:10.0.0.5",
        userAgent: "Vitest",
      })) as { data?: { ipAddress?: string | null } } | undefined;

      expect(result?.data?.ipAddress).toBe("10.0.0.5");
    });

    it("mengizinkan pembuatan sesi untuk pegawai ACTIVE yang sedang proses offboarding sebelum exitAppliedAt", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
        isActive: true,
        employee: { status: "ACTIVE", deletedAt: null },
      } as never);

      const hook = auth.options.databaseHooks?.session?.create?.before;
      const result = (await hook!({
        id: "sess-3",
        userId: "user-active-emp",
        token: "tok3",
        expiresAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      })) as { data?: { ipAddress?: string | null } } | undefined;

      expect(result?.data?.ipAddress).toBe("127.0.0.1");
    });
  });
});
