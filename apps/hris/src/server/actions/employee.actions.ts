"use server";

import path from "node:path";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, AuthContext } from "@pspk/rbac";
import {
  extractClientIp,
  encryptField,
  isPspkWorkEmail,
  normalizeOptionalEmail,
} from "@pspk/shared";
import { getStorageProvider } from "@pspk/storage";
import {
  createEmployeeSchema,
  updateEmployeeSchema,
  unmaskFieldSchema,
  attachContractDocumentSchema,
  CreateEmployeeInput,
  UpdateEmployeeInput,
  UnmaskFieldInput,
} from "../schemas/employee.schema";
import { prisma } from "@pspk/db";
import {
  createEmployee,
  updateEmployee,
  deleteEmployee,
  reactivateEmployee,
  unmaskSensitiveField,
  attachContractDocument,
  ActorContext,
} from "../services/employee.service";

export async function generateNextEmployeeNoAction(joinDate?: string) {
  try {
    const { authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    // Format target: PSPK-YYYYMM-XXX
    let year = new Date().getFullYear();
    let month = String(new Date().getMonth() + 1).padStart(2, "0");

    if (joinDate && joinDate.trim() !== "") {
      const parts = joinDate.split("-");
      if (parts[0] && parts[1]) {
        year = parseInt(parts[0], 10) || year;
        month = String(parseInt(parts[1], 10) || month).padStart(2, "0");
      }
    }

    const prefix = `PSPK-${year}${month}-`;

    const existing = await prisma.employee.findMany({
      where: {
        employeeNo: { startsWith: prefix },
      },
      select: { employeeNo: true },
    });

    let maxSeq = 0;
    for (const emp of existing) {
      const parts = emp.employeeNo.split("-");
      const seqPart = parts[2];
      if (seqPart) {
        const num = parseInt(seqPart, 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }

    let nextSeq = maxSeq + 1;
    let candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;

    // Verifikasi agar tidak ada bentrok
    let exists = await prisma.employee.findUnique({
      where: { employeeNo: candidate },
    });
    while (exists) {
      nextSeq++;
      candidate = `${prefix}${String(nextSeq).padStart(3, "0")}`;
      exists = await prisma.employee.findUnique({
        where: { employeeNo: candidate },
      });
    }

    return {
      ok: true as const,
      data: { employeeNo: candidate },
    };
  } catch (err: unknown) {
    console.error("generateNextEmployeeNoAction error:", err);
    const msg = err instanceof Error ? err.message : "Gagal membuat NIP otomatis.";
    return { ok: false as const, error: msg };
  }
}

export async function checkEmployeeNoAvailabilityAction(
  employeeNo: string,
  currentEmployeeId?: string,
) {
  try {
    const { authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const trimmed = employeeNo.trim();
    if (!trimmed || trimmed.length < 3) {
      return { ok: false as const, error: "NIP terlalu pendek (minimal 3 karakter)." };
    }

    const existing = await prisma.employee.findUnique({
      where: { employeeNo: trimmed },
      select: { id: true },
    });

    if (existing && existing.id !== currentEmployeeId) {
      return {
        ok: true as const,
        available: false,
        message: `NIP '${trimmed}' sudah digunakan oleh pegawai lain.`,
      };
    }

    return {
      ok: true as const,
      available: true,
      message: `NIP '${trimmed}' tersedia dan dapat digunakan.`,
    };
  } catch (err: unknown) {
    console.error("checkEmployeeNoAvailabilityAction error:", err);
    const msg = err instanceof Error ? err.message : "Gagal memeriksa ketersediaan NIP.";
    return { ok: false as const, error: msg };
  }
}

async function getAuthenticatedActor(): Promise<{ actor: ActorContext; authCtx: AuthContext }> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Pengguna tidak aktif atau hak akses tidak valid.");
  }

  const clientIp = extractClientIp(reqHeaders);
  const userAgent = reqHeaders.get("user-agent") || null;

  return {
    actor: {
      id: session.user.id,
      email: session.user.email,
      ip: clientIp,
      userAgent,
      isHr:
        authCtx.roles.includes("super_admin") ||
        authCtx.roles.includes("admin_hr") ||
        authCtx.permissions.has("hris.offboarding.manage:all"),
    },
    authCtx,
  };
}

export async function createEmployeeAction(input: CreateEmployeeInput) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const parsed = createEmployeeSchema.safeParse(input);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues[0]?.message || "Validasi data pegawai gagal.";
      return { ok: false as const, error: errorMsg };
    }

    const {
      employee: newEmp,
      accountCreated,
      credentials,
    } = await createEmployee(parsed.data, actor);
    revalidatePath("/karyawan");

    return {
      ok: true as const,
      data: {
        id: newEmp.id,
        employeeNo: newEmp.employeeNo,
        fullName: newEmp.fullName,
        accountCreated,
        credentials,
      },
      message: `Pegawai ${newEmp.fullName} (${newEmp.employeeNo}) berhasil ditambahkan.`,
    };
  } catch (err: unknown) {
    console.error("createEmployeeAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal menambahkan pegawai.";
    return { ok: false as const, error: errorMsg };
  }
}

export async function updateEmployeeAction(input: UpdateEmployeeInput) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const parsed = updateEmployeeSchema.safeParse(input);
    if (!parsed.success) {
      const errorMsg = parsed.error.issues[0]?.message || "Validasi data pegawai gagal.";
      return { ok: false as const, error: errorMsg };
    }

    const updated = await updateEmployee(parsed.data, actor);
    revalidatePath("/karyawan");
    revalidatePath(`/karyawan/${updated.id}`);
    revalidatePath(`/karyawan/${updated.id}/ubah`);
    revalidatePath("/profil");
    revalidatePath("/dashboard");
    revalidatePath("/kinerja");
    revalidatePath("/notifikasi");

    return {
      ok: true as const,
      data: { id: updated.id },
      message: `Data pegawai ${updated.fullName} berhasil diperbarui.`,
    };
  } catch (err: unknown) {
    console.error("updateEmployeeAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal memperbarui data pegawai.";
    return { ok: false as const, error: errorMsg };
  }
}

export async function deleteEmployeeAction(id: string) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const deleted = await deleteEmployee(id, actor);
    revalidatePath("/karyawan");
    revalidatePath(`/karyawan/${id}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { id: deleted.id },
      message: `Pegawai ${deleted.fullName} berhasil dinonaktifkan.`,
    };
  } catch (err: unknown) {
    console.error("deleteEmployeeAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal menonaktifkan pegawai.";
    return { ok: false as const, error: errorMsg };
  }
}

export async function reactivateEmployeeAction(id: string) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const reactivated = await reactivateEmployee(id, actor);
    revalidatePath("/karyawan");
    revalidatePath(`/karyawan/${id}`);
    revalidatePath("/dashboard");

    return {
      ok: true as const,
      data: { id: reactivated.id },
      message: `Pegawai ${reactivated.fullName} berhasil diaktifkan kembali.`,
    };
  } catch (err: unknown) {
    console.error("reactivateEmployeeAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal mengaktifkan kembali pegawai.";
    return { ok: false as const, error: errorMsg };
  }
}

function sanitizeStorageSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "temp";
}

export async function uploadContractFileAction(formData: FormData) {
  try {
    const { authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const file = formData.get("file") as File | null;
    const employeeId = sanitizeStorageSegment(((formData.get("employeeId") as string) || "temp").trim());

    if (!file || !(file instanceof File) || file.size === 0) {
      return { ok: false as const, error: "Berkas kontrak kerja wajib dipilih." };
    }

    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return { ok: false as const, error: "Format berkas harus berupa dokumen PDF (.pdf)." };
    }

    if (file.size > 10 * 1024 * 1024) {
      return { ok: false as const, error: "Ukuran berkas kontrak maksimal 10 MB." };
    }

    const ext = path.extname(file.name) || ".pdf";
    const rawBaseName = path.basename(file.name, ext);
    const safeBaseName = (rawBaseName.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_") || "kontrak").slice(0, 100);
    const safeFileName = `${safeBaseName}${ext}`;
    const storageKey = `contracts/${employeeId}_${Date.now()}_${safeFileName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const storage = getStorageProvider();
    await storage.put(storageKey, buffer, { contentType: "application/pdf" });

    return {
      ok: true as const,
      data: {
        documentKey: storageKey,
        fileName: file.name,
        fileSize: file.size,
      },
      message: "Berkas kontrak kerja berhasil diunggah.",
    };
  } catch (err: unknown) {
    console.error("uploadContractFileAction error:", err);
    const msg = err instanceof Error ? err.message : "Gagal mengunggah berkas kontrak.";
    return { ok: false as const, error: msg };
  }
}

export async function attachContractDocumentAction(formData: FormData) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const contractId = (formData.get("contractId") as string)?.trim();
    const employeeId = (formData.get("employeeId") as string)?.trim();
    const contractNumber = (formData.get("contractNumber") as string)?.trim() || "";
    let notes = (formData.get("notes") as string)?.trim() || "";
    let documentKey = (formData.get("documentKey") as string)?.trim() || "";
    const file = formData.get("file") as File | null;

    if (!contractId || !employeeId) {
      return { ok: false as const, error: "Parameter kontrak atau pegawai tidak lengkap." };
    }

    // Jika berkas baru diunggah secara langsung
    if (file && file instanceof File && file.size > 0) {
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        return { ok: false as const, error: "Format berkas harus berupa dokumen PDF (.pdf)." };
      }
      if (file.size > 10 * 1024 * 1024) {
        return { ok: false as const, error: "Ukuran berkas kontrak maksimal 10 MB." };
      }

      const ext = path.extname(file.name) || ".pdf";
      const rawBaseName = path.basename(file.name, ext);
      const safeBaseName = (rawBaseName.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_") || "kontrak").slice(0, 100);
      const safeFileName = `${safeBaseName}${ext}`;
      const safeEmployeeId = sanitizeStorageSegment(employeeId);
      const storageKey = `contracts/${safeEmployeeId}_${Date.now()}_${safeFileName}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const storage = getStorageProvider();
      await storage.put(storageKey, buffer, { contentType: "application/pdf" });
      documentKey = storageKey;
    }

    if (!documentKey) {
      return { ok: false as const, error: "Berkas PDF kontrak kerja wajib diunggah." };
    }

    // Format catatan dengan nomor kontrak jika diisi
    if (contractNumber) {
      if (notes.startsWith("[Nomor:")) {
        const endBracketIdx = notes.indexOf("]");
        const rest = endBracketIdx !== -1 ? notes.slice(endBracketIdx + 1).trim() : "";
        notes = `[Nomor: ${contractNumber}] ${rest}`.trim();
      } else {
        notes = `[Nomor: ${contractNumber}] ${notes}`.trim();
      }
    }

    const validated = attachContractDocumentSchema.parse({
      contractId,
      employeeId,
      documentKey,
      notes: notes || undefined,
    });

    const result = await attachContractDocument(validated, actor);

    revalidatePath("/karyawan");
    revalidatePath(`/karyawan/${employeeId}`);

    return {
      ok: true as const,
      data: result,
      message: "Berkas kontrak kerja berhasil ditautkan ke data pegawai.",
    };
  } catch (err: unknown) {
    console.error("attachContractDocumentAction error:", err);
    const msg = err instanceof Error ? err.message : "Gagal menyimpan berkas kontrak kerja.";
    return { ok: false as const, error: msg };
  }
}

export async function unmaskSensitiveFieldAction(input: UnmaskFieldInput) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.read:all");

    const parsed = unmaskFieldSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false as const, error: "Permintaan data tidak valid." };
    }

    const result = await unmaskSensitiveField(parsed.data.employeeId, parsed.data.field, actor);

    return {
      ok: true as const,
      data: result,
    };
  } catch (err: unknown) {
    console.error("unmaskSensitiveFieldAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal membuka data sensitif.";
    return { ok: false as const, error: errorMsg };
  }
}

export async function uploadEmployeePhotoAction(employeeId: string, formData: FormData) {
  try {
    const { authCtx, actor } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.write:all");

    const file = formData.get("file") as File;
    if (!file) throw new Error("Berkas foto profil tidak ditemukan.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Format foto harus JPG, PNG, atau WEBP.");
    }
    if (file.size > 2 * 1024 * 1024) {
      throw new Error("Ukuran foto maksimal 2 MB.");
    }

    let ext = "jpg";
    if (file.type === "image/png") ext = "png";
    if (file.type === "image/webp") ext = "webp";

    const timestamp = Date.now();
    const safeEmployeeId = sanitizeStorageSegment(employeeId);
    const key = `avatars/${safeEmployeeId}-${timestamp}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const storage = getStorageProvider();
    await storage.put(key, buffer, { contentType: file.type });

    const avatarUrl = `/api/documents/${key}`;

    const updated = await prisma.employee.update({
      where: { id: employeeId },
      data: { photoKey: key },
    });

    if (updated.userId) {
      await prisma.user.update({
        where: { id: updated.userId },
        data: { image: avatarUrl },
      });
    }

    const { writeAudit } = await import("@pspk/db");
    await writeAudit({
      actorUserId: actor.id,
      actorEmail: actor.email,
      app: "hris",
      action: "UPDATE",
      entityType: "EmployeePhoto",
      entityId: employeeId,
      after: { photoKey: key, sizeBytes: file.size },
    });

    revalidatePath(`/karyawan/${employeeId}`);
    return { ok: true as const, photoKey: key, photoUrl: avatarUrl };
  } catch (err: unknown) {
    console.error("uploadEmployeePhotoAction error:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengunggah foto profil.",
    };
  }
}

export type ImportEmployeeRow = {
  fullName: string;
  nickname?: string;
  employeeNo: string;
  workEmail?: string | null;
  personalEmail?: string | null;
  phone?: string;
  departmentName: string;
  positionTitle: string;
  employmentType?: "PERMANENT" | "FIXED_TERM" | "PART_TIME_PROJECT";
  employmentTypeNameOrCode?: string;
  wageType?: "MONTHLY" | "HOURLY";
  baseSalary?: number;
  hourlyRate?: number;
  joinDate: string;
  contractEndDate?: string;
  gender?: "MALE" | "FEMALE";
  maritalStatus?: "SINGLE" | "MARRIED" | "DIVORCED" | "WIDOWED";
  bankName?: string;
  bankAccount?: string;
  bankAccountName?: string;
};

export async function importEmployeesBatchAction(rows: ImportEmployeeRow[]) {
  try {
    const { actor, authCtx } = await getAuthenticatedActor();
    assertCan(authCtx, "hris.employee.import:all");

    if (!rows || rows.length === 0) {
      return { ok: false as const, error: "Tidak ada baris data yang diunggah." };
    }

    const { prisma, writeAudit } = await import("@pspk/db");

    // Pre-fetch departments and master employment types
    const [departments, employmentTypes] = await Promise.all([
      prisma.department.findMany({
        include: { positions: true },
      }),
      prisma.employmentTypeMaster.findMany(),
    ]);

    const results = await prisma.$transaction(async (tx) => {
      let importedCount = 0;
      const failedRows: { row: number; reason: string }[] = [];

      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r) continue;

        const employeeNo = (r.employeeNo ?? "").trim();
        const fullName = (r.fullName ?? "").trim();
        const normalizedWorkEmail = normalizeOptionalEmail(r.workEmail);
        const normalizedPersonalEmail = normalizeOptionalEmail(r.personalEmail);

        if (!employeeNo || !fullName) {
          failedRows.push({
            row: i + 1,
            reason: "NIP dan Nama Lengkap wajib diisi",
          });
          continue;
        }

        if (!normalizedWorkEmail && !normalizedPersonalEmail) {
          failedRows.push({
            row: i + 1,
            reason: "Email kantor (@pspk.id) atau Email Pribadi wajib diisi",
          });
          continue;
        }

        if (
          normalizedWorkEmail &&
          (!emailPattern.test(normalizedWorkEmail) || !isPspkWorkEmail(normalizedWorkEmail))
        ) {
          failedRows.push({
            row: i + 1,
            reason: `Email kantor (${normalizedWorkEmail}) harus menggunakan domain @pspk.id yang valid`,
          });
          continue;
        }

        if (
          normalizedPersonalEmail &&
          (!emailPattern.test(normalizedPersonalEmail) ||
            isPspkWorkEmail(normalizedPersonalEmail))
        ) {
          failedRows.push({
            row: i + 1,
            reason: `Email pribadi (${normalizedPersonalEmail}) tidak valid atau tidak boleh menggunakan domain @pspk.id`,
          });
          continue;
        }

        // Check if NIP or workEmail (when provided) already exists
        const existing = await tx.employee.findFirst({
          where: {
            OR: [
              { employeeNo },
              ...(normalizedWorkEmail ? [{ workEmail: normalizedWorkEmail }] : []),
            ],
          },
        });

        if (existing) {
          failedRows.push({
            row: i + 1,
            reason: normalizedWorkEmail
              ? `NIP ${employeeNo} atau Email ${normalizedWorkEmail} sudah ada di database`
              : `NIP ${employeeNo} sudah ada di database`,
          });
          continue;
        }

        const parsedJoinDate = new Date(r.joinDate);
        if (Number.isNaN(parsedJoinDate.getTime())) {
          failedRows.push({
            row: i + 1,
            reason: `Format tanggal bergabung tidak valid: "${r.joinDate}".`,
          });
          continue;
        }

        // Find or create department
        let dept = departments.find(
          (d) => d.name.toLowerCase() === r.departmentName.trim().toLowerCase(),
        );
        if (!dept) {
          const newDept = await tx.department.create({
            data: { name: r.departmentName.trim() },
          });
          dept = { ...newDept, positions: [] };
          departments.push(dept);
        }
        const deptId = dept.id;

        // Find or create position
        let pos = dept.positions.find(
          (p) => p.title.toLowerCase() === r.positionTitle.trim().toLowerCase(),
        );
        if (!pos) {
          const newPos = await tx.position.create({
            data: { title: r.positionTitle.trim(), departmentId: deptId },
          });
          pos = newPos;
          dept.positions.push(newPos);
        }
        const posId = pos.id;

        // Match employment type master if given
        let matchedType = null;
        if (r.employmentTypeNameOrCode && r.employmentTypeNameOrCode.trim() !== "") {
          const needle = r.employmentTypeNameOrCode.trim().toLowerCase();
          matchedType = employmentTypes.find(
            (et) =>
              et.name.toLowerCase() === needle ||
              et.code.toLowerCase() === needle ||
              et.category.toLowerCase() === needle,
          );
        }

        const contractType = matchedType ? matchedType.category : r.employmentType || "PERMANENT";
        const wageType = matchedType ? matchedType.wageType : r.wageType || "MONTHLY";
        const hourlyRate =
          wageType === "HOURLY"
            ? r.hourlyRate
              ? Number(r.hourlyRate)
              : matchedType?.defaultHourlyRate
                ? Number(matchedType.defaultHourlyRate)
                : 30000
            : null;
        const baseSalary =
          wageType === "HOURLY" ? null : r.baseSalary ? Number(r.baseSalary) : 10000000;

        let contractEndDate: Date | null = null;
        if (r.contractEndDate && r.contractEndDate.trim() !== "") {
          const parsedEnd = new Date(r.contractEndDate);
          if (!isNaN(parsedEnd.getTime())) {
            contractEndDate = parsedEnd;
          }
        }

        // Enkripsi nomor rekening jika disediakan
        const bankAccountEnc =
          r.bankAccount && r.bankAccount.trim() !== "" ? encryptField(r.bankAccount.trim()) : null;

        // Create employee
        await tx.employee.create({
          data: {
            employeeNo,
            fullName,
            nickname: r.nickname?.trim() || null,
            workEmail: normalizedWorkEmail,
            personalEmail: normalizedPersonalEmail,
            phone: r.phone?.trim() || null,
            gender: r.gender || "MALE",
            maritalStatus: r.maritalStatus || "SINGLE",
            joinDate: parsedJoinDate,
            status: "ACTIVE",
            currentDepartmentId: deptId,
            currentPositionId: posId,
            bankName: r.bankName?.trim() || null,
            bankAccountEnc,
            bankAccountName: r.bankAccountName?.trim() || null,
            contracts: {
              create: {
                type: contractType,
                employmentTypeId: matchedType?.id || null,
                wageType: wageType,
                hourlyRate: hourlyRate,
                startDate: new Date(r.joinDate),
                endDate: contractEndDate,
                baseSalary: baseSalary,
                status: "ACTIVE",
                notes: "Diimpor massal dari spreadsheet Excel (.xlsx)",
              },
            },
            histories: {
              create: {
                departmentId: deptId,
                positionId: posId,
                startDate: new Date(r.joinDate),
                notes: "Penempatan awal via impor massal",
              },
            },
          },
        });

        importedCount++;
      }

      await writeAudit(
        {
          actorUserId: actor.id,
          actorEmail: actor.email,
          app: "hris",
          action: "IMPORT",
          entityType: "Employee",
          before: { totalSubmittedRows: rows.length },
          after: { importedCount, failedCount: failedRows.length },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );

      return { importedCount, failedRows };
    });

    revalidatePath("/karyawan");

    return {
      ok: true as const,
      data: results,
      message: `Berhasil mengimpor ${results.importedCount} pegawai.`,
    };
  } catch (err: unknown) {
    console.error("importEmployeesBatchAction error:", err);
    const errorMsg = err instanceof Error ? err.message : "Gagal mengimpor data pegawai.";
    return { ok: false as const, error: errorMsg };
  }
}
