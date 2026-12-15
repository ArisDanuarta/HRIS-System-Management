"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import {
  encryptField,
  extractClientIp,
  normalizeHttpUrl,
  resolveStatutorySourceUrl,
} from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import { getPayrollDb } from "@/server/queries/payroll-settings.queries";
import {
  calculateEmployeePayslipPure,
  type MasterSalaryComponentInput,
  type StatutoryRateInput,
} from "../../lib/payroll/payslip-calculator-core";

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

  const ip = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || "unknown";

  return { session, authCtx, ip, userAgent };
}

/**
 * Server Action: Memperbarui Pengaturan Dokumen & Rekening Bank Penggajian PSPK
 */
export async function updatePayrollSettingsAction(
  input: PayrollSettingsInput,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.manage:all");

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
            subHeader: currentSetting.subHeader,
            addressLine: currentSetting.addressLine,
            borderStyle: currentSetting.borderStyle,
            disclaimerText: currentSetting.disclaimerText,
            senderBankName: currentSetting.senderBankName,
            senderAccountName: currentSetting.senderAccountName,
            payrollTransferNote: currentSetting.payrollTransferNote,
            jkkRiskClass: currentSetting.jkkRiskClass,
            showBankInfo: currentSetting.showBankInfo,
            hasCustomLogo: Boolean(currentSetting.logoKey),
            hasCustomBanner: Boolean(currentSetting.headerBannerKey),
          }
        : undefined,
      after: {
        institutionName: data.institutionName,
        subHeader: data.subHeader,
        addressLine: data.addressLine || null,
        borderStyle: data.borderStyle,
        disclaimerText: data.disclaimerText,
        senderBankName: data.senderBankName,
        senderAccountName: data.senderAccountName,
        payrollTransferNote: data.payrollTransferNote,
        jkkRiskClass: data.jkkRiskClass ?? "VERY_LOW",
        showBankInfo: data.showBankInfo ?? true,
        hasCustomLogo: Boolean(data.logoKey),
        hasCustomBanner: Boolean(data.headerBannerKey),
      },
      ip,
      userAgent,
    });

    revalidatePath("/tata-kelola");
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
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.manage:all");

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

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "PayrollBranding",
      entityId: target,
      after: { target, key, mimeType: file.type, size: file.size },
      ip,
      userAgent,
    });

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
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.manage:all");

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

      const beforeKey =
        target === "logo"
          ? current.logoKey
          : target === "banner"
            ? current.headerBannerKey
            : target === "signature"
              ? current.signatureKey
              : current.stampKey;

      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        app: "hris",
        action: "DELETE",
        entityType: "PayrollBranding",
        entityId: target,
        before: { target, key: beforeKey ?? null },
        after: { target, key: null },
        ip,
        userAgent,
      });

      revalidatePath("/tata-kelola");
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
  if (Number.isNaN(effectiveFromDate.getTime()) || effectiveFromDate.getUTCDate() !== 1) {
    return {
      ok: false,
      error: "Tanggal mulai berlaku (effectiveFrom) wajib menggunakan tanggal 1 setiap bulan.",
    };
  }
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
  revalidatePath("/tata-kelola");
  revalidatePath("/karyawan/baru");
}

async function findLastPeriodUsingStatutoryRate(rate: {
  id: string;
  program: string;
  party: string;
  riskClass: string | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}): Promise<{ year: number; month: number } | null> {
  if (!prisma.payslip?.findMany) {
    return null;
  }

  const payslips = await prisma.payslip.findMany({
    select: {
      snapshot: true,
      period: {
        select: {
          year: true,
          month: true,
        },
      },
    },
  });

  let latest: { year: number; month: number } | null = null;
  const rateStart = rate.effectiveFrom.getTime();
  const rateEnd = rate.effectiveTo ? rate.effectiveTo.getTime() : Number.POSITIVE_INFINITY;

  for (const slip of payslips) {
    const period = slip.period;
    if (!period) continue;

    const snap = (slip.snapshot as Record<string, unknown> | null) ?? null;
    const usedRates = Array.isArray(snap?.statutoryRatesUsed)
      ? (snap.statutoryRatesUsed as Array<{ id?: string | null }>)
      : null;

    let matched = false;
    if (usedRates) {
      matched = usedRates.some((u) => u.id === rate.id);
    } else {
      const meta = (snap?.calculationMeta as Record<string, unknown> | undefined) ?? undefined;
      if (meta?.appliesBpjs !== false) {
        const periodStart = Date.UTC(period.year, period.month - 1, 1);
        const periodEnd = Date.UTC(period.year, period.month, 0, 23, 59, 59, 999);
        const overlaps = rateStart <= periodEnd && periodStart <= rateEnd;
        if (overlaps) {
          matched =
            rate.program !== "JKK" ||
            !meta?.jkkRiskClass ||
            meta.jkkRiskClass === rate.riskClass;
        }
      }
    }

    if (matched) {
      if (
        !latest ||
        period.year > latest.year ||
        (period.year === latest.year && period.month > latest.month)
      ) {
        latest = { year: period.year, month: period.month };
      }
    }
  }

  return latest;
}

async function hasOverlappingStatutoryRate(params: {
  excludeId?: string;
  autoCloseIds?: Set<string>;
  program: "BPJS_KES" | "JKK" | "JKM" | "JHT" | "JP";
  party: "EMPLOYER" | "EMPLOYEE";
  riskClass: "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH" | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}): Promise<boolean> {
  const existingRows =
    (await prisma.statutoryRate.findMany({
      where: {
        program: params.program,
        party: params.party,
        riskClass: params.riskClass,
        ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
      },
      select: {
        id: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    })) ?? [];

  const newStart = params.effectiveFrom.getTime();
  const newEnd = params.effectiveTo ? params.effectiveTo.getTime() : Number.POSITIVE_INFINITY;

  for (const row of existingRows) {
    if (params.autoCloseIds?.has(row.id)) continue;
    const rowStart = row.effectiveFrom.getTime();
    const rowEnd = row.effectiveTo ? row.effectiveTo.getTime() : Number.POSITIVE_INFINITY;
    if (rowStart <= newEnd && newStart <= rowEnd) {
      return true;
    }
  }

  return false;
}

/**
 * Server Action: Menambahkan versi baru tarif / batas upah BPJS (StatutoryRate)
 */
export async function createStatutoryRateAction(
  input: z.infer<typeof createStatutoryRateSchema>,
) {
  try {
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.regulation:manage");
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

    const previousOpenRows = autoClosePrevious
      ? await prisma.statutoryRate.findMany({
          where: {
            program: d.program,
            party: d.party,
            riskClass: d.riskClass,
            effectiveTo: null,
            effectiveFrom: { lt: d.effectiveFromDate },
          },
          select: {
            id: true,
            program: true,
            party: true,
            riskClass: true,
            effectiveFrom: true,
            effectiveTo: true,
          },
        })
      : [];

    const closingDate = new Date(d.effectiveFromDate.getTime() - 86_400_000);
    for (const prev of previousOpenRows) {
      const lastUsed = await findLastPeriodUsingStatutoryRate(prev);
      if (lastUsed) {
        const lastPeriodStart = new Date(Date.UTC(lastUsed.year, lastUsed.month - 1, 1));
        if (closingDate < lastPeriodStart) {
          return {
            ok: false as const,
            error: `Penutupan otomatis tarif sebelumnya (${closingDate.toISOString().slice(0, 10)}) tidak boleh lebih awal dari periode terakhir pemakaian (${lastUsed.year}-${String(lastUsed.month).padStart(2, "0")}).`,
          };
        }
      }
    }

    const overlaps = await hasOverlappingStatutoryRate({
      autoCloseIds: new Set(previousOpenRows.map((p) => p.id)),
      program: d.program,
      party: d.party,
      riskClass: d.riskClass,
      effectiveFrom: d.effectiveFromDate,
      effectiveTo: d.effectiveToDate,
    });
    if (overlaps) {
      return {
        ok: false as const,
        error:
          "Rentang tanggal berlaku tarif tumpang tindih dengan versi tarif yang sudah ada.",
      };
    }

    await prisma.$transaction(async (tx) => {
      if (autoClosePrevious) {
        for (const prev of previousOpenRows) {
          await tx.statutoryRate.update({
            where: { id: prev.id },
            data: { effectiveTo: closingDate },
          });
        }
      }

      const row = await tx.statutoryRate.create({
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

      await writeAudit(
        {
          actorUserId: session.user.id,
          actorEmail: session.user.email,
          app: "hris",
          action: "CREATE",
          entityType: "StatutoryRate",
          entityId: row.id,
          after: serializeStatutoryRateAudit(row),
          ip,
          userAgent,
        },
        tx,
      );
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
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.regulation:manage");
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

    const usedInPeriod = await findLastPeriodUsingStatutoryRate(existing);
    if (usedInPeriod) {
      return {
        ok: false as const,
        error: `Tarif BPJS ini sudah digunakan pada slip gaji periode ${usedInPeriod.year}-${String(usedInPeriod.month).padStart(2, "0")} dan tidak dapat diubah. Tambahkan versi tarif baru dengan tanggal mulai berlaku berikutnya.`,
      };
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

    const overlaps = await hasOverlappingStatutoryRate({
      excludeId: existing.id,
      program: d.program,
      party: d.party,
      riskClass: d.riskClass,
      effectiveFrom: d.effectiveFromDate,
      effectiveTo: d.effectiveToDate,
    });
    if (overlaps) {
      return {
        ok: false as const,
        error:
          "Rentang tanggal berlaku tarif tumpang tindih dengan versi tarif lain yang sudah ada.",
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
      ip,
      userAgent,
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
    const { session, ip, userAgent } = await assertPayrollPermission("hris.payroll.regulation:manage");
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

    const usedInPeriod = await findLastPeriodUsingStatutoryRate(existing);
    if (usedInPeriod) {
      return {
        ok: false as const,
        error: `Tarif BPJS ini sudah digunakan pada slip gaji periode ${usedInPeriod.year}-${String(usedInPeriod.month).padStart(2, "0")} dan tidak dapat dihapus.`,
      };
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
      ip,
      userAgent,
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

export interface StatutoryImpactPreviewResult {
  targetYear: number;
  targetMonth: number;
  affectedEmployeesCount: number;
  totalEmployerDelta: number;
  totalEmployeeDelta: number;
  totalNetDelta: number;
  samples: Array<{
    employeeId: string;
    employeeNo: string;
    fullName: string;
    beforeEmployeeBpjs: number;
    afterEmployeeBpjs: number;
    beforeNet: number;
    afterNet: number;
  }>;
}

/**
 * Server Action: Pratinjau dampak perubahan tarif BPJS sebelum-sesudah terhadap gaji pegawai aktif
 */
export async function previewStatutoryRateImpactAction(
  input: z.infer<typeof createStatutoryRateSchema>,
): Promise<{ ok: true; data: StatutoryImpactPreviewResult } | { ok: false; error: string }> {
  try {
    await assertPayrollPermission("hris.payroll.regulation:manage");
    const parsed = createStatutoryRateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.errors[0]?.message || "Parameter pratinjau tarif tidak valid.",
      };
    }

    const normalized = normalizeStatutoryRateInput(parsed.data);
    if (!normalized.ok) {
      return { ok: false, error: normalized.error };
    }
    const d = normalized.data;

    const targetYear = d.effectiveFromDate.getUTCFullYear();
    const targetMonth = d.effectiveFromDate.getUTCMonth() + 1;
    const periodStart = new Date(Date.UTC(targetYear, targetMonth - 1, 1));
    const periodEnd = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

    const db = getPayrollDb();
    const [setting, existingRates, masterComponents, employees] = await Promise.all([
      db.payrollSetting.findFirst({ where: { isDefault: true } }),
      prisma.statutoryRate.findMany(),
      prisma.salaryComponent.findMany({ where: { isActive: true } }),
      prisma.employee.findMany({
        where: { status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
        include: {
          contracts: {
            where: { status: "ACTIVE" },
            orderBy: { startDate: "desc" },
            take: 1,
            include: { employmentTypeMaster: { select: { name: true, appliesBpjs: true } } },
          },
          salaryComponents: {
            where: {
              effectiveFrom: { lte: periodEnd },
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: periodStart } }],
            },
          },
        },
        orderBy: { fullName: "asc" },
      }),
    ]);

    const jkkRiskClass = (setting?.jkkRiskClass || "VERY_LOW") as
      | "VERY_LOW"
      | "LOW"
      | "MEDIUM"
      | "HIGH"
      | "VERY_HIGH";

    const beforeRates: StatutoryRateInput[] = existingRates.map((r) => ({
      id: r.id,
      program: r.program,
      party: r.party,
      riskClass: r.riskClass,
      rate: r.rate,
      wageCap: r.wageCap,
      effectiveFrom: r.effectiveFrom,
      effectiveTo: r.effectiveTo,
    }));

    const afterRates: StatutoryRateInput[] = [
      ...beforeRates.filter(
        (r) =>
          !(
            r.program === d.program &&
            r.party === d.party &&
            r.riskClass === d.riskClass &&
            r.effectiveFrom.getTime() === d.effectiveFromDate.getTime()
          ),
      ),
      {
        id: "preview-candidate",
        program: d.program,
        party: d.party,
        riskClass: d.riskClass,
        rate: d.rate,
        wageCap: d.wageCap,
        effectiveFrom: d.effectiveFromDate,
        effectiveTo: d.effectiveToDate,
      },
    ];

    const masterInputs: MasterSalaryComponentInput[] = masterComponents.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      type: c.type,
      calcType: c.calcType,
      defaultValue: c.defaultValue,
      category: c.category,
      taxTreatment: c.taxTreatment,
      inBpjsBase: c.inBpjsBase,
      isPinned: c.isPinned,
      slotCode: c.slotCode,
      sortOrder: c.sortOrder,
      isSystem: c.isSystem,
      isActive: c.isActive,
    }));

    let affectedEmployeesCount = 0;
    let totalEmployerDelta = 0;
    let totalEmployeeDelta = 0;
    let totalNetDelta = 0;
    const samples: StatutoryImpactPreviewResult["samples"] = [];

    for (const emp of employees) {
      const contract = emp.contracts[0];
      if (!contract) continue;
      const appliesBpjs = contract.employmentTypeMaster
        ? contract.employmentTypeMaster.appliesBpjs
        : contract.type !== "PART_TIME_PROJECT";
      if (!appliesBpjs) continue;

      const empInput = {
        id: emp.id,
        employeeNo: emp.employeeNo,
        fullName: emp.fullName,
        joinDate: emp.joinDate,
        endDate: emp.endDate,
        ptkpStatus: emp.ptkpStatus,
        taxMethod: emp.taxMethod,
        bankName: emp.bankName,
        bankAccountEnc: null,
        departmentName: "-",
        positionTitle: "-",
        gradeCode: null,
        gradeName: null,
        employmentTypeName: contract.employmentTypeMaster?.name || contract.type,
        appliesBpjs,
        wageType: contract.wageType,
        baseSalary: contract.baseSalary ? Number(contract.baseSalary) : 0,
        hourlyRate: contract.hourlyRate ? Number(contract.hourlyRate) : 0,
        totalHours: 0,
        salaryComponents: emp.salaryComponents.map((sc) => ({
          componentId: sc.componentId,
          valueType: sc.valueType,
          amount: sc.amount,
          effectiveFrom: sc.effectiveFrom,
          effectiveTo: sc.effectiveTo,
        })),
      };

      const beforeRes = calculateEmployeePayslipPure({
        year: targetYear,
        month: targetMonth,
        employee: empInput,
        masterComponents: masterInputs,
        statutoryRates: beforeRates,
        jkkRiskClass,
      });

      const afterRes = calculateEmployeePayslipPure({
        year: targetYear,
        month: targetMonth,
        employee: empInput,
        masterComponents: masterInputs,
        statutoryRates: afterRates,
        jkkRiskClass,
      });

      const sumByCodes = (lines: typeof beforeRes.lines, codes: string[]) =>
        lines
          .filter((l) => l.code && codes.includes(l.code))
          .reduce((s, l) => s + l.amount, 0);

      const erCodes = ["ER_KES_EARN", "ER_JKK_EARN", "ER_JKM_EARN", "ER_JHT_EARN", "ER_JP_EARN"];
      const eeCodes = ["EE_KES", "EE_JHT", "EE_JP"];

      const beforeEr = sumByCodes(beforeRes.lines, erCodes);
      const afterEr = sumByCodes(afterRes.lines, erCodes);
      const beforeEe = sumByCodes(beforeRes.lines, eeCodes);
      const afterEe = sumByCodes(afterRes.lines, eeCodes);

      if (beforeEr !== afterEr || beforeEe !== afterEe || beforeRes.netAmount !== afterRes.netAmount) {
        affectedEmployeesCount += 1;
        totalEmployerDelta += afterEr - beforeEr;
        totalEmployeeDelta += afterEe - beforeEe;
        totalNetDelta += afterRes.netAmount - beforeRes.netAmount;

        if (samples.length < 5) {
          samples.push({
            employeeId: emp.id,
            employeeNo: emp.employeeNo,
            fullName: emp.fullName,
            beforeEmployeeBpjs: beforeEe,
            afterEmployeeBpjs: afterEe,
            beforeNet: beforeRes.netAmount,
            afterNet: afterRes.netAmount,
          });
        }
      }
    }

    return {
      ok: true,
      data: {
        targetYear,
        targetMonth,
        affectedEmployeesCount,
        totalEmployerDelta,
        totalEmployeeDelta,
        totalNetDelta,
        samples,
      },
    };
  } catch (err: unknown) {
    console.error("previewStatutoryRateImpactAction error:", err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gagal menghitung pratinjau dampak tarif.",
    };
  }
}
