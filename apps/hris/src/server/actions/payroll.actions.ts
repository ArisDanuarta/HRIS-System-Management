"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma, writeAudit } from "@pspk/db";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan } from "@pspk/rbac";
import { getStorageProvider } from "@pspk/storage";
import { extractClientIp } from "@pspk/shared";
import {
  calculatePeriodPayroll,
  approvePeriodPayroll,
  publishPeriodPayroll,
  lockPeriodPayroll,
  revertPayrollPeriod,
  generatePayrollBankExport,
  updatePayslipTimesheet,
  updatePayslipWorkingDays,
  updatePayslipManualComponents,
} from "../services/payroll.service";
import { generatePayrollExcelExport } from "@/lib/payroll-export";

async function getActorInfo() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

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
 * Buat Periode Penggajian Baru
 */
export async function createPayrollPeriodAction(input: {
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  cutoffDate?: string;
}) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    if (input.month < 1 || input.month > 12) {
      return { ok: false as const, error: "Bulan tidak valid (1-12)." };
    }

    // Cek apakah periode dengan tahun, bulan, dan jenis ini sudah ada
    const existing = await prisma.payrollPeriod.findUnique({
      where: {
        year_month_kind: {
          year: input.year,
          month: input.month,
          kind: input.kind,
        },
      },
    });

    if (existing) {
      return {
        ok: false as const,
        error: `Periode penggajian ${input.kind} untuk bulan ${input.month}/${input.year} sudah terdaftar.`,
      };
    }

    const cutoff = input.cutoffDate ? new Date(input.cutoffDate) : null;

    const period = await prisma.$transaction(async (tx) => {
      const created = await tx.payrollPeriod.create({
        data: {
          year: input.year,
          month: input.month,
          kind: input.kind,
          cutoffDate: cutoff,
          status: "DRAFT",
        },
      });

      await writeAudit(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          app: "hris",
          action: "CREATE",
          entityType: "PayrollPeriod",
          entityId: created.id,
          after: {
            year: input.year,
            month: input.month,
            kind: input.kind,
            cutoffDate: input.cutoffDate,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return created;
    });

    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `Periode penggajian ${input.kind} ${input.month}/${input.year} berhasil dibuat.`,
      periodId: period.id,
    };
  } catch (err: unknown) {
    console.error("createPayrollPeriodAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal membuat periode penggajian.",
    };
  }
}

/**
 * Jalankan Kalkulasi Payroll Massal
 */
export async function calculatePayrollAction(input: {
  periodId: string;
  allowUnapprovedTimesheet?: boolean;
}) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const result = await calculatePeriodPayroll(input.periodId, {
      allowUnapprovedTimesheet: input.allowUnapprovedTimesheet,
    });

    // Audit Log
    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "CALCULATE",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      after: {
        totalProcessed: result.totalProcessed,
        totalGross: result.totalGross,
        totalDeduction: result.totalDeduction,
        totalNet: result.totalNet,
        skippedCount: result.skippedWithoutContract.length,
        skippedManualTaxCount: result.skippedManualTax.length,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/payroll");
    revalidatePath(`/payroll/${input.periodId}`);

    const manualTaxWarning =
      result.skippedManualTax.length > 0
        ? ` Peringatan: ${result.skippedManualTax.length} pegawai ditandai hitung manual (${result.skippedManualTax.join(", ")}).`
        : "";

    return {
      ok: true as const,
      message: `Kalkulasi payroll berhasil diproses untuk ${result.totalProcessed} pegawai. Total Netto: Rp ${result.totalNet.toLocaleString("id-ID")}.${manualTaxWarning}`,
      result,
    };
  } catch (err: unknown) {
    console.error("calculatePayrollAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghitung payroll.",
    };
  }
}

/**
 * Setujui Periode Payroll (APPROVE)
 */
export async function approvePayrollAction(input: { periodId: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    await approvePeriodPayroll(input.periodId);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "APPROVE",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/payroll");
    revalidatePath(`/payroll/${input.periodId}`);

    return {
      ok: true as const,
      message: "Periode penggajian berhasil disetujui (APPROVED).",
    };
  } catch (err: unknown) {
    console.error("approvePayrollAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyetujui payroll.",
    };
  }
}

/**
 * Publikasikan Slip Gaji ke Akun Karyawan (PUBLISH)
 */
export async function publishPayrollAction(input: { periodId: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    await publishPeriodPayroll(input.periodId);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "PUBLISH",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    // Kirim notifikasi slip gaji terbit ke seluruh pegawai penerima slip
    try {
      const payslips = await prisma.payslip.findMany({
        where: { periodId: input.periodId },
        include: { employee: { select: { userId: true } } },
      });

      const userIds = [
        ...new Set(payslips.map((p) => p.employee.userId).filter(Boolean)),
      ] as string[];

      if (userIds.length > 0) {
        await prisma.notification.createMany({
          data: userIds.map((userId) => ({
            userId,
            title: "Slip Gaji Telah Terbit",
            message: "Slip gaji resmi Anda telah diterbitkan dan dapat dilihat di portal.",
            type: "SUCCESS",
            category: "PAYROLL",
            link: "/slip-gaji",
            isRead: false,
          })),
        });
      }
    } catch (notifErr) {
      console.error("Gagal mengirim notifikasi publish payroll:", notifErr);
    }

    revalidatePath("/payroll");
    revalidatePath(`/payroll/${input.periodId}`);

    return {
      ok: true as const,
      message: "Slip gaji resmi berhasil dipublikasikan ke portal masing-masing pegawai.",
    };
  } catch (err: unknown) {
    console.error("publishPayrollAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mempublikasikan slip gaji.",
    };
  }
}

/**
 * Kunci Periode Payroll Permanen (LOCK)
 */
export async function lockPayrollAction(input: { periodId: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    await lockPeriodPayroll(input.periodId);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "LOCK",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/payroll");
    revalidatePath(`/payroll/${input.periodId}`);

    return {
      ok: true as const,
      message: "Periode penggajian telah dikunci permanen (LOCKED).",
    };
  } catch (err: unknown) {
    console.error("lockPayrollAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengunci periode penggajian.",
    };
  }
}

/**
 * Kembalikan Status Periode Payroll ke Draf Awal (REVERT TO DRAFT)
 */
export async function revertPayrollAction(input: { periodId: string; reason: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const result = await revertPayrollPeriod(input.periodId, input.reason);

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "UPDATE",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      before: { status: result.previousStatus },
      after: { status: "DRAFT", reason: result.reason },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/payroll");
    revalidatePath(`/payroll/${input.periodId}`);

    return {
      ok: true as const,
      message: "Periode penggajian berhasil dikembalikan ke status Draf Awal.",
    };
  } catch (err: unknown) {
    console.error("revertPayrollAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengembalikan status periode penggajian.",
    };
  }
}

const salaryComponentSchema = z.object({
  id: z.string().min(1).optional(),
  code: z
    .string()
    .trim()
    .min(2, "Kode komponen minimal 2 karakter")
    .max(50, "Kode komponen maksimal 50 karakter"),
  name: z
    .string()
    .trim()
    .min(2, "Nama komponen minimal 2 karakter")
    .max(120, "Nama komponen maksimal 120 karakter"),
  type: z.enum(["EARNING", "DEDUCTION"]),
  calcType: z.enum(["FIXED", "PERCENT_OF_BASE", "MANUAL", "DAILY_ATTENDANCE"]),
  defaultValue: z.number().min(0, "Nilai default tidak boleh negatif").optional(),
  category: z
    .enum([
      "BASE",
      "ALLOWANCE_FIXED",
      "ALLOWANCE_NONFIXED",
      "EMPLOYER_BENEFIT",
      "EMPLOYEE_CONTRIBUTION",
      "TAX",
      "OTHER",
    ])
    .optional(),
  taxTreatment: z
    .enum(["TAXABLE_CASH", "TAXABLE_NATURA", "NON_TAXABLE", "PENSION_DEDUCTION"])
    .optional(),
  inBpjsBase: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  isActive: z.boolean(),
});

/**
 * Buat atau Ubah Master Komponen Gaji
 */
export async function createOrUpdateSalaryComponentAction(
  input: z.infer<typeof salaryComponentSchema>,
) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const parsed = salaryComponentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data komponen gaji tidak valid.",
      };
    }

    const d = parsed.data;
    const cleanCode = d.code.trim().toUpperCase();
    const category = d.category ?? "OTHER";
    const taxTreatment = d.taxTreatment ?? "TAXABLE_CASH";
    const inBpjsBase =
      d.inBpjsBase !== undefined ? d.inBpjsBase : category === "ALLOWANCE_FIXED";
    const sortOrder = d.sortOrder ?? 100;

    if (!d.id) {
      // Create new
      const existing = await prisma.salaryComponent.findUnique({
        where: { code: cleanCode },
      });

      if (existing) {
        return {
          ok: false as const,
          error: `Komponen dengan kode '${cleanCode}' sudah ada.`,
        };
      }

      const created = await prisma.salaryComponent.create({
        data: {
          code: cleanCode,
          name: d.name.trim(),
          type: d.type,
          calcType: d.calcType,
          defaultValue: d.defaultValue ?? 0,
          category,
          taxTreatment,
          inBpjsBase,
          sortOrder,
          isActive: d.isActive,
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "CREATE",
        entityType: "SalaryComponent",
        entityId: created.id,
        after: {
          code: created.code,
          name: created.name,
          type: created.type,
          calcType: created.calcType,
          defaultValue: Number(created.defaultValue ?? 0),
          category: created.category,
          taxTreatment: created.taxTreatment,
          inBpjsBase: created.inBpjsBase,
          sortOrder: created.sortOrder,
          isActive: created.isActive,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      revalidatePath("/tata-kelola");
      revalidatePath("/tata-kelola/payroll");

      return {
        ok: true as const,
        message: `Komponen gaji '${created.name}' berhasil ditambahkan.`,
      };
    } else {
      // Update existing
      const beforeComp = await prisma.salaryComponent.findUnique({
        where: { id: d.id },
      });
      if (!beforeComp) {
        return {
          ok: false as const,
          error: "Komponen gaji tidak ditemukan.",
        };
      }

      const updated = await prisma.salaryComponent.update({
        where: { id: d.id },
        data: {
          name: d.name.trim(),
          type: d.type,
          calcType: d.calcType,
          defaultValue: d.defaultValue ?? 0,
          category,
          taxTreatment,
          inBpjsBase,
          sortOrder,
          isActive: d.isActive,
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "SalaryComponent",
        entityId: updated.id,
        before: {
          code: beforeComp.code,
          name: beforeComp.name,
          type: beforeComp.type,
          calcType: beforeComp.calcType,
          defaultValue: Number(beforeComp.defaultValue ?? 0),
          category: beforeComp.category,
          taxTreatment: beforeComp.taxTreatment,
          inBpjsBase: beforeComp.inBpjsBase,
          sortOrder: beforeComp.sortOrder,
          isActive: beforeComp.isActive,
        },
        after: {
          code: updated.code,
          name: updated.name,
          type: updated.type,
          calcType: updated.calcType,
          defaultValue: Number(updated.defaultValue ?? 0),
          category: updated.category,
          taxTreatment: updated.taxTreatment,
          inBpjsBase: updated.inBpjsBase,
          sortOrder: updated.sortOrder,
          isActive: updated.isActive,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      revalidatePath("/tata-kelola");
      revalidatePath("/tata-kelola/payroll");

      return {
        ok: true as const,
        message: `Komponen gaji '${updated.name}' berhasil diperbarui.`,
      };
    }
  } catch (err: unknown) {
    console.error("createOrUpdateSalaryComponentAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyimpan komponen gaji.",
    };
  }
}

/**
 * Hapus Komponen Gaji (Safe Delete)
 */
export async function deleteSalaryComponentAction(id: string) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    if (!id || typeof id !== "string") {
      return {
        ok: false as const,
        error: "ID komponen gaji tidak valid.",
      };
    }

    const component = await prisma.salaryComponent.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            payslipLines: true,
            employeeComponents: true,
          },
        },
      },
    });

    if (!component) {
      return {
        ok: false as const,
        error: "Komponen gaji tidak ditemukan.",
      };
    }

    if (component.isSystem) {
      return {
        ok: false as const,
        error: `Komponen sistem '${component.name}' tidak boleh dihapus karena dikelola otomatis oleh aturan payroll.`,
      };
    }

    // Safety Check 1: Riwayat Slip Gaji Historis
    if (component._count.payslipLines > 0) {
      return {
        ok: false as const,
        error: `Komponen '${component.name}' tidak dapat dihapus permanen karena sudah tercatat dalam ${component._count.payslipLines} rincian riwayat slip gaji pegawai. Silakan ubah statusnya menjadi 'Nonaktif' melalui tombol Ubah agar data keuangan masa lalu tetap terjaga.`,
      };
    }

    // Safety Check 2: Sedang ditugaskan ke data karyawan aktif
    if (component._count.employeeComponents > 0) {
      return {
        ok: false as const,
        error: `Komponen '${component.name}' masih terhubung dengan ${component._count.employeeComponents} data penugasan karyawan. Lepaskan penugasan komponen pada data karyawan terlebih dahulu, atau ubah status komponen menjadi 'Nonaktif'.`,
      };
    }

    // Aman dihapus permanen
    await prisma.salaryComponent.delete({
      where: { id },
    });

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "DELETE",
      entityType: "SalaryComponent",
      entityId: id,
      before: { code: component.code, name: component.name, type: component.type },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/tata-kelola/payroll");

    return {
      ok: true as const,
      message: `Komponen gaji '${component.name}' (${component.code}) berhasil dihapus permanen.`,
    };
  } catch (err: unknown) {
    console.error("deleteSalaryComponentAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus komponen gaji.",
    };
  }
}

/**
 * Ekspor Rekap Transfer Bank Payroll (CSV)
 */
export async function exportPayrollBankCsvAction(input: { periodId: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.read:all");

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: input.periodId },
      select: { status: true },
    });

    if (!period) {
      return {
        ok: false as const,
        error: "Periode penggajian tidak ditemukan.",
      };
    }

    if (period.status === "DRAFT") {
      return {
        ok: false as const,
        error:
          "Periode berstatus Draf belum dapat diekspor. Silakan lakukan kalkulasi payroll terlebih dahulu.",
      };
    }

    const { filename, csvContent } = await generatePayrollBankExport(input.periodId);

    // Audit log ekspor data sensitif
    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "EXPORT",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      after: { filename, format: "csv", exportType: "bank_disbursement" },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return {
      ok: true as const,
      filename,
      csvContent,
    };
  } catch (err: unknown) {
    console.error("exportPayrollBankCsvAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengekspor rekap perbankan.",
    };
  }
}

/**
 * Ekspor Rekap Penggajian Resmi & Rekap Transfer Bank PSPK (Excel .xlsx)
 */
export async function exportPayrollExcelAction(input: { periodId: string }) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.read:all");

    const period = await prisma.payrollPeriod.findUnique({
      where: { id: input.periodId },
      select: { status: true },
    });

    if (!period) {
      return {
        ok: false as const,
        error: "Periode penggajian tidak ditemukan.",
      };
    }

    if (period.status === "DRAFT") {
      return {
        ok: false as const,
        error:
          "Periode berstatus Draf belum dapat diekspor. Silakan lakukan kalkulasi payroll terlebih dahulu.",
      };
    }

    const { filename, base64 } = await generatePayrollExcelExport(input.periodId);

    // Audit log ekspor data penggajian format Excel
    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "EXPORT",
      entityType: "PayrollPeriod",
      entityId: input.periodId,
      after: { filename, format: "xlsx" },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return {
      ok: true as const,
      filename,
      base64,
    };
  } catch (err: unknown) {
    console.error("exportPayrollExcelAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengekspor rekap penggajian Excel.",
    };
  }
}

/**
 * Update Timesheet Jam Kerja Pegawai & Unggah Bukti Timesheet (PDF/XLSX)
 */
export async function updatePayslipTimesheetAction(formData: FormData) {
  try {
    const actor = await getActorInfo();

    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const payslipId = formData.get("payslipId") as string;
    const totalHoursRaw = formData.get("totalHours") as string;
    const hourlyRateRaw = formData.get("hourlyRate") as string | null;
    const hoursAdjustmentNoteRaw = formData.get("hoursAdjustmentNote") as string | null;
    const resetToTimesheet = formData.get("resetToTimesheet") === "true";

    if (!payslipId || (!resetToTimesheet && !totalHoursRaw)) {
      return { ok: false as const, error: "ID slip dan total jam kerja wajib diisi." };
    }

    const totalHours = resetToTimesheet ? 0 : Number(totalHoursRaw);
    if (isNaN(totalHours) || totalHours < 0) {
      return { ok: false as const, error: "Total jam kerja harus berupa angka valid (>= 0)." };
    }

    const hourlyRate =
      hourlyRateRaw && !isNaN(Number(hourlyRateRaw)) ? Number(hourlyRateRaw) : undefined;

    let timesheetKey: string | null | undefined = undefined;
    const file = formData.get("timesheetFile") as File | null;

    if (file && file.size > 0) {
      const allowedExtensions = [".pdf", ".xlsx", ".xls", ".csv"];
      const fileNameLower = file.name.toLowerCase();
      const isAllowed = allowedExtensions.some((ext) => fileNameLower.endsWith(ext));

      if (!isAllowed) {
        return {
          ok: false as const,
          error: "Berkas lampiran timesheet harus berformat PDF, Excel (.xlsx/.xls), atau CSV.",
        };
      }

      if (file.size > 15 * 1024 * 1024) {
        return { ok: false as const, error: "Ukuran berkas lampiran timesheet maksimal 15 MB." };
      }

      let contentType = file.type || "application/octet-stream";
      if (fileNameLower.endsWith(".pdf")) contentType = "application/pdf";
      else if (fileNameLower.endsWith(".xlsx"))
        contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      else if (fileNameLower.endsWith(".xls")) contentType = "application/vnd.ms-excel";
      else if (fileNameLower.endsWith(".csv")) contentType = "text/csv";

      const safeFileName = file.name.replace(/[^a-zA-Z0-9.-]/g, "_");
      const storageKey = `timesheets/${payslipId}_${Date.now()}_${safeFileName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const storage = getStorageProvider();
      await storage.put(storageKey, buffer, { contentType });
      timesheetKey = storageKey;
    }

    const updated = await updatePayslipTimesheet({
      payslipId,
      totalHours,
      hourlyRate,
      timesheetKey,
      hoursAdjustmentNote: hoursAdjustmentNoteRaw,
      resetToTimesheet,
      actorEmployeeId: actor.authCtx.employeeId,
      actor: {
        userId: actor.userId,
        email: actor.email,
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
    });

    revalidatePath(`/payroll/${updated.periodId}`);
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `Timesheet berhasil diperbarui. Total upah jam kerja terhitung: Rp ${Number(updated.grossAmount).toLocaleString("id-ID")}`,
    };
  } catch (err: unknown) {
    console.error("updatePayslipTimesheetAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui data timesheet pegawai.",
    };
  }
}

const matrixItemSchema = z.object({
  employeeId: z.string().min(1, "ID pegawai wajib diisi"),
  componentId: z.string().min(1, "ID komponen wajib diisi"),
  mode: z.enum(["OVERRIDE", "RESET_TO_TEMPLATE"]),
  valueType: z.enum(["AMOUNT", "PERCENT"]).default("AMOUNT"),
  amount: z.number().min(0, "Nominal penyesuaian tidak boleh negatif").default(0),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal mulai YYYY-MM-DD").optional(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal berakhir YYYY-MM-DD").nullable().optional(),
  note: z.string().max(250).nullable().optional(),
});

const batchMatrixSchema = z.object({
  items: z.array(matrixItemSchema).min(1, "Minimal 1 perubahan komponen").max(200),
});

/**
 * Penyesuaian Massal / Tunggal Matriks Komponen Gaji Pegawai (Override vs Ikuti Template)
 */
export async function batchUpsertEmployeeSalaryMatrixAction(
  input: z.infer<typeof batchMatrixSchema>,
) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const parsed = batchMatrixSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data penyesuaian matriks tidak valid.",
      };
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const defaultStart = new Date(`${todayStr.slice(0, 7)}-01T00:00:00.000Z`);

    await prisma.$transaction(async (tx) => {
      for (const item of parsed.data.items) {
        if (item.mode === "RESET_TO_TEMPLATE") {
          const existingRows = await tx.employeeSalaryComponent.findMany({
            where: {
              employeeId: item.employeeId,
              componentId: item.componentId,
            },
          });
          for (const existing of existingRows) {
            await tx.employeeSalaryComponent.delete({ where: { id: existing.id } });
            await writeAudit(
              {
                actorUserId: actor.userId,
                actorEmail: actor.email,
                app: "hris",
                action: "DELETE",
                entityType: "EmployeeSalaryComponent",
                entityId: existing.id,
                before: {
                  employeeId: existing.employeeId,
                  componentId: existing.componentId,
                  valueType: existing.valueType,
                  amount: Number(existing.amount),
                },
                ip: actor.ip,
                userAgent: actor.userAgent,
              },
              tx,
            );
          }
          continue;
        }

        const existing = await tx.employeeSalaryComponent.findFirst({
          where: {
            employeeId: item.employeeId,
            componentId: item.componentId,
          },
          orderBy: { effectiveFrom: "desc" },
        });

        const effFrom = item.effectiveFrom
          ? new Date(`${item.effectiveFrom}T00:00:00.000Z`)
          : defaultStart;
        const effTo = item.effectiveTo
          ? new Date(`${item.effectiveTo}T00:00:00.000Z`)
          : null;

        if (existing) {
          const updated = await tx.employeeSalaryComponent.update({
            where: { id: existing.id },
            data: {
              valueType: item.valueType,
              amount: item.amount,
              effectiveFrom: effFrom,
              effectiveTo: effTo,
              note: item.note?.trim() || null,
            },
          });

          await writeAudit(
            {
              actorUserId: actor.userId,
              actorEmail: actor.email,
              app: "hris",
              action: "UPDATE",
              entityType: "EmployeeSalaryComponent",
              entityId: updated.id,
              before: {
                employeeId: existing.employeeId,
                componentId: existing.componentId,
                valueType: existing.valueType,
                amount: Number(existing.amount),
              },
              after: {
                employeeId: updated.employeeId,
                componentId: updated.componentId,
                valueType: updated.valueType,
                amount: Number(updated.amount),
              },
              ip: actor.ip,
              userAgent: actor.userAgent,
            },
            tx,
          );
        } else {
          const created = await tx.employeeSalaryComponent.create({
            data: {
              employeeId: item.employeeId,
              componentId: item.componentId,
              valueType: item.valueType,
              amount: item.amount,
              effectiveFrom: effFrom,
              effectiveTo: effTo,
              note: item.note?.trim() || null,
            },
          });

          await writeAudit(
            {
              actorUserId: actor.userId,
              actorEmail: actor.email,
              app: "hris",
              action: "CREATE",
              entityType: "EmployeeSalaryComponent",
              entityId: created.id,
              after: {
                employeeId: created.employeeId,
                componentId: created.componentId,
                valueType: created.valueType,
                amount: Number(created.amount),
              },
              ip: actor.ip,
              userAgent: actor.userAgent,
            },
            tx,
          );
        }
      }
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/tata-kelola/payroll");
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `${parsed.data.items.length} penyesuaian komponen gaji pegawai berhasil disimpan.`,
    };
  } catch (err: unknown) {
    console.error("batchUpsertEmployeeSalaryMatrixAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyimpan penyesuaian matriks gaji.",
    };
  }
}

const updateWorkingDaysSchema = z.object({
  payslipId: z.string().min(1),
  effectiveWorkingDays: z.number().int().min(0).max(31),
  note: z.string().max(250).optional(),
});

/**
 * Koreksi manual jumlah hari hadir efektif pada slip gaji (untuk komponen DAILY_ATTENDANCE / ALW_DAILY)
 */
export async function updatePayslipWorkingDaysAction(
  input: z.infer<typeof updateWorkingDaysSchema>,
) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const parsed = updateWorkingDaysSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Input hari hadir efektif tidak valid.",
      };
    }

    const updated = await updatePayslipWorkingDays({
      payslipId: parsed.data.payslipId,
      effectiveWorkingDays: parsed.data.effectiveWorkingDays,
      note: parsed.data.note,
      actor: {
        userId: actor.userId,
        email: actor.email,
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
    });

    revalidatePath(`/payroll/${updated.periodId}`);
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `Hari hadir efektif diperbarui menjadi ${parsed.data.effectiveWorkingDays} hari. THP baru: Rp ${Number(updated.netAmount).toLocaleString("id-ID")}`,
    };
  } catch (err: unknown) {
    console.error("updatePayslipWorkingDaysAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui hari hadir efektif.",
    };
  }
}

const updateManualComponentsSchema = z.object({
  payslipId: z.string().min(1),
  amounts: z.record(z.string().min(1), z.number().min(0)),
});

/**
 * Input / ubah nominal komponen manual per periode (mis. ALW_COMPENSATION, ALW_BUSINESS_TRIP) pada slip gaji
 */
export async function updatePayslipManualComponentsAction(
  input: z.infer<typeof updateManualComponentsSchema>,
) {
  try {
    const actor = await getActorInfo();
    assertCan(actor.authCtx, "hris.payroll.manage:all");

    const parsed = updateManualComponentsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Input komponen manual tidak valid.",
      };
    }

    const updated = await updatePayslipManualComponents({
      payslipId: parsed.data.payslipId,
      amounts: parsed.data.amounts,
      actor: {
        userId: actor.userId,
        email: actor.email,
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
    });

    revalidatePath(`/payroll/${updated.periodId}`);
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `Komponen manual periode berhasil diperbarui. THP baru: Rp ${Number(updated.netAmount).toLocaleString("id-ID")}`,
    };
  } catch (err: unknown) {
    console.error("updatePayslipManualComponentsAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui komponen manual slip gaji.",
    };
  }
}
