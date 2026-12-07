"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { encryptField, normalizeHttpUrl, resolveStatutorySourceUrl } from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import { getPayrollDb } from "@/server/queries/payroll-settings.queries";

const payrollSettingsSchema = z.object({
  institutionName: z.string().min(2, "Nama lembaga minimal 2 karakter"),
  subHeader: z.string().min(2, "Subjudul kop minimal 2 karakter"),
  addressLine: z.string().optional().nullable(),
  logoKey: z.string().optional().nullable(),
  headerBannerKey: z.string().optional().nullable(),
  borderStyle: z.enum(["NAVY_SOLID", "NAVY_GOLD", "DOUBLE_LINE", "MINIMALIST"]),
  disclaimerText: z.string().min(5, "Teks disclaimer legalitas minimal 5 karakter"),
  senderBankName: z.string().min(2, "Nama bank pengirim wajib diisi"),
  senderBankAccount: z.string().min(4, "Nomor rekening pengirim minimal 4 digit"),
  senderAccountName: z.string().min(2, "Nama pemilik rekening wajib diisi"),
  senderBranch: z.string().optional().nullable(),
  payrollTransferNote: z.string().min(2, "Catatan/berita transfer wajib diisi"),
  authorizedSignerName: z.string().optional().nullable(),
  authorizedSignerTitle: z.string().optional().nullable(),
  signatureKey: z.string().optional().nullable(),
  stampKey: z.string().optional().nullable(),
  jkkRiskClass: z.enum(["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"]).optional(),
  showBankInfo: z.boolean().optional(),
  bpjsFootnoteText: z.string().optional().nullable(),
  nettTaxFootnoteText: z.string().optional().nullable(),
});

export type PayrollSettingsInput = z.infer<typeof payrollSettingsSchema>;

/**
 * Helper internal untuk memverifikasi hak akses pengaturan payroll / regulasi via RBAC
 */
async function assertPayrollPermission(
  permission: "hris.payroll.manage:all" | "hris.payroll.regulation:manage",
) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi tidak valid. Silakan login kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  assertCan(authCtx, permission);

  return { session, authCtx };
}

/**
 * Server Action: Memperbarui Pengaturan Dokumen & Rekening Bank Penggajian PSPK
 */
export async function updatePayrollSettingsAction(
  input: PayrollSettingsInput,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const { session } = await assertPayrollPermission("hris.payroll.manage:all");

    const validated = payrollSettingsSchema.safeParse(input);
    if (!validated.success) {
      return {
        ok: false,
        error: validated.error.errors[0]?.message || "Data pengaturan tidak valid.",
      };
    }

    const data = validated.data;
    const db = getPayrollDb();

    const currentSetting = await db.payrollSetting.findFirst({
      where: { isDefault: true },
    });

    let encryptedBankAcc = currentSetting?.senderBankAccountEnc ?? null;

    // Hanya enkripsi ulang jika nomor rekening diubah dan bukan placeholder ter-masking
    const rawAcc = data.senderBankAccount.trim();
    if (
      !rawAcc.startsWith("••••") &&
      !rawAcc.includes("••••") &&
      rawAcc !== "[Tersimpan Terenkripsi]"
    ) {
      encryptedBankAcc = encryptField(rawAcc);
    }

    const updatedSetting = await db.payrollSetting.upsert({
      where: {
        id: currentSetting?.id || "00000000-0000-0000-0000-000000000000",
      },
      update: {
        institutionName: data.institutionName,
        subHeader: data.subHeader,
        addressLine: data.addressLine || null,
        logoKey: data.logoKey || null,
        headerBannerKey: data.headerBannerKey || null,
        borderStyle: data.borderStyle,
        disclaimerText: data.disclaimerText,
        senderBankName: data.senderBankName,
        senderBankAccountEnc: encryptedBankAcc,
        senderAccountName: data.senderAccountName,
        senderBranch: data.senderBranch || null,
        payrollTransferNote: data.payrollTransferNote,
        authorizedSignerName: data.authorizedSignerName || null,
        authorizedSignerTitle: data.authorizedSignerTitle || null,
        signatureKey: data.signatureKey || null,
        stampKey: data.stampKey || null,
        jkkRiskClass: data.jkkRiskClass ?? "VERY_LOW",
        showBankInfo: data.showBankInfo ?? true,
        bpjsFootnoteText: data.bpjsFootnoteText || null,
        nettTaxFootnoteText: data.nettTaxFootnoteText || null,
        updatedByUserId: session.user.id,
      },
      create: {
        institutionName: data.institutionName,
        subHeader: data.subHeader,
        addressLine: data.addressLine || null,
        logoKey: data.logoKey || null,
        headerBannerKey: data.headerBannerKey || null,
        borderStyle: data.borderStyle,
        disclaimerText: data.disclaimerText,
        senderBankName: data.senderBankName,
        senderBankAccountEnc: encryptedBankAcc,
        senderAccountName: data.senderAccountName,
        senderBranch: data.senderBranch || null,
        payrollTransferNote: data.payrollTransferNote,
        authorizedSignerName: data.authorizedSignerName || null,
        authorizedSignerTitle: data.authorizedSignerTitle || null,
        signatureKey: data.signatureKey || null,
        stampKey: data.stampKey || null,
        jkkRiskClass: data.jkkRiskClass ?? "VERY_LOW",
        showBankInfo: data.showBankInfo ?? true,
        bpjsFootnoteText: data.bpjsFootnoteText || null,
        nettTaxFootnoteText: data.nettTaxFootnoteText || null,
        isDefault: true,
        updatedByUserId: session.user.id,
      },
    });

    // Catat mutasi ke Audit Log (data sensitif no. rek tidak dicatat unencrypted)
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "PayrollSetting",
      entityId: updatedSetting.id,
      before: currentSetting
        ? {
            institutionName: currentSetting.institutionName,
            borderStyle: currentSetting.borderStyle,
            senderBankName: currentSetting.senderBankName,
            senderAccountName: currentSetting.senderAccountName,
          }
        : undefined,
      after: {
        institutionName: data.institutionName,
        borderStyle: data.borderStyle,
        senderBankName: data.senderBankName,
        senderAccountName: data.senderAccountName,
        hasCustomLogo: Boolean(data.logoKey),
        hasCustomBanner: Boolean(data.headerBannerKey),
      },
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/payroll/pengaturan");
    revalidatePath("/payroll");
    revalidatePath("/slip-gaji");

    return {
      ok: true,
      message: "Pengaturan dokumen & rekening penggajian berhasil disimpan.",
    };
  } catch (err: unknown) {
    console.error("updatePayrollSettingsAction error:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Terjadi kesalahan internal pada server.",
    };
  }
}

/**
 * Server Action: Mengunggah file logo atau banner kop surat
 */
export async function uploadPayrollBrandingAction(
  formData: FormData,
): Promise<{ ok: boolean; key?: string; url?: string; error?: string }> {
  try {
    await assertPayrollPermission("hris.payroll.manage:all");

    const file = formData.get("file") as File | null;
    const target = (formData.get("target") as string) || "logo";

    if (!file || !(file instanceof File)) {
      return { ok: false, error: "File gambar tidak ditemukan." };
    }

    // Validasi ukuran: Maksimal 2MB
    if (file.size > 2 * 1024 * 1024) {
      return { ok: false, error: "Ukuran file terlalu besar. Maksimal 2 MB." };
    }

    // Validasi MIME type gambar
    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      return {
        ok: false,
        error: "Format file tidak didukung. Harap unggah format PNG, JPG, atau WEBP.",
      };
    }

    let ext = "png";
    if (file.type === "image/jpeg") ext = "jpg";
    if (file.type === "image/webp") ext = "webp";

    const timestamp = Date.now();
    const key = `branding/payroll-${target}-${timestamp}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const storage = getStorageProvider();
    await storage.put(key, buffer, {
      contentType: file.type,
    });

    const fileUrl = `/api/documents/${key}`;

    return {
      ok: true,
      key,
      url: fileUrl,
    };
  } catch (err: unknown) {
    console.error("uploadPayrollBrandingAction error:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal mengunggah file gambar.",
    };
  }
}

/**
 * Server Action: Menghapus file logo atau banner kop surat dari pengaturan
 */
export async function deletePayrollBrandingAction(
  target: "logo" | "banner" | "signature" | "stamp",
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { session } = await assertPayrollPermission("hris.payroll.manage:all");

    const db = getPayrollDb();
    const current = await db.payrollSetting.findFirst({
      where: { isDefault: true },
    });

    if (current) {
      let dataToUpdate: Record<string, null> = {};
      if (target === "logo") dataToUpdate = { logoKey: null };
      else if (target === "banner") dataToUpdate = { headerBannerKey: null };
      else if (target === "signature") dataToUpdate = { signatureKey: null };
      else if (target === "stamp") dataToUpdate = { stampKey: null };

      await db.payrollSetting.update({
        where: { id: current.id },
        data: {
          ...dataToUpdate,
          updatedByUserId: session.user.id,
        },
      });

      revalidatePath("/tata-kelola");
      revalidatePath("/payroll/pengaturan");
      revalidatePath("/payroll");
      revalidatePath("/slip-gaji");
    }

    return { ok: true };
  } catch (err: unknown) {
    console.error("deletePayrollBrandingAction error:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghapus aset kop surat.",
    };
  }
}

const statutoryRateBaseSchema = z.object({
  program: z.enum(["BPJS_KES", "JHT", "JP", "JKK", "JKM"]),
  party: z.enum(["EMPLOYER", "EMPLOYEE"]),
  riskClass: z.enum(["VERY_LOW", "LOW", "MEDIUM", "HIGH", "VERY_HIGH"]).optional().nullable(),
  ratePercent: z.number().min(0, "Tarif minimal 0%").max(100, "Tarif maksimal 100%"),
  wageCap: z.number().min(0, "Batas upah minimal Rp 0").optional().nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai harus YYYY-MM-DD"),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal selesai harus YYYY-MM-DD")
    .optional()
    .nullable(),
  note: z.string().optional().nullable(),
  sourceRef: z.string().optional().nullable(),
  sourceUrl: z.string().optional().nullable(),
});

const createStatutoryRateSchema = statutoryRateBaseSchema.extend({
  autoClosePrevious: z.boolean().optional(),
});

const updateStatutoryRateSchema = statutoryRateBaseSchema.extend({
  id: z.string().uuid("ID tarif BPJS tidak valid."),
});

type NormalizedRatePayload = {
  program: "BPJS_KES" | "JHT" | "JP" | "JKK" | "JKM";
  party: "EMPLOYER" | "EMPLOYEE";
  riskClass: "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" | null;
  rate: number;
  wageCap: number | null;
  effectiveFromDate: Date;
  effectiveToDate: Date | null;
  effectiveFromStr: string;
  effectiveToStr: string | null;
  note: string | null;
  sourceRef: string | null;
  sourceUrl: string | null;
};

function normalizeStatutoryRateInput(
  d: z.infer<typeof statutoryRateBaseSchema>,
): { ok: true; data: NormalizedRatePayload } | { ok: false; error: string } {
  const effectiveFromDate = new Date(`${d.effectiveFrom}T00:00:00.000Z`);
  const effectiveToStr = d.effectiveTo?.trim() || null;
  const effectiveToDate = effectiveToStr ? new Date(`${effectiveToStr}T00:00:00.000Z`) : null;

  if (effectiveToDate && effectiveToDate < effectiveFromDate) {
    return {
      ok: false,
      error: "Tanggal berakhir berlaku tidak boleh lebih awal dari tanggal mulai berlaku.",
    };
  }

  const rawSourceUrl = d.sourceUrl?.trim() || "";
  if (rawSourceUrl && !normalizeHttpUrl(rawSourceUrl)) {
    return {
      ok: false,
      error: "Tautan dokumen referensi harus berupa URL valid (diawali http:// atau https://).",
    };
  }

  const cleanSourceRef = d.sourceRef?.trim() || null;
  const cleanSourceUrl = resolveStatutorySourceUrl(rawSourceUrl || null, cleanSourceRef);

  return {
    ok: true,
    data: {
      program: d.program,
      party: d.party,
      riskClass: d.program === "JKK" ? (d.riskClass ?? "VERY_LOW") : null,
      rate: Number((d.ratePercent / 100).toFixed(5)),
      wageCap: d.wageCap !== undefined && d.wageCap !== null && d.wageCap > 0 ? d.wageCap : null,
      effectiveFromDate,
      effectiveToDate,
      effectiveFromStr: d.effectiveFrom,
      effectiveToStr,
      note: d.note?.trim() || null,
      sourceRef: cleanSourceRef,
      sourceUrl: cleanSourceUrl,
    },
  };
}

function serializeStatutoryRateAudit(r: {
  program: string;
  party: string;
  riskClass: string | null;
  rate: unknown;
  wageCap: unknown;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  note: string | null;
  sourceRef: string | null;
  sourceUrl?: string | null;
}) {
  return {
    program: r.program,
    party: r.party,
    riskClass: r.riskClass,
    rate: Number(r.rate),
    wageCap: r.wageCap !== null && r.wageCap !== undefined ? Number(r.wageCap) : null,
    effectiveFrom: r.effectiveFrom.toISOString().slice(0, 10),
    effectiveTo: r.effectiveTo ? r.effectiveTo.toISOString().slice(0, 10) : null,
    note: r.note,
    sourceRef: r.sourceRef,
    sourceUrl: r.sourceUrl ?? null,
  };
}

function revalidatePayrollRatePaths() {
  revalidatePath("/payroll");
  revalidatePath("/payroll/pengaturan");
  revalidatePath("/tata-kelola");
  revalidatePath("/karyawan/baru");
}

/**
 * Server Action: Menambahkan versi baru tarif / batas upah BPJS (StatutoryRate)
 */
export async function createStatutoryRateAction(
  input: z.infer<typeof createStatutoryRateSchema>,
) {
  try {
    const { session } = await assertPayrollPermission("hris.payroll.regulation:manage");
    const parsed = createStatutoryRateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data tarif tidak valid.",
      };
    }

    const normalized = normalizeStatutoryRateInput(parsed.data);
    if (!normalized.ok) {
      return { ok: false as const, error: normalized.error };
    }
    const d = normalized.data;
    const autoClosePrevious = parsed.data.autoClosePrevious ?? false;

    const duplicate = await prisma.statutoryRate.findFirst({
      where: {
        program: d.program,
        party: d.party,
        riskClass: d.riskClass,
        effectiveFrom: d.effectiveFromDate,
      },
      select: { id: true },
    });

    if (duplicate) {
      return {
        ok: false as const,
        error:
          "Versi tarif untuk program, pihak, kelas risiko, dan tanggal mulai yang sama sudah ada. Gunakan aksi Ubah jika ingin memperbarui.",
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      if (autoClosePrevious) {
        const previousOpen = await tx.statutoryRate.findMany({
          where: {
            program: d.program,
            party: d.party,
            riskClass: d.riskClass,
            effectiveTo: null,
            effectiveFrom: { lt: d.effectiveFromDate },
          },
          select: { id: true },
        });
        const closingDate = new Date(d.effectiveFromDate.getTime() - 86_400_000);
        for (const prev of previousOpen) {
          await tx.statutoryRate.update({
            where: { id: prev.id },
            data: { effectiveTo: closingDate },
          });
        }
      }

      return tx.statutoryRate.create({
        data: {
          program: d.program,
          party: d.party,
          riskClass: d.riskClass,
          rate: d.rate,
          wageCap: d.wageCap,
          effectiveFrom: d.effectiveFromDate,
          effectiveTo: d.effectiveToDate,
          note: d.note,
          sourceRef: d.sourceRef,
          sourceUrl: d.sourceUrl,
        },
      });
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "CREATE",
      entityType: "StatutoryRate",
      entityId: created.id,
      after: serializeStatutoryRateAudit(created),
    });

    revalidatePayrollRatePaths();

    return { ok: true as const, message: "Tarif BPJS baru berhasil ditambahkan." };
  } catch (err: unknown) {
    console.error("createStatutoryRateAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menambahkan tarif BPJS.",
    };
  }
}

/**
 * Server Action: Memperbarui data / menutup masa berlaku tarif BPJS (StatutoryRate)
 */
export async function updateStatutoryRateAction(
  input: z.infer<typeof updateStatutoryRateSchema>,
) {
  try {
    const { session } = await assertPayrollPermission("hris.payroll.regulation:manage");
    const parsed = updateStatutoryRateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data pembaruan tarif tidak valid.",
      };
    }

    const existing = await prisma.statutoryRate.findUnique({
      where: { id: parsed.data.id },
    });
    if (!existing) {
      return { ok: false as const, error: "Data tarif BPJS tidak ditemukan." };
    }

    const normalized = normalizeStatutoryRateInput(parsed.data);
    if (!normalized.ok) {
      return { ok: false as const, error: normalized.error };
    }
    const d = normalized.data;

    const duplicate = await prisma.statutoryRate.findFirst({
      where: {
        id: { not: existing.id },
        program: d.program,
        party: d.party,
        riskClass: d.riskClass,
        effectiveFrom: d.effectiveFromDate,
      },
      select: { id: true },
    });
    if (duplicate) {
      return {
        ok: false as const,
        error:
          "Sudah ada baris tarif lain dengan program, pihak, kelas risiko, dan tanggal mulai yang sama.",
      };
    }

    const updated = await prisma.statutoryRate.update({
      where: { id: existing.id },
      data: {
        program: d.program,
        party: d.party,
        riskClass: d.riskClass,
        rate: d.rate,
        wageCap: d.wageCap,
        effectiveFrom: d.effectiveFromDate,
        effectiveTo: d.effectiveToDate,
        note: d.note,
        sourceRef: d.sourceRef,
        sourceUrl: d.sourceUrl,
      },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "StatutoryRate",
      entityId: updated.id,
      before: serializeStatutoryRateAudit(existing),
      after: serializeStatutoryRateAudit(updated),
    });

    revalidatePayrollRatePaths();

    return { ok: true as const, message: "Tarif BPJS berhasil diperbarui." };
  } catch (err: unknown) {
    console.error("updateStatutoryRateAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui tarif BPJS.",
    };
  }
}

/**
 * Server Action: Menghapus baris tarif BPJS (StatutoryRate)
 */
export async function deleteStatutoryRateAction(id: string) {
  try {
    const { session } = await assertPayrollPermission("hris.payroll.regulation:manage");
    const idParsed = z.string().uuid("ID tarif BPJS tidak valid.").safeParse(id);
    if (!idParsed.success) {
      return {
        ok: false as const,
        error: idParsed.error.errors[0]?.message || "ID tarif tidak valid.",
      };
    }

    const existing = await prisma.statutoryRate.findUnique({
      where: { id: idParsed.data },
    });
    if (!existing) {
      return { ok: false as const, error: "Data tarif BPJS tidak ditemukan." };
    }

    await prisma.statutoryRate.delete({
      where: { id: existing.id },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "DELETE",
      entityType: "StatutoryRate",
      entityId: existing.id,
      before: serializeStatutoryRateAudit(existing),
    });

    revalidatePayrollRatePaths();

    return { ok: true as const, message: "Baris tarif BPJS berhasil dihapus." };
  } catch (err: unknown) {
    console.error("deleteStatutoryRateAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus tarif BPJS.",
    };
  }
}
