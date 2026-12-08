"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";

async function assertPermission(permission: "hris.org.manage:all" | "hris.payroll.manage:all") {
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
  return session;
}

const gradeSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(1, "Kode grade wajib diisi").max(20, "Kode maksimal 20 karakter"),
  name: z.string().trim().min(2, "Nama grade minimal 2 karakter").max(100),
  level: z.number().int().min(0).default(0),
  salaryMin: z.number().min(0).optional().nullable(),
  salaryMid: z.number().min(0).optional().nullable(),
  salaryMax: z.number().min(0).optional().nullable(),
  description: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

export async function createOrUpdateGradeAction(input: z.infer<typeof gradeSchema>) {
  try {
    const session = await assertPermission("hris.org.manage:all");
    const parsed = gradeSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data grade tidak valid.",
      };
    }

    const d = parsed.data;
    const cleanCode = d.code.toUpperCase();

    if (!d.id) {
      const existing = await prisma.grade.findUnique({ where: { code: cleanCode } });
      if (existing) {
        return { ok: false as const, error: `Grade dengan kode '${cleanCode}' sudah ada.` };
      }

      const created = await prisma.grade.create({
        data: {
          code: cleanCode,
          name: d.name,
          level: d.level,
          salaryMin: d.salaryMin ?? null,
          salaryMid: d.salaryMid ?? null,
          salaryMax: d.salaryMax ?? null,
          description: d.description?.trim() || null,
          isActive: d.isActive,
        },
      });

      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        app: "hris",
        action: "CREATE",
        entityType: "Grade",
        entityId: created.id,
        after: { code: created.code, name: created.name, level: created.level },
      });

      revalidatePath("/tata-kelola");
      revalidatePath("/karyawan");
      return { ok: true as const, message: `Grade '${created.name}' berhasil ditambahkan.` };
    } else {
      const updated = await prisma.grade.update({
        where: { id: d.id },
        data: {
          name: d.name,
          level: d.level,
          salaryMin: d.salaryMin ?? null,
          salaryMid: d.salaryMid ?? null,
          salaryMax: d.salaryMax ?? null,
          description: d.description?.trim() || null,
          isActive: d.isActive,
        },
      });

      await writeAudit({
        actorUserId: session.user.id,
        actorEmail: session.user.email,
        app: "hris",
        action: "UPDATE",
        entityType: "Grade",
        entityId: updated.id,
        after: { name: updated.name, level: updated.level, isActive: updated.isActive },
      });

      revalidatePath("/tata-kelola");
      revalidatePath("/karyawan");
      return { ok: true as const, message: `Grade '${updated.name}' berhasil diperbarui.` };
    }
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyimpan data grade.",
    };
  }
}

export async function deleteGradeAction(id: string) {
  try {
    const session = await assertPermission("hris.org.manage:all");
    const grade = await prisma.grade.findUnique({
      where: { id },
      include: { _count: { select: { positions: true, employees: true } } },
    });
    if (!grade) {
      return { ok: false as const, error: "Data grade tidak ditemukan." };
    }
    if (grade._count.positions > 0 || grade._count.employees > 0) {
      return {
        ok: false as const,
        error: `Grade '${grade.name}' masih dipakai oleh ${grade._count.positions} jabatan dan ${grade._count.employees} pegawai. Nonaktifkan saja bila tidak lagi digunakan.`,
      };
    }

    await prisma.grade.delete({ where: { id } });
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "DELETE",
      entityType: "Grade",
      entityId: id,
      before: { code: grade.code, name: grade.name },
    });

    revalidatePath("/tata-kelola");
    return { ok: true as const, message: `Grade '${grade.name}' berhasil dihapus.` };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus grade.",
    };
  }
}

const assignEmpComponentSchema = z.object({
  employeeId: z.string().min(1),
  componentId: z.string().min(1),
  valueType: z.enum(["AMOUNT", "PERCENT"]).default("AMOUNT"),
  amount: z.number().min(0, "Nominal tidak boleh negatif"),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  note: z.string().optional().nullable(),
});

export async function upsertEmployeeSalaryComponentAction(
  input: z.infer<typeof assignEmpComponentSchema>,
) {
  try {
    const session = await assertPermission("hris.payroll.manage:all");
    const parsed = assignEmpComponentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data komponen pegawai tidak valid.",
      };
    }

    const d = parsed.data;
    const created = await prisma.employeeSalaryComponent.create({
      data: {
        employeeId: d.employeeId,
        componentId: d.componentId,
        valueType: d.valueType,
        amount: d.amount,
        effectiveFrom: new Date(`${d.effectiveFrom}T00:00:00.000Z`),
        effectiveTo: d.effectiveTo ? new Date(`${d.effectiveTo}T00:00:00.000Z`) : null,
        note: d.note?.trim() || null,
      },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "CREATE",
      entityType: "EmployeeSalaryComponent",
      entityId: created.id,
      after: {
        employeeId: d.employeeId,
        componentId: d.componentId,
        valueType: d.valueType,
        amount: d.amount,
        effectiveFrom: d.effectiveFrom,
        effectiveTo: d.effectiveTo ?? null,
      },
    });

    revalidatePath(`/karyawan/${d.employeeId}`);
    revalidatePath("/payroll");
    return { ok: true as const, message: "Komponen gaji pegawai berhasil disimpan." };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyimpan komponen gaji pegawai.",
    };
  }
}

export async function deleteEmployeeSalaryComponentAction(id: string, employeeId: string) {
  try {
    const session = await assertPermission("hris.payroll.manage:all");
    const existing = await prisma.employeeSalaryComponent.findUnique({ where: { id } });
    await prisma.employeeSalaryComponent.delete({ where: { id } });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "DELETE",
      entityType: "EmployeeSalaryComponent",
      entityId: id,
      before: existing
        ? {
            employeeId: existing.employeeId,
            componentId: existing.componentId,
            valueType: existing.valueType,
            amount: Number(existing.amount),
            effectiveFrom: existing.effectiveFrom.toISOString().slice(0, 10),
            effectiveTo: existing.effectiveTo ? existing.effectiveTo.toISOString().slice(0, 10) : null,
          }
        : undefined,
    });

    revalidatePath(`/karyawan/${employeeId}`);
    revalidatePath("/payroll");
    return { ok: true as const, message: "Komponen gaji pegawai berhasil dihapus." };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus komponen gaji pegawai.",
    };
  }
}

export async function updateEmployeeGradeOverrideAction(
  employeeId: string,
  gradeOverrideId: string | null,
) {
  try {
    const session = await assertPermission("hris.payroll.manage:all");
    const existing = await prisma.employee.findUnique({
      where: { id: employeeId },
      select: { gradeOverrideId: true },
    });
    await prisma.employee.update({
      where: { id: employeeId },
      data: { gradeOverrideId: gradeOverrideId || null },
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "Employee",
      entityId: employeeId,
      before: { gradeOverrideId: existing?.gradeOverrideId ?? null },
      after: { gradeOverrideId: gradeOverrideId || null },
    });

    revalidatePath(`/karyawan/${employeeId}`);
    revalidatePath("/karyawan");
    return { ok: true as const, message: "Override grade pegawai berhasil diperbarui." };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui grade pegawai.",
    };
  }
}

const gradeAllowanceDefaultsSchema = z.object({
  gradeId: z.string().min(1, "ID grade wajib diisi"),
  items: z.array(
    z.object({
      salaryComponentId: z.string().min(1, "Komponen wajib dipilih"),
      valueType: z.enum(["AMOUNT", "PERCENT"]).default("AMOUNT"),
      defaultAmount: z.number().min(0, "Nominal bawaan tidak boleh negatif"),
    }),
  ),
});

export async function upsertGradeAllowanceDefaultsAction(
  input: z.infer<typeof gradeAllowanceDefaultsSchema>,
) {
  try {
    const session = await assertPermission("hris.org.manage:all");
    const parsed = gradeAllowanceDefaultsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data default tunjangan grade tidak valid.",
      };
    }

    const { gradeId, items } = parsed.data;
    const beforeDefaults = await prisma.gradeAllowanceDefault.findMany({
      where: { gradeId },
      select: { salaryComponentId: true, valueType: true, defaultAmount: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.gradeAllowanceDefault.deleteMany({ where: { gradeId } });
      if (items.length > 0) {
        await tx.gradeAllowanceDefault.createMany({
          data: items.map((item) => ({
            gradeId,
            salaryComponentId: item.salaryComponentId,
            valueType: item.valueType,
            defaultAmount: item.defaultAmount,
          })),
        });
      }
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "UPDATE",
      entityType: "GradeAllowanceDefault",
      entityId: gradeId,
      before: {
        items: beforeDefaults.map((b) => ({
          salaryComponentId: b.salaryComponentId,
          valueType: b.valueType,
          defaultAmount: Number(b.defaultAmount),
        })),
      },
      after: { items },
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/tata-kelola/payroll");
    revalidatePath("/karyawan/baru");
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: "Nilai bawaan tunjangan per grade berhasil disimpan.",
    };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Gagal menyimpan nilai bawaan tunjangan grade.",
    };
  }
}

const batchGradeSalaryTemplateSchema = z.object({
  items: z
    .array(
      z.object({
        gradeId: z.string().min(1, "ID grade wajib diisi"),
        salaryComponentId: z.string().min(1, "Komponen gaji wajib dipilih"),
        valueType: z.enum(["AMOUNT", "PERCENT"]).default("AMOUNT"),
        defaultAmount: z.number().min(0, "Nominal tidak boleh negatif").nullable(),
      }),
    )
    .min(1, "Minimal satu sel template harus dikirim"),
});

/**
 * Menyimpan perubahan matriks Template Paket Gaji per Grade (Komponen × P1..P5) secara batch.
 */
export async function batchUpsertGradeSalaryTemplateAction(
  input: z.infer<typeof batchGradeSalaryTemplateSchema>,
) {
  try {
    const session = await assertPermission("hris.payroll.manage:all");
    const parsed = batchGradeSalaryTemplateSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false as const,
        error: parsed.error.errors[0]?.message || "Data matriks template grade tidak valid.",
      };
    }

    const gradeIds = Array.from(new Set(parsed.data.items.map((i) => i.gradeId)));
    const componentIds = Array.from(new Set(parsed.data.items.map((i) => i.salaryComponentId)));

    const beforeDefaults = await prisma.gradeAllowanceDefault.findMany({
      where: {
        gradeId: { in: gradeIds },
        salaryComponentId: { in: componentIds },
      },
      select: {
        gradeId: true,
        salaryComponentId: true,
        valueType: true,
        defaultAmount: true,
      },
    });

    await prisma.$transaction(async (tx) => {
      for (const item of parsed.data.items) {
        if (item.defaultAmount === null) {
          await tx.gradeAllowanceDefault.deleteMany({
            where: {
              gradeId: item.gradeId,
              salaryComponentId: item.salaryComponentId,
            },
          });
        } else {
          await tx.gradeAllowanceDefault.upsert({
            where: {
              gradeId_salaryComponentId: {
                gradeId: item.gradeId,
                salaryComponentId: item.salaryComponentId,
              },
            },
            update: {
              valueType: item.valueType,
              defaultAmount: item.defaultAmount,
            },
            create: {
              gradeId: item.gradeId,
              salaryComponentId: item.salaryComponentId,
              valueType: item.valueType,
              defaultAmount: item.defaultAmount,
            },
          });
        }
      }
    });

    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email,
      app: "hris",
      action: "BATCH_UPSERT",
      entityType: "GradeAllowanceDefault",
      entityId: gradeIds.join(","),
      before: {
        items: beforeDefaults.map((b) => ({
          gradeId: b.gradeId,
          salaryComponentId: b.salaryComponentId,
          valueType: b.valueType,
          defaultAmount: Number(b.defaultAmount),
        })),
      },
      after: { items: parsed.data.items },
    });

    revalidatePath("/tata-kelola");
    revalidatePath("/tata-kelola/payroll");
    revalidatePath("/karyawan");
    revalidatePath("/karyawan/baru");
    revalidatePath("/payroll");

    return {
      ok: true as const,
      message: `${parsed.data.items.length} sel template komponen gaji per grade berhasil disimpan.`,
    };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Gagal menyimpan matriks template komponen per grade.",
    };
  }
}
