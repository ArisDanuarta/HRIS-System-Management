"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit } from "@pspk/db";
import {
  auth,
  getSession,
  getAuthContext,
  hashPassword,
  isOffboardedEmployeeStatus,
} from "@pspk/auth";
import { assertCan, ForbiddenError } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import { generateSecureTemporaryPassword } from "../services/password.service";

class UserActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserActionValidationError";
  }
}

function formatUserActionError(err: unknown, fallback: string): string {
  if (err instanceof ForbiddenError || err instanceof UserActionValidationError) {
    return err.message;
  }
  return fallback;
}

async function getActorInfo() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new UserActionValidationError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new UserActionValidationError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  const isSuperAdmin = authCtx.roles.includes("super_admin");
  const isAdminIt = authCtx.roles.includes("admin_it");

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    authCtx,
    isSuperAdmin,
    isAdminIt,
    ip,
    userAgent,
  };
}

const inviteUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  email: z
    .string()
    .trim()
    .email("Format surel tidak valid.")
    .transform((val) => val.toLowerCase()),
  roleKeys: z
    .array(z.string().trim().min(1))
    .min(1, "Pengguna wajib memiliki minimal satu peran aktif."),
});

export interface InviteUserInput {
  name: string;
  email: string;
  roleKeys: string[];
}

/**
 * Server Action: Invite / Create New User Account with Temporary Password
 */
export async function inviteUserAction(input: InviteUserInput) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "sysmgmt.user.manage");

    if (!actor.isSuperAdmin && !actor.isAdminIt) {
      return {
        ok: false as const,
        error:
          "Hanya Super Admin atau Administrator IT yang memiliki wewenang untuk menambah pengguna baru.",
      };
    }

    const parsed = inviteUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.issues[0]?.message || "Data pengguna tidak valid.",
      };
    }

    const { name, email } = parsed.data;
    const uniqueRoleKeys = Array.from(new Set(parsed.data.roleKeys));

    if (!actor.isSuperAdmin) {
      if (uniqueRoleKeys.includes("super_admin")) {
        return {
          ok: false as const,
          error: "Hanya Super Admin yang berhak menugaskan peran Super Admin.",
        };
      }
      if (uniqueRoleKeys.includes("admin_hr")) {
        return {
          ok: false as const,
          error: "Hanya Super Admin yang berhak menugaskan peran Admin HR.",
        };
      }
    }

    const temporaryPassword = generateSecureTemporaryPassword();
    const hashedPassword = await hashPassword(temporaryPassword);

    const createdUser = await prisma.$transaction(async (tx) => {
      const existingUser = await tx.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      });

      if (existingUser) {
        throw new UserActionValidationError(`Surel "${email}" sudah terdaftar pada akun lain.`);
      }

      const validRoles = await tx.role.findMany({
        where: { key: { in: uniqueRoleKeys } },
      });

      if (validRoles.length !== uniqueRoleKeys.length) {
        throw new UserActionValidationError(
          "Terdapat peran sistem yang tidak valid atau tidak ditemukan.",
        );
      }

      const nextUser = await tx.user.create({
        data: {
          name,
          email,
          isActive: true,
          emailVerified: true,
          mustChangePassword: true,
        },
      });

      await tx.account.create({
        data: {
          userId: nextUser.id,
          accountId: nextUser.id,
          providerId: "credential",
          password: hashedPassword,
        },
      });

      await tx.userRole.createMany({
        data: validRoles.map((r) => ({
          userId: nextUser.id,
          roleId: r.id,
          assignedById: actor.userId,
        })),
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "User",
          entityId: nextUser.id,
          after: {
            id: nextUser.id,
            name: nextUser.name,
            email: nextUser.email,
            roles: validRoles.map((r) => r.key),
            mustChangePassword: true,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return nextUser;
    });

    revalidatePath("/pengguna");

    return {
      ok: true as const,
      message: `Akun pengguna ${createdUser.name} berhasil dibuat.`,
      credentials: {
        email: createdUser.email,
        temporaryPassword,
      },
    };
  } catch (err: unknown) {
    console.error("inviteUserAction error:", err);
    return {
      ok: false as const,
      error: formatUserActionError(err, "Gagal menambahkan akun pengguna baru."),
    };
  }
}

/**
 * Server Action: Update User Roles in System Management (RBAC)
 */
export async function updateUserRolesSysAction(input: { userId: string; roleKeys: string[] }) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "sysmgmt.user.manage");

    if (!actor.isSuperAdmin && !actor.isAdminIt) {
      return {
        ok: false as const,
        error:
          "Hanya Super Admin atau Administrator IT yang memiliki wewenang untuk mengubah peran pengguna.",
      };
    }

    if (!input.roleKeys || input.roleKeys.length === 0) {
      return {
        ok: false as const,
        error: "Pengguna wajib memiliki minimal satu peran aktif.",
      };
    }

    // Admin IT cannot grant or revoke super_admin / admin_hr role
    if (!actor.isSuperAdmin) {
      if (input.roleKeys.includes("super_admin")) {
        return {
          ok: false as const,
          error: "Hanya Super Admin yang berhak menugaskan peran Super Admin.",
        };
      }
      if (input.roleKeys.includes("admin_hr")) {
        return {
          ok: false as const,
          error: "Hanya Super Admin yang berhak menugaskan peran Admin HR.",
        };
      }
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: input.userId },
      include: {
        roles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!targetUser) {
      return { ok: false as const, error: "Pengguna tidak ditemukan." };
    }

    const currentRoleKeys = targetUser.roles.map((r) => r.role.key);

    // Admin IT tidak boleh mengubah peran dari akun Super Admin maupun Admin HR
    if (!actor.isSuperAdmin && currentRoleKeys.includes("super_admin")) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat mengubah peran pengguna Super Admin.",
      };
    }
    if (!actor.isSuperAdmin && currentRoleKeys.includes("admin_hr")) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat mengubah peran pengguna Admin HR.",
      };
    }

    // Ambil valid roles dari DB
    const validRoles = await prisma.role.findMany({
      where: { key: { in: input.roleKeys } },
    });

    if (validRoles.length === 0) {
      return { ok: false as const, error: "Daftar peran yang dipilih tidak valid." };
    }

    await prisma.$transaction(async (tx) => {
      // Proteksi: Super Admin terakhir tidak boleh dicabut rolenya (di dalam transaksi)
      if (currentRoleKeys.includes("super_admin") && !input.roleKeys.includes("super_admin")) {
        const activeSuperAdminCount = await tx.userRole.count({
          where: {
            role: { key: "super_admin" },
            user: { isActive: true },
          },
        });

        if (activeSuperAdminCount <= 1) {
          throw new UserActionValidationError(
            "Tidak dapat mencabut peran Super Admin. Sistem wajib memiliki minimal satu Super Admin aktif.",
          );
        }
      }

      // Hapus roles lama
      await tx.userRole.deleteMany({
        where: { userId: targetUser.id },
      });

      // Tambahkan roles baru
      await tx.userRole.createMany({
        data: validRoles.map((r) => ({
          userId: targetUser.id,
          roleId: r.id,
        })),
      });

      // Audit Log
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "UserRole",
          entityId: targetUser.id,
          before: { roles: currentRoleKeys },
          after: { roles: validRoles.map((r) => r.key) },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/pengguna");

    return {
      ok: true as const,
      message: `Peran untuk ${targetUser.name || targetUser.email} berhasil diperbarui menjadi: ${validRoles.map((r) => r.name).join(", ")}.`,
    };
  } catch (err: unknown) {
    console.error("updateUserRolesSysAction error:", err);
    return {
      ok: false as const,
      error: formatUserActionError(err, "Gagal memperbarui peran pengguna."),
    };
  }
}

/**
 * Server Action: Toggle User Active Status
 */
export async function toggleUserStatusAction(input: { userId: string; isActive: boolean }) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "sysmgmt.user.manage");

    if (!actor.isSuperAdmin && !actor.isAdminIt) {
      return {
        ok: false as const,
        error:
          "Hanya Super Admin atau Administrator IT yang memiliki wewenang untuk mengubah status akun.",
      };
    }

    // Cegah lockout diri sendiri
    if (input.userId === actor.userId) {
      return {
        ok: false as const,
        error: "Anda tidak dapat menonaktifkan akun Anda sendiri.",
      };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: input.userId },
      include: {
        employee: {
          select: { id: true, status: true, fullName: true },
        },
        roles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!targetUser) {
      return { ok: false as const, error: "Pengguna tidak ditemukan." };
    }

    if (
      input.isActive &&
      targetUser.employee &&
      isOffboardedEmployeeStatus(targetUser.employee.status)
    ) {
      return {
        ok: false as const,
        error:
          "Akun ini terhubung dengan pegawai yang berstatus mengundurkan diri atau berhenti. Lakukan pengaktifan kembali melalui Direktori Pegawai di HRIS agar status kepegawaian dan kontrak tetap sinkron.",
      };
    }

    const isTargetSuperAdmin = targetUser.roles.some((r) => r.role.key === "super_admin");
    const isTargetAdminHr = targetUser.roles.some((r) => r.role.key === "admin_hr");

    // Admin IT tidak boleh menonaktifkan/mengubah status Super Admin atau Admin HR
    if (!actor.isSuperAdmin && isTargetSuperAdmin) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat menonaktifkan akun Super Admin.",
      };
    }
    if (!actor.isSuperAdmin && isTargetAdminHr) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat mengubah status akun Admin HR.",
      };
    }

    await prisma.$transaction(async (tx) => {
      // Proteksi: Tidak boleh menonaktifkan Super Admin terakhir (di dalam transaksi)
      if (isTargetSuperAdmin && !input.isActive) {
        const activeSuperAdminCount = await tx.userRole.count({
          where: {
            role: { key: "super_admin" },
            user: { isActive: true },
          },
        });

        if (activeSuperAdminCount <= 1) {
          throw new UserActionValidationError(
            "Tidak dapat menonaktifkan Super Admin terakhir yang masih aktif.",
          );
        }
      }

      await tx.user.update({
        where: { id: targetUser.id },
        data: { isActive: input.isActive },
      });

      // Cabut seluruh sesi aktif dan hanguskan token reset kata sandi saat akun dinonaktifkan
      if (!input.isActive) {
        await tx.session.deleteMany({
          where: { userId: targetUser.id },
        });
        await tx.verification.deleteMany({
          where: {
            value: targetUser.id,
            identifier: { startsWith: "reset-password:" },
          },
        });
      }

      // Audit Log
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "UserStatus",
          entityId: targetUser.id,
          before: { isActive: targetUser.isActive },
          after: { isActive: input.isActive },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/pengguna");

    return {
      ok: true as const,
      message: `Akun ${targetUser.name || targetUser.email} berhasil ${input.isActive ? "diaktifkan" : "dinonaktifkan"}.`,
    };
  } catch (err: unknown) {
    console.error("toggleUserStatusAction error:", err);
    return {
      ok: false as const,
      error: formatUserActionError(err, "Gagal mengubah status akun pengguna."),
    };
  }
}

/**
 * Server Action: Reset User Password
 */
export async function resetUserPasswordAction(input: { userId: string }) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "sysmgmt.user.manage");

    if (!actor.isSuperAdmin && !actor.isAdminIt) {
      return {
        ok: false as const,
        error:
          "Hanya Super Admin atau Administrator IT yang memiliki wewenang untuk mengatur ulang kata sandi pengguna.",
      };
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: input.userId },
      include: {
        employee: {
          select: { id: true, status: true, fullName: true },
        },
        roles: {
          include: {
            role: true,
          },
        },
      },
    });

    if (!targetUser) {
      return { ok: false as const, error: "Pengguna tidak ditemukan." };
    }

    if (targetUser.employee && isOffboardedEmployeeStatus(targetUser.employee.status)) {
      return {
        ok: false as const,
        error:
          "Kata sandi tidak dapat diatur ulang karena pegawai terkait berstatus mengundurkan diri atau berhenti. Aktifkan kembali pegawai melalui HRIS terlebih dahulu bila diperlukan.",
      };
    }

    if (!targetUser.isActive) {
      return {
        ok: false as const,
        error: "Kata sandi tidak dapat diatur ulang untuk akun yang berstatus nonaktif.",
      };
    }

    const isTargetSuperAdmin = targetUser.roles.some((r) => r.role.key === "super_admin");
    const isTargetAdminHr = targetUser.roles.some((r) => r.role.key === "admin_hr");

    // Admin IT tidak boleh mereset kata sandi Super Admin atau Admin HR
    if (!actor.isSuperAdmin && isTargetSuperAdmin) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat mengatur ulang kata sandi akun Super Admin.",
      };
    }
    if (!actor.isSuperAdmin && isTargetAdminHr) {
      return {
        ok: false as const,
        error: "Administrator IT tidak dapat mengatur ulang kata sandi akun Admin HR.",
      };
    }

    const temporaryPassword = generateSecureTemporaryPassword();
    const hashedPassword = await hashPassword(temporaryPassword);

    await prisma.$transaction(async (tx) => {
      // Tandai akun pengguna wajib mengganti kata sandi pada login berikutnya
      await tx.user.update({
        where: { id: targetUser.id },
        data: { mustChangePassword: true },
      });

      // Upsert password di tabel core.accounts
      const existingAcc = await tx.account.findFirst({
        where: { userId: targetUser.id, providerId: "credential" },
      });

      if (!existingAcc) {
        await tx.account.create({
          data: {
            userId: targetUser.id,
            accountId: targetUser.id,
            providerId: "credential",
            password: hashedPassword,
          },
        });
      } else {
        await tx.account.update({
          where: { id: existingAcc.id },
          data: { password: hashedPassword },
        });
      }

      // Hapus seluruh active session user ini agar harus login ulang dengan password baru
      await tx.session.deleteMany({
        where: { userId: targetUser.id },
      });

      // Audit Log (PERINGATAN: Password plaintext tidak boleh dicatat di audit log!)
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "UserPasswordReset",
          entityId: targetUser.id,
          after: {
            targetUserEmail: targetUser.email,
            resetBy: actor.email,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/pengguna");

    return {
      ok: true as const,
      message: `Kata sandi untuk ${targetUser.name || targetUser.email} berhasil diatur ulang.`,
      credentials: {
        email: targetUser.email,
        temporaryPassword,
      },
    };
  } catch (err: unknown) {
    console.error("resetUserPasswordAction error:", err);
    return {
      ok: false as const,
      error: formatUserActionError(err, "Gagal mengatur ulang kata sandi pengguna."),
    };
  }
}

const forceChangePasswordSysSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi sementara wajib diisi"),
    newPassword: z
      .string()
      .min(8, "Kata sandi baru minimal 8 karakter")
      .regex(/[a-z]/, "Wajib mengandung minimal 1 huruf kecil")
      .regex(/[A-Z]/, "Wajib mengandung minimal 1 huruf besar")
      .regex(/[0-9]/, "Wajib mengandung minimal 1 angka"),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Konfirmasi kata sandi baru tidak cocok",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Kata sandi baru tidak boleh sama dengan kata sandi sementara",
    path: ["newPassword"],
  });

export type ForceChangePasswordSysInput = z.infer<typeof forceChangePasswordSysSchema>;

/**
 * Server Action: Wajib ganti kata sandi pada login pertama / setelah reset (System Management)
 */
export async function forceChangePasswordSysAction(data: ForceChangePasswordSysInput) {
  try {
    const validated = forceChangePasswordSysSchema.parse(data);
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);

    if (!session?.user?.id) {
      return {
        success: false,
        error: "Sesi Anda telah kedaluwarsa. Silakan masuk kembali.",
      };
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx) {
      return {
        success: false,
        error: "Akun Anda berstatus nonaktif atau hak akses tidak valid.",
      };
    }

    try {
      await auth.api.changePassword({
        body: {
          currentPassword: validated.currentPassword,
          newPassword: validated.newPassword,
          revokeOtherSessions: true,
        },
        headers: reqHeaders,
      });
    } catch (authErr: unknown) {
      console.error("Better Auth forceChangePasswordSys error:", authErr);
      const errMsg = authErr instanceof Error ? authErr.message : String(authErr);
      if (
        errMsg.toLowerCase().includes("invalid password") ||
        errMsg.toLowerCase().includes("password is incorrect") ||
        errMsg.toLowerCase().includes("credentials")
      ) {
        return {
          success: false,
          error: "Kata sandi sementara yang Anda masukkan tidak sesuai dengan yang diberikan.",
        };
      }
      return {
        success: false,
        error: "Gagal memperbarui kata sandi. Pastikan data sudah sesuai ketentuan.",
      };
    }

    // Perbarui status mustChangePassword menjadi false dan catat waktu perubahan
    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    // Catat log audit resmi
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "sysmgmt",
      action: "UPDATE",
      entityType: "UserPassword",
      entityId: session.user.id,
      after: {
        event: "FIRST_LOGIN_PASSWORD_INITIALIZED",
        email: session.user.email,
        revokedOtherSessions: true,
      },
      ip,
      userAgent,
    });

    revalidatePath("/", "layout");

    return {
      success: true,
      message: "Kata sandi baru Anda berhasil disimpan. Mengalihkan ke dashboard...",
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.errors[0]?.message || "Validasi formulir gagal",
      };
    }
    console.error("forceChangePasswordSysAction unexpected error:", error);
    return {
      success: false,
      error: "Terjadi kesalahan internal pada server. Silakan coba beberapa saat lagi.",
    };
  }
}
