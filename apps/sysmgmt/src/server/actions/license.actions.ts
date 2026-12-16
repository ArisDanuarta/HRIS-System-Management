"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, ForbiddenError } from "@pspk/rbac";
import { extractClientIp, encryptField, decryptField } from "@pspk/shared";
import {
  createLicenseSchema,
  updateLicenseSchema,
  revealLicenseKeySchema,
  deleteLicenseSchema,
  CreateLicenseInput,
  UpdateLicenseInput,
  RevealLicenseKeyInput,
  DeleteLicenseInput,
} from "../schemas/license.schema";

class LicenseActionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LicenseActionValidationError";
  }
}

function formatLicenseErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message || err.errors[0]?.message || "Input data lisensi tidak valid.";
  }
  if (err instanceof ForbiddenError || err instanceof LicenseActionValidationError) {
    return err.message;
  }
  return fallback;
}

async function getLicenseActorInfo(permission: "sysmgmt.license.read:all" | "sysmgmt.license.manage:all" = "sysmgmt.license.manage:all") {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new LicenseActionValidationError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new LicenseActionValidationError("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  // Validasi RBAC di sisi server
  assertCan(authCtx, permission);

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return {
    userId: session.user.id,
    email: session.user.email,
    authCtx,
    ip,
    userAgent,
  };
}

/**
 * Server Action: Menambahkan data lisensi software baru.
 */
export async function createLicenseAction(rawInput: CreateLicenseInput) {
  try {
    const actor = await getLicenseActorInfo("sysmgmt.license.manage:all");
    const parsed = createLicenseSchema.parse(rawInput);

    if (parsed.seatsUsed > parsed.seatsTotal) {
      return {
        ok: false as const,
        error: "Jumlah kursi terpakai tidak boleh melebihi total kursi lisensi.",
      };
    }

    // Enkripsi kunci lisensi jika diinput
    let licenseKeyEnc: string | null = null;
    if (parsed.licenseKey && parsed.licenseKey.trim().length > 0) {
      licenseKeyEnc = encryptField(parsed.licenseKey.trim());
    }

    const created = await prisma.$transaction(async (tx) => {
      const lic = await tx.softwareLicense.create({
        data: {
          name: parsed.name,
          vendor: parsed.vendor || null,
          licenseKeyEnc,
          seatsTotal: parsed.seatsTotal,
          seatsUsed: parsed.seatsUsed,
          purchaseDate: parsed.purchaseDate ? new Date(parsed.purchaseDate) : null,
          expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
          notes: parsed.notes || null,
        },
      });

      // Catat Audit Log (kunci lisensi plain text DILARANG masuk log)
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "CREATE",
          entityType: "SoftwareLicense",
          entityId: lic.id,
          after: {
            name: lic.name,
            vendor: lic.vendor,
            seatsTotal: lic.seatsTotal,
            seatsUsed: lic.seatsUsed,
            purchaseDate: lic.purchaseDate,
            expiresAt: lic.expiresAt,
            hasKey: Boolean(lic.licenseKeyEnc),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return lic;
    });

    revalidatePath("/lisensi");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: {
        id: created.id,
        name: created.name,
      },
    };
  } catch (error) {
    console.error("createLicenseAction error:", error);
    return {
      ok: false as const,
      error: formatLicenseErrorMessage(error, "Gagal menambahkan lisensi software"),
    };
  }
}

/**
 * Server Action: Memperbarui data lisensi software yang ada.
 */
export async function updateLicenseAction(rawInput: UpdateLicenseInput) {
  try {
    const actor = await getLicenseActorInfo("sysmgmt.license.manage:all");
    const parsed = updateLicenseSchema.parse(rawInput);

    if (parsed.seatsUsed > parsed.seatsTotal) {
      return {
        ok: false as const,
        error: "Jumlah kursi terpakai tidak boleh melebihi total kursi lisensi.",
      };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.softwareLicense.findUnique({
        where: { id: parsed.id },
      });

      if (!existing) {
        throw new LicenseActionValidationError("Data lisensi software tidak ditemukan di sistem.");
      }

      // Penanganan pembaruan kunci terenkripsi
      let licenseKeyEnc = existing.licenseKeyEnc;
      if (parsed.clearLicenseKey) {
        licenseKeyEnc = null;
      } else if (parsed.licenseKey && parsed.licenseKey.trim().length > 0) {
        licenseKeyEnc = encryptField(parsed.licenseKey.trim());
      }

      const lic = await tx.softwareLicense.update({
        where: { id: parsed.id },
        data: {
          name: parsed.name,
          vendor: parsed.vendor || null,
          licenseKeyEnc,
          seatsTotal: parsed.seatsTotal,
          seatsUsed: parsed.seatsUsed,
          purchaseDate: parsed.purchaseDate ? new Date(parsed.purchaseDate) : null,
          expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
          notes: parsed.notes || null,
        },
      });

      // Catat Audit Log
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "UPDATE",
          entityType: "SoftwareLicense",
          entityId: lic.id,
          before: {
            name: existing.name,
            vendor: existing.vendor,
            seatsTotal: existing.seatsTotal,
            seatsUsed: existing.seatsUsed,
            purchaseDate: existing.purchaseDate,
            expiresAt: existing.expiresAt,
            hasKey: Boolean(existing.licenseKeyEnc),
          },
          after: {
            name: lic.name,
            vendor: lic.vendor,
            seatsTotal: lic.seatsTotal,
            seatsUsed: lic.seatsUsed,
            purchaseDate: lic.purchaseDate,
            expiresAt: lic.expiresAt,
            hasKey: Boolean(lic.licenseKeyEnc),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return lic;
    });

    revalidatePath("/lisensi");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: {
        id: updated.id,
        name: updated.name,
      },
    };
  } catch (error) {
    console.error("updateLicenseAction error:", error);
    return {
      ok: false as const,
      error: formatLicenseErrorMessage(error, "Gagal memperbarui data lisensi software"),
    };
  }
}

/**
 * Server Action: Membuka kunci lisensi terenkripsi (Audited dengan event VIEW_SENSITIVE).
 */
export async function revealLicenseKeyAction(rawInput: RevealLicenseKeyInput) {
  try {
    const actor = await getLicenseActorInfo("sysmgmt.license.manage:all");
    const parsed = revealLicenseKeySchema.parse(rawInput);

    const revealed = await prisma.$transaction(async (tx) => {
      const license = await tx.softwareLicense.findUnique({
        where: { id: parsed.id },
      });

      if (!license) {
        throw new LicenseActionValidationError("Data lisensi tidak ditemukan di sistem.");
      }

      if (!license.licenseKeyEnc) {
        throw new LicenseActionValidationError(
          "Lisensi ini tidak memiliki kunci produk yang tersimpan.",
        );
      }

      // Dekripsi kunci menggunakan AES-256-GCM
      let plainKey = "";
      try {
        plainKey = decryptField(license.licenseKeyEnc);
      } catch (err) {
        console.error("Gagal mendekripsi kunci lisensi:", err);
        throw new LicenseActionValidationError(
          "Gagal mendekripsi kunci lisensi. Kunci enkripsi sistem mungkin telah berubah atau data rusak.",
        );
      }

      // Wajib Audit Log: Kejadian pembukaan data sensitif dicatat
      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "VIEW_SENSITIVE",
          entityType: "SoftwareLicense",
          entityId: license.id,
          after: {
            licenseName: license.name,
            vendor: license.vendor,
            reason: parsed.reason || "Melihat kunci lisensi produk",
            unmaskedAt: new Date().toISOString(),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return {
        id: license.id,
        name: license.name,
        key: plainKey,
      };
    });

    return {
      ok: true as const,
      data: revealed,
    };
  } catch (error) {
    console.error("revealLicenseKeyAction error:", error);
    return {
      ok: false as const,
      error: formatLicenseErrorMessage(error, "Gagal membuka kunci lisensi"),
    };
  }
}

/**
 * Server Action: Menghapus data lisensi software.
 */
export async function deleteLicenseAction(rawInput: DeleteLicenseInput) {
  try {
    const actor = await getLicenseActorInfo("sysmgmt.license.manage:all");
    const parsed = deleteLicenseSchema.parse(rawInput);

    await prisma.$transaction(async (tx) => {
      const existing = await tx.softwareLicense.findUnique({
        where: { id: parsed.id },
      });

      if (!existing) {
        throw new LicenseActionValidationError(
          "Data lisensi software tidak ditemukan atau sudah dihapus.",
        );
      }

      await tx.softwareLicense.delete({
        where: { id: parsed.id },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "sysmgmt",
          action: "DELETE",
          entityType: "SoftwareLicense",
          entityId: existing.id,
          before: {
            name: existing.name,
            vendor: existing.vendor,
            seatsTotal: existing.seatsTotal,
            seatsUsed: existing.seatsUsed,
            hasKey: Boolean(existing.licenseKeyEnc),
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    });

    revalidatePath("/lisensi");
    revalidatePath("/dashboard");

    return {
      ok: true as const,
    };
  } catch (error) {
    console.error("deleteLicenseAction error:", error);
    return {
      ok: false as const,
      error: formatLicenseErrorMessage(error, "Gagal menghapus data lisensi"),
    };
  }
}
