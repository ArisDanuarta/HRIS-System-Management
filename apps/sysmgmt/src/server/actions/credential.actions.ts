"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, ForbiddenError } from "@pspk/rbac";
import { extractClientIp, encryptField, decryptField } from "@pspk/shared";
import {
  createCredentialSchema,
  updateCredentialSchema,
  revealCredentialPasswordSchema,
  deleteCredentialSchema,
  CreateCredentialInput,
  UpdateCredentialInput,
  RevealCredentialPasswordInput,
  DeleteCredentialInput,
} from "../schemas/credential.schema";

class CredentialActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CredentialActionValidationError";
  }
}

function formatCredentialErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input data kredensial tidak valid.";
  }
  if (err instanceof ForbiddenError || err instanceof CredentialActionValidationError) {
    return err.message;
  }
  return fallback;
}

async function getCredentialActorInfo(
  permission:
    | "sysmgmt.credential.read:all"
    | "sysmgmt.credential.manage:all"
    | "sysmgmt.credential.reveal:all" = "sysmgmt.credential.manage:all",
) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new CredentialActionValidationError(
      "Sesi tidak valid atau telah kedaluwarsa. Silakan masuk kembali.",
    );
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new CredentialActionValidationError("Konteks otorisasi pengguna tidak ditemukan.");
  }

  assertCan(authCtx, permission);

  return {
    userId: session.user.id,
    email: session.user.email || "unknown@pspk.id",
    name: session.user.name || "Administrator",
    ip: extractClientIp(reqHeaders),
    userAgent: reqHeaders.get("user-agent") || undefined,
  };
}

export async function createCredentialAction(rawInput: CreateCredentialInput) {
  try {
    const actor = await getCredentialActorInfo("sysmgmt.credential.manage:all");
    const parsed = createCredentialSchema.parse(rawInput);

    const passwordEnc = encryptField(parsed.password.trim());

    const created = await prisma.$transaction(async (tx) => {
      if (parsed.picEmployeeId) {
        const picEmployee = await tx.employee.findUnique({
          where: { id: parsed.picEmployeeId },
          select: { id: true, status: true, deletedAt: true },
        });
        if (!picEmployee || picEmployee.deletedAt !== null || picEmployee.status !== "ACTIVE") {
          throw new CredentialActionValidationError(
            "Pegawai PIC yang dipilih tidak ditemukan atau tidak berstatus aktif.",
          );
        }
      }

      const cred = await tx.credential.create({
        data: {
          title: parsed.title,
          category: parsed.category,
          url: parsed.url || null,
          username: parsed.username || null,
          email: parsed.email || null,
          passwordEnc,
          twoFactorType: parsed.twoFactorType,
          recoveryEmail: parsed.recoveryEmail || null,
          recoveryPhone: parsed.recoveryPhone || null,
          picEmployeeId: parsed.picEmployeeId || null,
          notes: parsed.notes || null,
          isActive: parsed.isActive,
          lastRotatedAt: new Date(),
        },
      });

      // Catat Audit Log (password plaintext DILARANG KERAS masuk log)
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "Credential",
          entityId: cred.id,
          after: {
            title: cred.title,
            category: cred.category,
            url: cred.url,
            username: cred.username,
            email: cred.email,
            twoFactorType: cred.twoFactorType,
            picEmployeeId: cred.picEmployeeId,
            isActive: cred.isActive,
            hasPassword: true,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return cred;
    });

    revalidatePath("/kredensial");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: {
        id: created.id,
        title: created.title,
      },
    };
  } catch (error) {
    console.error("createCredentialAction error:", error);
    return {
      ok: false as const,
      error: formatCredentialErrorMessage(error, "Gagal menambahkan akun kredensial."),
    };
  }
}

export async function updateCredentialAction(rawInput: UpdateCredentialInput) {
  try {
    const actor = await getCredentialActorInfo("sysmgmt.credential.manage:all");
    const parsed = updateCredentialSchema.parse(rawInput);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.credential.findUnique({
        where: { id: parsed.id },
      });

      if (!existing) {
        throw new CredentialActionValidationError("Data akun kredensial tidak ditemukan.");
      }

      if (parsed.picEmployeeId && parsed.picEmployeeId !== existing.picEmployeeId) {
        const picEmployee = await tx.employee.findUnique({
          where: { id: parsed.picEmployeeId },
          select: { id: true, status: true, deletedAt: true },
        });
        if (!picEmployee || picEmployee.deletedAt !== null || picEmployee.status !== "ACTIVE") {
          throw new CredentialActionValidationError(
            "Pegawai PIC yang dipilih tidak ditemukan atau tidak berstatus aktif.",
          );
        }
      }

      let passwordEnc = existing.passwordEnc;
      let lastRotatedAt = existing.lastRotatedAt;
      let passwordRotated = false;

      if (parsed.password && parsed.password.trim().length > 0) {
        passwordEnc = encryptField(parsed.password.trim());
        lastRotatedAt = new Date();
        passwordRotated = true;
      }

      const cred = await tx.credential.update({
        where: { id: parsed.id },
        data: {
          title: parsed.title,
          category: parsed.category,
          url: parsed.url || null,
          username: parsed.username || null,
          email: parsed.email || null,
          passwordEnc,
          twoFactorType: parsed.twoFactorType,
          recoveryEmail: parsed.recoveryEmail || null,
          recoveryPhone: parsed.recoveryPhone || null,
          picEmployeeId: parsed.picEmployeeId || null,
          notes: parsed.notes || null,
          isActive: parsed.isActive,
          lastRotatedAt,
        },
      });

      // Catat Audit Log
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "Credential",
          entityId: cred.id,
          before: {
            title: existing.title,
            category: existing.category,
            url: existing.url,
            username: existing.username,
            email: existing.email,
            twoFactorType: existing.twoFactorType,
            picEmployeeId: existing.picEmployeeId,
            isActive: existing.isActive,
          },
          after: {
            title: cred.title,
            category: cred.category,
            url: cred.url,
            username: cred.username,
            email: cred.email,
            twoFactorType: cred.twoFactorType,
            picEmployeeId: cred.picEmployeeId,
            isActive: cred.isActive,
            passwordRotated,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return cred;
    });

    revalidatePath("/kredensial");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: {
        id: updated.id,
        title: updated.title,
      },
    };
  } catch (error) {
    console.error("updateCredentialAction error:", error);
    return {
      ok: false as const,
      error: formatCredentialErrorMessage(error, "Gagal memperbarui akun kredensial."),
    };
  }
}

export async function revealCredentialPasswordAction(rawInput: RevealCredentialPasswordInput) {
  try {
    const actor = await getCredentialActorInfo("sysmgmt.credential.reveal:all");
    const parsed = revealCredentialPasswordSchema.parse(rawInput);

    const revealed = await prisma.$transaction(async (tx) => {
      const credential = await tx.credential.findUnique({
        where: { id: parsed.id },
        select: {
          id: true,
          title: true,
          category: true,
          username: true,
          email: true,
          passwordEnc: true,
        },
      });

      if (!credential) {
        throw new CredentialActionValidationError("Data akun kredensial tidak ditemukan.");
      }

      if (!credential.passwordEnc) {
        throw new CredentialActionValidationError(
          "Akun ini belum memiliki password yang tersimpan.",
        );
      }

      let plainPassword = "";
      try {
        plainPassword = decryptField(credential.passwordEnc);
      } catch {
        throw new CredentialActionValidationError(
          "Gagal mendekripsi password. Kunci enkripsi server tidak cocok.",
        );
      }

      // WAJIB: Catat Audit Log khusus pengungkapan password kredensial
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "REVEAL_PASSWORD",
          entityType: "Credential",
          entityId: credential.id,
          after: {
            title: credential.title,
            category: credential.category,
            username: credential.username,
            reason: parsed.reason || "Akses operasional akun kredensial",
            revealedAt: new Date().toISOString(),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return {
        id: credential.id,
        title: credential.title,
        username: credential.username || credential.email || "-",
        password: plainPassword,
      };
    });

    return {
      ok: true as const,
      data: revealed,
    };
  } catch (error) {
    console.error("revealCredentialPasswordAction error:", error);
    return {
      ok: false as const,
      error: formatCredentialErrorMessage(error, "Gagal mengungkap password kredensial."),
    };
  }
}

export async function deleteCredentialAction(rawInput: DeleteCredentialInput) {
  try {
    const actor = await getCredentialActorInfo("sysmgmt.credential.manage:all");
    const parsed = deleteCredentialSchema.parse(rawInput);

    const existing = await prisma.$transaction(async (tx) => {
      const found = await tx.credential.findUnique({
        where: { id: parsed.id },
        select: { id: true, title: true, category: true, username: true, email: true },
      });

      if (!found) {
        throw new CredentialActionValidationError(
          "Data akun kredensial tidak ditemukan atau telah dihapus sebelumnya.",
        );
      }

      await tx.credential.delete({
        where: { id: parsed.id },
      });

      // Catat Audit Log
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "Credential",
          entityId: parsed.id,
          before: {
            title: found.title,
            category: found.category,
            username: found.username,
            email: found.email,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return found;
    });

    revalidatePath("/kredensial");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: {
        id: parsed.id,
        title: existing.title,
      },
    };
  } catch (error) {
    console.error("deleteCredentialAction error:", error);
    return {
      ok: false as const,
      error: formatCredentialErrorMessage(error, "Gagal menghapus akun kredensial."),
    };
  }
}
