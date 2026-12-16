import crypto from "node:crypto";
import {
  prisma,
  writeAudit,
  Religion,
  Citizenship,
  BloodType,
  AddressType,
  FamilyRelation,
  EducationLevel,
  Prisma,
} from "@pspk/db";
import {
  encryptField,
  decryptField,
  normalizeOptionalEmail,
  resolveEmployeeLoginEmail,
} from "@pspk/shared";
import { hashPassword } from "@pspk/auth";
import { getStorageProvider } from "@pspk/storage";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../../lib/talent-pool-constants";
import {
  CreateEmployeeInput,
  UpdateEmployeeInput,
  AttachContractDocumentInput,
  DynamicSalaryComponentInput,
} from "../schemas/employee.schema";
import { sendEmployeeCredentialsEmail } from "./email.service";

async function syncEmployeeSalaryComponentsInTx(
  tx: Prisma.TransactionClient,
  params: {
    employeeId: string;
    defaultEffectiveFrom: Date;
    isUpdate: boolean;
    dynamicSalaryComponents?: DynamicSalaryComponentInput[];
    legacyAllowances?: {
      allowancePosition?: number;
      allowanceTransport?: number;
      allowanceCommunication?: number;
      allowanceOther?: number;
      allowanceOtherNote?: string;
    };
  },
) {
  const {
    employeeId,
    defaultEffectiveFrom,
    isUpdate,
    dynamicSalaryComponents,
    legacyAllowances,
  } = params;

  if (dynamicSalaryComponents !== undefined) {
    const validIds = Array.from(new Set(dynamicSalaryComponents.map((d) => d.componentId)));
    const masterComps =
      validIds.length > 0
        ? await tx.salaryComponent.findMany({
            where: { id: { in: validIds } },
            select: { id: true },
          })
        : [];
    const allowedCompIds = new Set(masterComps.map((c) => c.id));

    const activeItems = dynamicSalaryComponents.filter(
      (item) =>
        allowedCompIds.has(item.componentId) &&
        Number.isFinite(Number(item.amount)) &&
        Number(item.amount) >= 0,
    );

    if (!isUpdate) {
      for (const item of activeItems) {
        await tx.employeeSalaryComponent.create({
          data: {
            employeeId,
            componentId: item.componentId,
            valueType: item.valueType === "PERCENT" ? "PERCENT" : "AMOUNT",
            amount: Number(item.amount),
            effectiveFrom: item.effectiveFrom ? new Date(item.effectiveFrom) : defaultEffectiveFrom,
            effectiveTo: item.effectiveTo ? new Date(item.effectiveTo) : null,
            note: item.note?.trim() || null,
          },
        });
      }
      return;
    }

    const existingRows = await tx.employeeSalaryComponent.findMany({
      where: { employeeId },
      select: { id: true },
    });
    const existingIdSet = new Set(existingRows.map((r) => r.id));
    const keptIds = new Set<string>();

    for (const item of activeItems) {
      const effectiveFromDate = item.effectiveFrom
        ? new Date(item.effectiveFrom)
        : defaultEffectiveFrom;
      const effectiveToDate = item.effectiveTo ? new Date(item.effectiveTo) : null;

      if (item.id && existingIdSet.has(item.id)) {
        keptIds.add(item.id);
        await tx.employeeSalaryComponent.update({
          where: { id: item.id },
          data: {
            componentId: item.componentId,
            valueType: item.valueType === "PERCENT" ? "PERCENT" : "AMOUNT",
            amount: Number(item.amount),
            effectiveFrom: effectiveFromDate,
            effectiveTo: effectiveToDate,
            note: item.note?.trim() || null,
          },
        });
      } else {
        await tx.employeeSalaryComponent.create({
          data: {
            employeeId,
            componentId: item.componentId,
            valueType: item.valueType === "PERCENT" ? "PERCENT" : "AMOUNT",
            amount: Number(item.amount),
            effectiveFrom: effectiveFromDate,
            effectiveTo: effectiveToDate,
            note: item.note?.trim() || null,
          },
        });
      }
    }

    for (const row of existingRows) {
      if (!keptIds.has(row.id)) {
        await tx.employeeSalaryComponent.delete({ where: { id: row.id } });
      }
    }
    return;
  }

  // Jalur kompatibilitas lama (impor Excel / payload lama 4 tunjangan tetap)
  const allowancesToSync = [
    { code: "ALLOWANCE_POSITION", amount: Number(legacyAllowances?.allowancePosition || 0) },
    { code: "ALLOWANCE_TRANSPORT", amount: Number(legacyAllowances?.allowanceTransport || 0) },
    { code: "ALLOWANCE_COMMUNICATION", amount: Number(legacyAllowances?.allowanceCommunication || 0) },
    {
      code: "ALLOWANCE_OTHER",
      amount: Number(legacyAllowances?.allowanceOther || 0),
      note: legacyAllowances?.allowanceOtherNote?.trim() || null,
    },
  ];

  const masterSalaryComps = await tx.salaryComponent.findMany({
    where: {
      code: { in: allowancesToSync.map((a) => a.code) },
    },
  });
  const masterSalaryCompMap = new Map(masterSalaryComps.map((c) => [c.code, c]));

  for (const alloc of allowancesToSync) {
    const comp = masterSalaryCompMap.get(alloc.code);
    if (!comp) continue;

    if (!isUpdate) {
      if (alloc.amount > 0) {
        await tx.employeeSalaryComponent.create({
          data: {
            employeeId,
            componentId: comp.id,
            amount: alloc.amount,
            effectiveFrom: defaultEffectiveFrom,
            ...(alloc.note ? { note: alloc.note } : {}),
          },
        });
      }
      continue;
    }

    const existing = await tx.employeeSalaryComponent.findFirst({
      where: {
        employeeId,
        componentId: comp.id,
      },
    });

    if (alloc.amount > 0) {
      if (existing) {
        await tx.employeeSalaryComponent.update({
          where: { id: existing.id },
          data: {
            amount: alloc.amount,
            ...(alloc.note !== undefined ? { note: alloc.note } : {}),
          },
        });
      } else {
        await tx.employeeSalaryComponent.create({
          data: {
            employeeId,
            componentId: comp.id,
            amount: alloc.amount,
            effectiveFrom: defaultEffectiveFrom,
            ...(alloc.note ? { note: alloc.note } : {}),
          },
        });
      }
    } else if (existing) {
      await tx.employeeSalaryComponent.delete({
        where: { id: existing.id },
      });
    }
  }
}

function isOffboardingStatus(status: string): boolean {
  return status === "RESIGNED" || status === "TERMINATED";
}

async function notifyAdminItOnEmployeeOffboarding(
  tx: Prisma.TransactionClient,
  params: {
    employeeId: string;
    fullName: string;
    employeeNo: string;
    status: string;
  },
) {
  const [unreturnedAssets, managedCredentials] = await Promise.all([
    tx.assetAssignment.findMany({
      where: { employeeId: params.employeeId, returnedAt: null },
      select: { asset: { select: { assetTag: true, name: true } } },
    }),
    tx.credential.findMany({
      where: { picEmployeeId: params.employeeId, isActive: true },
      select: { title: true },
    }),
  ]);

  if (unreturnedAssets.length === 0 && managedCredentials.length === 0) {
    return;
  }

  const adminItUsers = await tx.userRole.findMany({
    where: {
      role: { key: "admin_it" },
      user: { isActive: true },
    },
    select: { userId: true },
  });

  const recipientUserIds = Array.from(new Set(adminItUsers.map((ur) => ur.userId)));
  if (recipientUserIds.length === 0) {
    return;
  }

  const pendingItems: string[] = [];
  if (unreturnedAssets.length > 0) {
    const assetPreview = unreturnedAssets
      .slice(0, 3)
      .map((a) => `${a.asset.name} (${a.asset.assetTag})`)
      .join(", ");
    pendingItems.push(`${unreturnedAssets.length} aset belum dikembalikan (${assetPreview})`);
  }
  if (managedCredentials.length > 0) {
    const credPreview = managedCredentials
      .slice(0, 3)
      .map((c) => c.title)
      .join(", ");
    pendingItems.push(`${managedCredentials.length} kredensial aktif sebagai PIC (${credPreview})`);
  }

  const statusLabel = params.status === "RESIGNED" ? "mengundurkan diri (Resigned)" : "dinonaktifkan (Terminated)";
  await tx.notification.createMany({
    data: recipientUserIds.map((userId) => ({
      userId,
      title: "Tindak Lanjut Offboarding Pegawai",
      message: `${params.fullName} (${params.employeeNo}) berstatus ${statusLabel} dengan tanggungan ${pendingItems.join(" dan ")}. Harap segera proses pengembalian aset dan rotasi kredensial.`,
      type: "ACTION_REQUIRED",
      category: "SYSTEM",
      link: unreturnedAssets.length > 0 ? "/aset" : "/kredensial",
      isRead: false,
    })),
  });
}

export type ActorContext = {
  id: string;
  email: string;
  ip?: string | null;
  userAgent?: string | null;
};

export function generateSecureTemporaryPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const uppers = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const numbers = "23456789";
  const symbols = "!@#$*&";

  const pick = (chars: string): string => chars[crypto.randomInt(0, chars.length)] ?? chars[0]!;

  // Password acak aman: 'Pspk' + 1 simbol + 3 huruf besar + 3 huruf kecil + 2 angka (diacak dengan Fisher-Yates CSPRNG)
  const chars = [
    pick(symbols),
    pick(uppers),
    pick(uppers),
    pick(uppers),
    pick(letters),
    pick(letters),
    pick(letters),
    pick(numbers),
    pick(numbers),
  ];

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  return `Pspk${chars.join("")}`;
}

export async function createEmployee(data: CreateEmployeeInput, actor: ActorContext) {
  const normalizedWorkEmail = normalizeOptionalEmail(data.workEmail);
  const normalizedPersonalEmail = normalizeOptionalEmail(data.personalEmail);

  // 1. Validation checks
  if (normalizedWorkEmail) {
    const existingEmail = await prisma.employee.findUnique({
      where: { workEmail: normalizedWorkEmail },
    });
    if (existingEmail) {
      throw new Error(`Email kantor ${data.workEmail} sudah terdaftar.`);
    }
  }

  const existingNip = await prisma.employee.findUnique({
    where: { employeeNo: data.employeeNo.trim() },
  });
  if (existingNip) {
    throw new Error(`Nomor Induk Pegawai ${data.employeeNo} sudah digunakan.`);
  }

  // 2. Encrypt sensitive fields
  const nikEnc = data.nik && data.nik.trim() !== "" ? encryptField(data.nik.trim()) : null;
  const npwpEnc = data.npwp && data.npwp.trim() !== "" ? encryptField(data.npwp.trim()) : null;
  const bankAccountEnc =
    data.bankAccount && data.bankAccount.trim() !== ""
      ? encryptField(data.bankAccount.trim())
      : null;
  const passportKitasEnc =
    data.passportKitas && data.passportKitas.trim() !== ""
      ? encryptField(data.passportKitas.trim())
      : null;
  const bpjsKesNoEnc =
    data.bpjsKesehatanNo && data.bpjsKesehatanNo.trim() !== ""
      ? encryptField(data.bpjsKesehatanNo.trim())
      : null;
  const bpjsTkNoEnc =
    data.bpjsKetenagakerjaanNo && data.bpjsKetenagakerjaanNo.trim() !== ""
      ? encryptField(data.bpjsKetenagakerjaanNo.trim())
      : null;

  // 2b. Prepare candidate-to-employee document transfer if converted from CV Vault / Rekrutmen
  let targetEmployeeId: string | undefined;
  const copiedStorageKeys: string[] = [];
  const copiedCandidateDocs: Array<{
    category: string;
    title: string;
    fileName: string;
    fileKey: string;
    fileSize: number;
    mimeType: string;
    sha256: string | null;
    extractedText: string | null;
  }> = [];

  if (data.fromCandidateId) {
    const candidate = await prisma.candidate.findFirst({
      where: { id: data.fromCandidateId, deletedAt: null },
      include: {
        documents: {
          where: { category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] } },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!candidate) {
      throw new Error("Profil pelamar sumber tidak ditemukan.");
    }
    if (candidate.linkedEmployeeId) {
      throw new Error("Pelamar ini sudah pernah dikonversi menjadi pegawai.");
    }

    targetEmployeeId = crypto.randomUUID();
    const storage = getStorageProvider();

    for (const doc of candidate.documents) {
      try {
        const buffer = await storage.getBuffer(doc.fileKey);
        const ext = doc.fileName.split(".").pop()?.toLowerCase() || "pdf";
        const destKey = `documents/${targetEmployeeId}/${doc.category.toLowerCase()}-${Date.now()}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
        await storage.put(destKey, buffer, { contentType: doc.mimeType });
        copiedStorageKeys.push(destKey);
        copiedCandidateDocs.push({
          category: doc.category,
          title: doc.title,
          fileName: doc.fileName,
          fileKey: destKey,
          fileSize: doc.fileSize,
          mimeType: doc.mimeType,
          sha256: doc.sha256,
          extractedText: doc.extractedText,
        });
      } catch (copyErr) {
        console.warn("[createEmployee] Gagal menyalin berkas pelamar:", doc.fileKey, copyErr);
      }
    }
  }

  // 3. Database transaction
  let result;
  try {
    result = await prisma.$transaction(async (tx) => {
    let linkedUserId: string | null = null;
    let generatedPassword: string | null = null;
    const assignedRoleKey = data.accountRole || "staff";
    let assignedRoleName = "Karyawan (Staff)";

    // Pembuatan akun pengguna pada skema core jika opsi aktif
    const loginEmail = resolveEmployeeLoginEmail({
      workEmail: normalizedWorkEmail,
      personalEmail: normalizedPersonalEmail,
    });
    if (data.createUserAccount) {
      if (!loginEmail) {
        throw new Error(
          "Pegawai membutuhkan minimal Email Pribadi atau Email Kantor (@pspk.id) untuk membuat akun login.",
        );
      }

      generatedPassword = generateSecureTemporaryPassword();
      const hashedPassword = await hashPassword(generatedPassword);

      const existingUser = await tx.user.findUnique({
        where: { email: loginEmail },
        include: { employee: { select: { id: true, fullName: true, deletedAt: true } } },
      });

      if (existingUser?.employee && !existingUser.employee.deletedAt) {
        throw new Error(
          `Email login ${loginEmail} sudah terhubung dengan akun pegawai lain (${existingUser.employee.fullName}).`,
        );
      }

      let userId: string;
      if (!existingUser) {
        const createdUser = await tx.user.create({
          data: {
            email: loginEmail,
            name: data.fullName.trim(),
            isActive: true,
            emailVerified: true,
            mustChangePassword: true,
          },
        });
        userId = createdUser.id;

        // Buat akun kredensial password untuk Better Auth
        await tx.account.create({
          data: {
            userId,
            accountId: userId,
            providerId: "credential",
            password: hashedPassword,
          },
        });

        // Pasangkan role yang dipilih
        const targetRole = await tx.role.findUnique({
          where: { key: assignedRoleKey },
        });

        if (targetRole) {
          assignedRoleName = targetRole.name;
          await tx.userRole.create({
            data: {
              userId,
              roleId: targetRole.id,
            },
          });
        }
      } else {
        userId = existingUser.id;

        // Jika user sudah ada, sinkronkan kredensial password dan tandai wajib ganti password
        await tx.user.update({
          where: { id: userId },
          data: { mustChangePassword: true },
        });

        const existingAcc = await tx.account.findFirst({
          where: { userId, providerId: "credential" },
        });
        if (!existingAcc) {
          await tx.account.create({
            data: {
              userId,
              accountId: userId,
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

        const targetRole = await tx.role.findUnique({
          where: { key: assignedRoleKey },
        });

        if (targetRole) {
          assignedRoleName = targetRole.name;
          await tx.userRole.upsert({
            where: {
              userId_roleId: {
                userId,
                roleId: targetRole.id,
              },
            },
            create: {
              userId,
              roleId: targetRole.id,
            },
            update: {},
          });
        }
      }
      linkedUserId = userId;
    }

    // Create employee
    const newEmployee = await tx.employee.create({
      data: {
        ...(targetEmployeeId ? { id: targetEmployeeId } : {}),
        employeeNo: data.employeeNo.trim(),
        userId: linkedUserId,
        fullName: data.fullName.trim(),
        nickname: data.nickname?.trim() || null,
        workEmail: normalizedWorkEmail,
        personalEmail: normalizedPersonalEmail,
        phone: data.phone?.trim() || null,
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        birthPlace: data.birthPlace?.trim() || null,
        gender: data.gender || null,
        maritalStatus: data.maritalStatus || null,
        address: data.address?.trim() || null,
        emergencyContactName: data.emergencyContactName?.trim() || null,
        emergencyContactPhone: data.emergencyContactPhone?.trim() || null,
        ptkpStatus: data.ptkpStatus || "TK_0",
        taxMethod: data.taxMethod || "GROSS",
        nikEnc,
        npwpEnc,
        bankName: data.bankName?.trim() || null,
        bankAccountEnc,
        bankAccountName: data.bankAccountName?.trim() || null,
        joinDate: new Date(data.joinDate),
        endDate: data.endDate
          ? new Date(data.endDate)
          : data.contractEndDate
            ? new Date(data.contractEndDate)
            : null,
        status: data.status,
        managerId: data.managerId || null,
        religion: data.religion ? (data.religion as Religion) : null,
        citizenship: (data.citizenship as Citizenship) || Citizenship.WNI,
        bloodType: data.bloodType ? (data.bloodType as BloodType) : null,
        motherName: data.motherName?.trim() || null,
        landlinePhone: data.landlinePhone?.trim() || null,
        emergencyContactRelation: data.emergencyContactRelation?.trim() || null,
        passportKitasEnc,
        bpjsKesNoEnc,
        bpjsTkNoEnc,
        probationEndDate: data.probationEndDate ? new Date(data.probationEndDate) : null,
        workLocationId: data.workLocationId?.trim() || null,
        legalEntityId: data.legalEntityId?.trim() || null,
        currentDepartmentId: data.currentDepartmentId,
        currentPositionId: data.currentPositionId,
        timesheetEnabled: Boolean(data.timesheetEnabled),
        ...(data.gradeOverrideId?.trim() ? { gradeOverrideId: data.gradeOverrideId.trim() } : {}),
      },
    });

    // Simpan Alamat KTP & Domisili jika disediakan
    if (data.addressKtp && (data.addressKtp.street?.trim() || data.addressKtp.city?.trim())) {
      await tx.employeeAddress.upsert({
        where: {
          employeeId_type: {
            employeeId: newEmployee.id,
            type: AddressType.KTP,
          },
        },
        create: {
          employeeId: newEmployee.id,
          type: AddressType.KTP,
          street: data.addressKtp.street.trim(),
          kelurahan: data.addressKtp.kelurahan?.trim() || null,
          kecamatan: data.addressKtp.kecamatan?.trim() || null,
          city: data.addressKtp.city?.trim() || null,
          province: data.addressKtp.province?.trim() || null,
          postalCode: data.addressKtp.postalCode?.trim() || null,
        },
        update: {
          street: data.addressKtp.street.trim(),
          kelurahan: data.addressKtp.kelurahan?.trim() || null,
          kecamatan: data.addressKtp.kecamatan?.trim() || null,
          city: data.addressKtp.city?.trim() || null,
          province: data.addressKtp.province?.trim() || null,
          postalCode: data.addressKtp.postalCode?.trim() || null,
        },
      });
    }

    if (data.addressDomicile && (data.addressDomicile.street?.trim() || data.addressDomicile.city?.trim())) {
      await tx.employeeAddress.upsert({
        where: {
          employeeId_type: {
            employeeId: newEmployee.id,
            type: AddressType.DOMICILE,
          },
        },
        create: {
          employeeId: newEmployee.id,
          type: AddressType.DOMICILE,
          street: data.addressDomicile.street.trim(),
          kelurahan: data.addressDomicile.kelurahan?.trim() || null,
          kecamatan: data.addressDomicile.kecamatan?.trim() || null,
          city: data.addressDomicile.city?.trim() || null,
          province: data.addressDomicile.province?.trim() || null,
          postalCode: data.addressDomicile.postalCode?.trim() || null,
        },
        update: {
          street: data.addressDomicile.street.trim(),
          kelurahan: data.addressDomicile.kelurahan?.trim() || null,
          kecamatan: data.addressDomicile.kecamatan?.trim() || null,
          city: data.addressDomicile.city?.trim() || null,
          province: data.addressDomicile.province?.trim() || null,
          postalCode: data.addressDomicile.postalCode?.trim() || null,
        },
      });
    }

    // Simpan Data Keluarga
    if (data.familyMembers && data.familyMembers.length > 0) {
      for (const fm of data.familyMembers) {
        if (fm.name && fm.name.trim()) {
          await tx.employeeFamilyMember.create({
            data: {
              employeeId: newEmployee.id,
              name: fm.name.trim(),
              relation: (fm.relation as FamilyRelation) || FamilyRelation.OTHER,
              birthDate: fm.birthDate ? new Date(fm.birthDate) : null,
              phone: fm.phone?.trim() || null,
              isDependent: Boolean(fm.isDependent),
              notes: fm.notes?.trim() || null,
            },
          });
        }
      }
    }

    // Simpan Riwayat Pendidikan
    if (data.educations && data.educations.length > 0) {
      for (const edu of data.educations) {
        if (edu.institution && edu.institution.trim()) {
          await tx.employeeEducation.create({
            data: {
              id: edu.id || undefined,
              employeeId: newEmployee.id,
              level: (edu.level as EducationLevel) || EducationLevel.OTHER,
              institution: edu.institution.trim(),
              major: edu.major?.trim() || null,
              graduationYear: edu.graduationYear ? Number(edu.graduationYear) : null,
              gpa: edu.gpa && !isNaN(Number(edu.gpa)) ? new Prisma.Decimal(edu.gpa) : null,
            },
          });
        }
      }
    }

    // Simpan Pelatihan & Seminar
    if (data.trainings && data.trainings.length > 0) {
      for (const tr of data.trainings) {
        if (tr.name && tr.name.trim()) {
          await tx.employeeTraining.create({
            data: {
              id: tr.id || undefined,
              employeeId: newEmployee.id,
              name: tr.name.trim(),
              participationType: tr.participationType?.trim() || null,
              startDate: tr.startDate ? new Date(tr.startDate) : null,
              endDate: tr.endDate ? new Date(tr.endDate) : null,
              duration: tr.duration?.trim() || null,
              location: tr.location?.trim() || null,
              organizer: tr.organizer?.trim() || null,
            },
          });
        }
      }
    }

    // Simpan Pengalaman Kerja Terdahulu
    if (data.workExperiences && data.workExperiences.length > 0) {
      for (const we of data.workExperiences) {
        if (we.companyName && we.companyName.trim() && we.jobTitle && we.jobTitle.trim()) {
          await tx.employeeWorkExperience.create({
            data: {
              id: we.id || undefined,
              employeeId: newEmployee.id,
              companyName: we.companyName.trim(),
              jobTitle: we.jobTitle.trim(),
              startDate: new Date(we.startDate),
              endDate: we.endDate ? new Date(we.endDate) : null,
              reasonForLeaving: we.reasonForLeaving?.trim() || null,
              description: we.description?.trim() || null,
            },
          });
        }
      }
    }

    // Format full notes including contractNumber if provided
    let fullContractNotes = data.contractNotes?.trim() || "";
    if (data.contractNumber && data.contractNumber.trim()) {
      fullContractNotes = `[Nomor: ${data.contractNumber.trim()}] ${fullContractNotes}`.trim();
    }
    if (!fullContractNotes) {
      fullContractNotes = "Kontrak kerja awal saat pendaftaran pegawai";
    }

    // Create initial employment contract
    const newContract = await tx.employmentContract.create({
      data: {
        employeeId: newEmployee.id,
        contractNo: data.contractNumber?.trim() || null,
        type: data.employmentType,
        employmentTypeId:
          data.employmentTypeId && data.employmentTypeId.trim() !== ""
            ? data.employmentTypeId
            : null,
        wageType: data.wageType || "MONTHLY",
        hourlyRate: data.wageType === "HOURLY" && data.hourlyRate ? data.hourlyRate : null,
        startDate: new Date(data.contractStartDate),
        endDate: data.contractEndDate ? new Date(data.contractEndDate) : null,
        baseSalary:
          data.wageType === "HOURLY"
            ? null
            : data.baseSalary !== undefined && data.baseSalary !== null
              ? data.baseSalary
              : null,
        documentKey: data.contractDocumentKey || null,
        status: "ACTIVE",
        notes: fullContractNotes,
      },
    });

    // Sinkronisasi komponen tunjangan & potongan perorangan (EmployeeSalaryComponent)
    await syncEmployeeSalaryComponentsInTx(tx, {
      employeeId: newEmployee.id,
      defaultEffectiveFrom: new Date(data.contractStartDate),
      isUpdate: false,
      dynamicSalaryComponents: data.dynamicSalaryComponents,
      legacyAllowances: {
        allowancePosition: data.allowancePosition,
        allowanceTransport: data.allowanceTransport,
        allowanceCommunication: data.allowanceCommunication,
        allowanceOther: data.allowanceOther,
        allowanceOtherNote: data.allowanceOtherNote,
      },
    });

    // Create initial employment history entry
    await tx.employmentHistory.create({
      data: {
        employeeId: newEmployee.id,
        departmentId: data.currentDepartmentId,
        positionId: data.currentPositionId,
        startDate: new Date(data.joinDate),
        notes: "Penempatan posisi awal",
      },
    });

    // Link source candidate, copy whitelisted documents, and mark HIRED if converting from candidate
    if (data.fromCandidateId) {
      if (copiedCandidateDocs.length > 0) {
        await tx.employeeDocument.createMany({
          data: copiedCandidateDocs.map((doc) => ({
            employeeId: newEmployee.id,
            category: doc.category,
            title: doc.title,
            fileName: doc.fileName,
            fileKey: doc.fileKey,
            fileSize: doc.fileSize,
            mimeType: doc.mimeType,
            sha256: doc.sha256,
            extractedText: doc.extractedText,
            uploadedById: actor.id,
          })),
        });
      }

      await tx.candidate.update({
        where: { id: data.fromCandidateId },
        data: {
          linkedEmployeeId: newEmployee.id,
          availabilityStatus: "HIRED",
        },
      });

      const now = new Date();
      if (data.fromApplicationId) {
        await tx.application.updateMany({
          where: {
            id: data.fromApplicationId,
            candidateId: data.fromCandidateId,
          },
          data: {
            stage: "HIRED",
            stageChangedAt: now,
            outcomeReason: null,
          },
        });
      } else {
        const latestActiveApp = await tx.application.findFirst({
          where: {
            candidateId: data.fromCandidateId,
            stage: { in: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"] },
          },
          orderBy: { submittedAt: "desc" },
          select: { id: true },
        });
        if (latestActiveApp) {
          await tx.application.update({
            where: { id: latestActiveApp.id },
            data: {
              stage: "HIRED",
              stageChangedAt: now,
              outcomeReason: null,
            },
          });
        }
      }

      await writeAudit(
        {
          actorUserId: actor.id,
          actorEmail: actor.email,
          app: "hris",
          action: "CONVERT_CANDIDATE_TO_EMPLOYEE",
          entityType: "Candidate",
          entityId: data.fromCandidateId,
          after: {
            employeeId: newEmployee.id,
            applicationId: data.fromApplicationId || null,
            copiedDocumentsCount: copiedCandidateDocs.length,
          },
          ip: actor.ip,
          userAgent: actor.userAgent,
        },
        tx,
      );
    }

    // Write audit log
    await writeAudit(
      {
        actorUserId: actor.id,
        actorEmail: actor.email,
        app: "hris",
        action: "CREATE",
        entityType: "Employee",
        entityId: newEmployee.id,
        after: {
          employeeNo: newEmployee.employeeNo,
          fullName: newEmployee.fullName,
          workEmail: newEmployee.workEmail,
          departmentId: newEmployee.currentDepartmentId,
          positionId: newEmployee.currentPositionId,
          contractType: newContract.type,
          ptkpStatus: newEmployee.ptkpStatus,
          taxMethod: newEmployee.taxMethod,
          timesheetEnabled: newEmployee.timesheetEnabled,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return {
      newEmployee,
      generatedPassword,
      assignedRoleKey,
      assignedRoleName,
    };
  });
  } catch (err) {
    if (copiedStorageKeys.length > 0) {
      const storage = getStorageProvider();
      for (const k of copiedStorageKeys) {
        await storage.delete(k).catch(() => {});
      }
    }
    throw err;
  }

  const { newEmployee, generatedPassword, assignedRoleKey, assignedRoleName } = result;
  const effectiveLoginEmail = resolveEmployeeLoginEmail(newEmployee) ?? normalizedPersonalEmail ?? "";

  // Kirim email kredensial ke email pribadi staf jika akun berhasil dibuat
  let emailResult = null;
  if (data.createUserAccount && generatedPassword && normalizedPersonalEmail) {
    try {
      emailResult = await sendEmployeeCredentialsEmail({
        to: normalizedPersonalEmail,
        fullName: newEmployee.fullName,
        workEmail: effectiveLoginEmail,
        temporaryPassword: generatedPassword,
        roleName: assignedRoleName,
      });
    } catch (emailErr) {
      console.error("[createEmployee] Gagal mengirim email kredensial:", emailErr);
      emailResult = {
        success: false,
        simulated: false,
        message: "Gagal mengirim email kredensial.",
      };
    }
  }

  return {
    employee: newEmployee,
    accountCreated: !!data.createUserAccount,
    credentials:
      data.createUserAccount && generatedPassword
        ? {
            workEmail: effectiveLoginEmail,
            temporaryPassword: generatedPassword,
            roleKey: assignedRoleKey,
            roleName: assignedRoleName,
            personalEmail: normalizedPersonalEmail,
            emailSent: emailResult?.success ?? false,
            emailSimulated: emailResult?.simulated ?? false,
            emailMessage: emailResult?.message ?? "Email tidak dikirim.",
          }
        : null,
  };
}

export async function updateEmployee(data: UpdateEmployeeInput, actor: ActorContext) {
  const current = await prisma.employee.findUnique({
    where: { id: data.id },
    include: { contracts: { where: { status: "ACTIVE" }, take: 1 } },
  });

  if (!current || current.deletedAt) {
    throw new Error("Data pegawai tidak ditemukan.");
  }

  // Check email conflict and resolve login email handover target
  const nextWorkEmail = normalizeOptionalEmail(data.workEmail);
  const nextPersonalEmail = normalizeOptionalEmail(data.personalEmail);
  const currentWorkEmail = normalizeOptionalEmail(current.workEmail);
  if (nextWorkEmail && nextWorkEmail !== currentWorkEmail) {
    const existingEmail = await prisma.employee.findUnique({
      where: { workEmail: nextWorkEmail },
    });
    if (existingEmail && existingEmail.id !== data.id) {
      throw new Error(`Email ${data.workEmail} sudah digunakan pegawai lain.`);
    }
  }

  const nextLoginEmail = resolveEmployeeLoginEmail({
    workEmail: nextWorkEmail,
    personalEmail: nextPersonalEmail,
  });
  if (current.userId && nextLoginEmail === null) {
    throw new Error(
      "Pegawai ini memiliki akun login aktif; isi Email Pribadi sebelum melepaskan Email @pspk.id.",
    );
  }

  // Handle sensitive data updates
  let nikEnc = current.nikEnc;
  if (data.nik && data.nik.trim() !== "") {
    nikEnc = encryptField(data.nik.trim());
  }

  let npwpEnc = current.npwpEnc;
  if (data.npwp && data.npwp.trim() !== "") {
    npwpEnc = encryptField(data.npwp.trim());
  }

  let bankAccountEnc = current.bankAccountEnc;
  if (data.bankAccount && data.bankAccount.trim() !== "") {
    bankAccountEnc = encryptField(data.bankAccount.trim());
  }

  let passportKitasEnc = current.passportKitasEnc;
  if (data.passportKitas && data.passportKitas.trim() !== "") {
    passportKitasEnc = encryptField(data.passportKitas.trim());
  }

  let bpjsKesNoEnc = current.bpjsKesNoEnc;
  if (data.bpjsKesehatanNo && data.bpjsKesehatanNo.trim() !== "") {
    bpjsKesNoEnc = encryptField(data.bpjsKesehatanNo.trim());
  }

  let bpjsTkNoEnc = current.bpjsTkNoEnc;
  if (data.bpjsKetenagakerjaanNo && data.bpjsKetenagakerjaanNo.trim() !== "") {
    bpjsTkNoEnc = encryptField(data.bpjsKetenagakerjaanNo.trim());
  }

  // Check if manager changed
  const normalizedNewManagerId = data.managerId?.trim() ? data.managerId.trim() : null;
  const isManagerChanged = normalizedNewManagerId !== (current.managerId || null);

  let newManager: {
    id: string;
    userId: string | null;
    fullName: string;
    currentPosition: { title: string } | null;
  } | null = null;

  if (isManagerChanged && normalizedNewManagerId) {
    newManager = await prisma.employee.findUnique({
      where: { id: normalizedNewManagerId },
      select: {
        id: true,
        userId: true,
        fullName: true,
        currentPosition: { select: { title: true } },
      },
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    // Sync login email in core.users if employee has an active user account (handover / new @pspk.id)
    let syncedLoginEmailBefore: string | null = null;
    let syncedLoginEmailAfter: string | null = null;
    if (current.userId && nextLoginEmail) {
      const currentUser = await tx.user.findUnique({
        where: { id: current.userId },
        select: { id: true, email: true },
      });
      const currentUserEmail = normalizeOptionalEmail(currentUser?.email);
      if (currentUser && currentUserEmail !== nextLoginEmail) {
        const conflictingUser = await tx.user.findUnique({
          where: { email: nextLoginEmail },
          select: { id: true },
        });
        if (conflictingUser && conflictingUser.id !== current.userId) {
          throw new Error(
            `Email login ${nextLoginEmail} sudah digunakan oleh akun pengguna lain.`,
          );
        }
        await tx.user.update({
          where: { id: current.userId },
          data: { email: nextLoginEmail },
        });
        syncedLoginEmailBefore = currentUserEmail;
        syncedLoginEmailAfter = nextLoginEmail;
      }
    }

    // Check if position or department changed to log history
    const isTransferred =
      data.currentDepartmentId !== current.currentDepartmentId ||
      data.currentPositionId !== current.currentPositionId;

    if (isTransferred) {
      // Close previous history
      const lastHistory = await tx.employmentHistory.findFirst({
        where: { employeeId: current.id, endDate: null },
        orderBy: { startDate: "desc" },
      });

      if (lastHistory) {
        await tx.employmentHistory.update({
          where: { id: lastHistory.id },
          data: { endDate: new Date() },
        });
      }

      // Add new history
      await tx.employmentHistory.create({
        data: {
          employeeId: current.id,
          departmentId: data.currentDepartmentId,
          positionId: data.currentPositionId,
          startDate: new Date(),
          notes: "Mutasi / Penyesuaian Jabatan oleh HR",
        },
      });
    }

    // Update employee record
    const updated = await tx.employee.update({
      where: { id: data.id },
      data: {
        fullName: data.fullName.trim(),
        nickname: data.nickname?.trim() || null,
        workEmail: nextWorkEmail,
        personalEmail: nextPersonalEmail,
        phone: data.phone?.trim() || null,
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        birthPlace: data.birthPlace?.trim() || null,
        gender: data.gender || null,
        maritalStatus: data.maritalStatus || null,
        address: data.address?.trim() || null,
        emergencyContactName: data.emergencyContactName?.trim() || null,
        emergencyContactPhone: data.emergencyContactPhone?.trim() || null,
        ptkpStatus: data.ptkpStatus || "TK_0",
        taxMethod: data.taxMethod || "GROSS",
        nikEnc,
        npwpEnc,
        bankName: data.bankName?.trim() || null,
        bankAccountEnc,
        bankAccountName: data.bankAccountName?.trim() || null,
        endDate: data.endDate
          ? new Date(data.endDate)
          : data.contractEndDate
            ? new Date(data.contractEndDate)
            : null,
        status: data.status,
        managerId: normalizedNewManagerId,
        religion: data.religion ? (data.religion as Religion) : null,
        citizenship: (data.citizenship as Citizenship) || Citizenship.WNI,
        bloodType: data.bloodType ? (data.bloodType as BloodType) : null,
        motherName: data.motherName?.trim() || null,
        landlinePhone: data.landlinePhone?.trim() || null,
        emergencyContactRelation: data.emergencyContactRelation?.trim() || null,
        passportKitasEnc,
        bpjsKesNoEnc,
        bpjsTkNoEnc,
        probationEndDate: data.probationEndDate ? new Date(data.probationEndDate) : null,
        workLocationId: data.workLocationId?.trim() || null,
        legalEntityId: data.legalEntityId?.trim() || null,
        currentDepartmentId: data.currentDepartmentId,
        currentPositionId: data.currentPositionId,
        timesheetEnabled: Boolean(data.timesheetEnabled),
        ...(data.gradeOverrideId !== undefined
          ? { gradeOverrideId: data.gradeOverrideId?.trim() || null }
          : {}),
      },
    });

    // Simpan Alamat KTP & Domisili jika disediakan
    if (data.addressKtp && (data.addressKtp.street?.trim() || data.addressKtp.city?.trim())) {
      await tx.employeeAddress.upsert({
        where: {
          employeeId_type: {
            employeeId: data.id,
            type: AddressType.KTP,
          },
        },
        create: {
          employeeId: data.id,
          type: AddressType.KTP,
          street: data.addressKtp.street.trim(),
          kelurahan: data.addressKtp.kelurahan?.trim() || null,
          kecamatan: data.addressKtp.kecamatan?.trim() || null,
          city: data.addressKtp.city?.trim() || null,
          province: data.addressKtp.province?.trim() || null,
          postalCode: data.addressKtp.postalCode?.trim() || null,
        },
        update: {
          street: data.addressKtp.street.trim(),
          kelurahan: data.addressKtp.kelurahan?.trim() || null,
          kecamatan: data.addressKtp.kecamatan?.trim() || null,
          city: data.addressKtp.city?.trim() || null,
          province: data.addressKtp.province?.trim() || null,
          postalCode: data.addressKtp.postalCode?.trim() || null,
        },
      });
    }

    if (data.addressDomicile && (data.addressDomicile.street?.trim() || data.addressDomicile.city?.trim())) {
      await tx.employeeAddress.upsert({
        where: {
          employeeId_type: {
            employeeId: data.id,
            type: AddressType.DOMICILE,
          },
        },
        create: {
          employeeId: data.id,
          type: AddressType.DOMICILE,
          street: data.addressDomicile.street.trim(),
          kelurahan: data.addressDomicile.kelurahan?.trim() || null,
          kecamatan: data.addressDomicile.kecamatan?.trim() || null,
          city: data.addressDomicile.city?.trim() || null,
          province: data.addressDomicile.province?.trim() || null,
          postalCode: data.addressDomicile.postalCode?.trim() || null,
        },
        update: {
          street: data.addressDomicile.street.trim(),
          kelurahan: data.addressDomicile.kelurahan?.trim() || null,
          kecamatan: data.addressDomicile.kecamatan?.trim() || null,
          city: data.addressDomicile.city?.trim() || null,
          province: data.addressDomicile.province?.trim() || null,
          postalCode: data.addressDomicile.postalCode?.trim() || null,
        },
      });
    }

    // Sinkronisasi Data Keluarga
    if (data.familyMembers) {
      await tx.employeeFamilyMember.deleteMany({ where: { employeeId: data.id } });
      for (const fm of data.familyMembers) {
        if (fm.name && fm.name.trim()) {
          await tx.employeeFamilyMember.create({
            data: {
              id: fm.id || undefined,
              employeeId: data.id,
              name: fm.name.trim(),
              relation: (fm.relation as FamilyRelation) || FamilyRelation.OTHER,
              birthDate: fm.birthDate ? new Date(fm.birthDate) : null,
              phone: fm.phone?.trim() || null,
              isDependent: Boolean(fm.isDependent),
              notes: fm.notes?.trim() || null,
            },
          });
        }
      }
    }

    // Sinkronisasi Riwayat Pendidikan (Upsert agar relasi dokumen tidak terputus)
    if (data.educations) {
      const incomingEduIds = data.educations.map((e) => e.id).filter(Boolean) as string[];
      await tx.employeeEducation.deleteMany({
        where: {
          employeeId: data.id,
          id: { notIn: incomingEduIds },
        },
      });
      for (const edu of data.educations) {
        if (edu.institution && edu.institution.trim()) {
          const eduPayload = {
            level: (edu.level as EducationLevel) || EducationLevel.OTHER,
            institution: edu.institution.trim(),
            major: edu.major?.trim() || null,
            graduationYear: edu.graduationYear ? Number(edu.graduationYear) : null,
            gpa: edu.gpa && !isNaN(Number(edu.gpa)) ? new Prisma.Decimal(edu.gpa) : null,
          };
          if (edu.id) {
            await tx.employeeEducation.upsert({
              where: { id: edu.id },
              create: {
                id: edu.id,
                employeeId: data.id,
                ...eduPayload,
              },
              update: eduPayload,
            });
          } else {
            await tx.employeeEducation.create({
              data: {
                employeeId: data.id,
                ...eduPayload,
              },
            });
          }
        }
      }
    }

    // Sinkronisasi Pelatihan & Seminar (Upsert agar relasi dokumen tidak terputus)
    if (data.trainings) {
      const incomingTrIds = data.trainings.map((t) => t.id).filter(Boolean) as string[];
      await tx.employeeTraining.deleteMany({
        where: {
          employeeId: data.id,
          id: { notIn: incomingTrIds },
        },
      });
      for (const tr of data.trainings) {
        if (tr.name && tr.name.trim()) {
          const trPayload = {
            name: tr.name.trim(),
            participationType: tr.participationType?.trim() || null,
            startDate: tr.startDate ? new Date(tr.startDate) : null,
            endDate: tr.endDate ? new Date(tr.endDate) : null,
            duration: tr.duration?.trim() || null,
            location: tr.location?.trim() || null,
            organizer: tr.organizer?.trim() || null,
          };
          if (tr.id) {
            await tx.employeeTraining.upsert({
              where: { id: tr.id },
              create: {
                id: tr.id,
                employeeId: data.id,
                ...trPayload,
              },
              update: trPayload,
            });
          } else {
            await tx.employeeTraining.create({
              data: {
                employeeId: data.id,
                ...trPayload,
              },
            });
          }
        }
      }
    }

    // Sinkronisasi Pengalaman Kerja Terdahulu (Upsert agar relasi dokumen tidak terputus)
    if (data.workExperiences) {
      const incomingWeIds = data.workExperiences.map((w) => w.id).filter(Boolean) as string[];
      await tx.employeeWorkExperience.deleteMany({
        where: {
          employeeId: data.id,
          id: { notIn: incomingWeIds },
        },
      });
      for (const we of data.workExperiences) {
        if (we.companyName && we.companyName.trim() && we.jobTitle && we.jobTitle.trim()) {
          const wePayload = {
            companyName: we.companyName.trim(),
            jobTitle: we.jobTitle.trim(),
            startDate: new Date(we.startDate),
            endDate: we.endDate ? new Date(we.endDate) : null,
            reasonForLeaving: we.reasonForLeaving?.trim() || null,
            description: we.description?.trim() || null,
          };
          if (we.id) {
            await tx.employeeWorkExperience.upsert({
              where: { id: we.id },
              create: {
                id: we.id,
                employeeId: data.id,
                ...wePayload,
              },
              update: wePayload,
            });
          } else {
            await tx.employeeWorkExperience.create({
              data: {
                employeeId: data.id,
                ...wePayload,
              },
            });
          }
        }
      }
    }

    // Sinkronisasi data kontrak aktif pegawai
    const activeContract = await tx.employmentContract.findFirst({
      where: { employeeId: data.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });

    let fullContractNotes = data.contractNotes?.trim() || activeContract?.notes || "";
    if (data.contractNumber && data.contractNumber.trim()) {
      if (fullContractNotes.startsWith("[Nomor:")) {
        const endBracketIdx = fullContractNotes.indexOf("]");
        const restNotes = endBracketIdx !== -1 ? fullContractNotes.slice(endBracketIdx + 1).trim() : "";
        fullContractNotes = `[Nomor: ${data.contractNumber.trim()}] ${restNotes}`.trim();
      } else {
        fullContractNotes = `[Nomor: ${data.contractNumber.trim()}] ${fullContractNotes}`.trim();
      }
    }

    if (activeContract) {
      await tx.employmentContract.update({
        where: { id: activeContract.id },
        data: {
          type: data.employmentType,
          contractNo:
            data.contractNumber !== undefined
              ? data.contractNumber?.trim() || null
              : activeContract.contractNo,
          employmentTypeId:
            data.employmentTypeId && data.employmentTypeId.trim() !== ""
              ? data.employmentTypeId
              : null,
          wageType: data.wageType || "MONTHLY",
          hourlyRate: data.wageType === "HOURLY" && data.hourlyRate ? data.hourlyRate : null,
          startDate: data.contractStartDate
            ? new Date(data.contractStartDate)
            : activeContract.startDate,
          endDate: data.contractEndDate ? new Date(data.contractEndDate) : null,
          baseSalary:
            data.wageType === "HOURLY"
              ? null
              : data.baseSalary !== undefined && data.baseSalary !== null
                ? data.baseSalary
                : null,
          documentKey:
            data.contractDocumentKey !== undefined
              ? data.contractDocumentKey || null
              : activeContract.documentKey,
          notes: fullContractNotes || activeContract.notes,
        },
      });
    } else {
      await tx.employmentContract.create({
        data: {
          employeeId: data.id,
          type: data.employmentType,
          contractNo: data.contractNumber?.trim() || null,
          employmentTypeId:
            data.employmentTypeId && data.employmentTypeId.trim() !== ""
              ? data.employmentTypeId
              : null,
          wageType: data.wageType || "MONTHLY",
          hourlyRate: data.wageType === "HOURLY" && data.hourlyRate ? data.hourlyRate : null,
          startDate: data.contractStartDate ? new Date(data.contractStartDate) : new Date(),
          endDate: data.contractEndDate ? new Date(data.contractEndDate) : null,
          baseSalary:
            data.wageType === "HOURLY"
              ? null
              : data.baseSalary !== undefined && data.baseSalary !== null
                ? data.baseSalary
                : null,
          documentKey: data.contractDocumentKey || null,
          status: "ACTIVE",
          notes: fullContractNotes || "Kontrak kerja diperbarui oleh HR",
        },
      });
    }

    // Sinkronisasi komponen tunjangan & potongan perorangan hanya bila diinstruksikan dari tab Kompensasi
    if (data.syncSalaryComponents) {
      await syncEmployeeSalaryComponentsInTx(tx, {
        employeeId: data.id,
        defaultEffectiveFrom: data.contractStartDate ? new Date(data.contractStartDate) : new Date(),
        isUpdate: true,
        dynamicSalaryComponents: data.dynamicSalaryComponents,
        legacyAllowances: {
          allowancePosition: data.allowancePosition,
          allowanceTransport: data.allowanceTransport,
          allowanceCommunication: data.allowanceCommunication,
          allowanceOther: data.allowanceOther,
          allowanceOtherNote: data.allowanceOtherNote,
        },
      });
    }

    // Jika atasan langsung berubah:
    if (isManagerChanged) {
      // 1. Notifikasi in-app langsung ke staf bersangkutan
      if (current.userId) {
        const managerTitle = newManager
          ? `${newManager.fullName}${newManager.currentPosition?.title ? ` (${newManager.currentPosition.title})` : ""}`
          : "belum ditentukan";

        await tx.notification.create({
          data: {
            userId: current.userId,
            title: "Pembaruan Atasan Langsung",
            message: newManager
              ? `Atasan langsung Anda telah diperbarui menjadi ${managerTitle}. Seluruh koordinasi dan proses evaluasi kinerja kini terhubung ke atasan baru.`
              : "Atasan langsung Anda telah dinonaktifkan/dikosongkan oleh tim HR.",
            type: "INFO",
            category: "EMPLOYEE",
            link: "/profil",
            isRead: false,
          },
        });
      }

      // 2. Notifikasi in-app ke atasan baru (jika memiliki akun login aktif)
      if (newManager?.userId) {
        await tx.notification.create({
          data: {
            userId: newManager.userId,
            title: "Penetapan Anggota Tim Baru",
            message: `${updated.fullName} kini telah ditetapkan berada di bawah supervisi/koordinasi Anda.`,
            type: "INFO",
            category: "EMPLOYEE",
            link: `/karyawan/${updated.id}`,
            isRead: false,
          },
        });
      }

      // 3. Sinkronkan reviewerId pada evaluasi kinerja (PerformanceReview) yang masih berjalan (DRAFT / SELF_REVIEW pada periode OPEN)
      if (normalizedNewManagerId) {
        await tx.performanceReview.updateMany({
          where: {
            employeeId: updated.id,
            status: { in: ["DRAFT", "SELF_REVIEW"] },
            period: { status: "OPEN" },
          },
          data: {
            reviewerId: normalizedNewManagerId,
          },
        });
      }
    }

    // Sinkronkan status aktif akun login hanya saat transisi masuk/keluar RESIGNED/TERMINATED
    // agar pemblokiran akun oleh Admin IT tidak tertimpa saat HR memperbarui profil rutin.
    const wasOffboarded = isOffboardingStatus(current.status);
    const willBeOffboarded = isOffboardingStatus(data.status);

    if (current.userId && wasOffboarded !== willBeOffboarded) {
      await tx.user.update({
        where: { id: current.userId },
        data: { isActive: !willBeOffboarded },
      });
      if (willBeOffboarded) {
        await tx.session.deleteMany({
          where: { userId: current.userId },
        });
      }
    }

    if (!wasOffboarded && willBeOffboarded) {
      await notifyAdminItOnEmployeeOffboarding(tx, {
        employeeId: updated.id,
        fullName: updated.fullName,
        employeeNo: updated.employeeNo,
        status: data.status,
      });
    }

    // Write audit log
    await writeAudit(
      {
        actorUserId: actor.id,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "Employee",
        entityId: updated.id,
        before: {
          fullName: current.fullName,
          workEmail: current.workEmail,
          ...(syncedLoginEmailBefore !== null ? { loginEmail: syncedLoginEmailBefore } : {}),
          status: current.status,
          departmentId: current.currentDepartmentId,
          positionId: current.currentPositionId,
          managerId: current.managerId,
          ptkpStatus: current.ptkpStatus,
          taxMethod: current.taxMethod,
          timesheetEnabled: current.timesheetEnabled,
        },
        after: {
          fullName: updated.fullName,
          workEmail: updated.workEmail,
          ...(syncedLoginEmailAfter !== null ? { loginEmail: syncedLoginEmailAfter } : {}),
          status: updated.status,
          departmentId: updated.currentDepartmentId,
          positionId: updated.currentPositionId,
          managerId: updated.managerId,
          ptkpStatus: updated.ptkpStatus,
          taxMethod: updated.taxMethod,
          timesheetEnabled: updated.timesheetEnabled,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return updated;
  });

  return result;
}

export async function deleteEmployee(id: string, actor: ActorContext) {
  const current = await prisma.employee.findUnique({
    where: { id },
  });

  if (!current) {
    throw new Error("Data pegawai tidak ditemukan.");
  }

  const result = await prisma.$transaction(async (tx) => {
    // Nonaktifkan pegawai: ubah status menjadi TERMINATED dan pertahankan arsip (deletedAt tetap null)
    const updated = await tx.employee.update({
      where: { id },
      data: {
        status: "TERMINATED",
        deletedAt: null,
      },
    });

    // Terminate seluruh kontrak aktif yang sedang berjalan
    await tx.employmentContract.updateMany({
      where: { employeeId: id, status: "ACTIVE" },
      data: {
        status: "TERMINATED",
        endDate: new Date(),
      },
    });

    // Nonaktifkan akses login & cabut seluruh sesi aktif pengguna terkait jika ada
    if (current.userId) {
      await tx.user.update({
        where: { id: current.userId },
        data: { isActive: false },
      });
      await tx.session.deleteMany({
        where: { userId: current.userId },
      });
    }

    await notifyAdminItOnEmployeeOffboarding(tx, {
      employeeId: id,
      fullName: current.fullName,
      employeeNo: current.employeeNo,
      status: "TERMINATED",
    });

    // Write audit log
    await writeAudit(
      {
        actorUserId: actor.id,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "Employee",
        entityId: id,
        before: {
          fullName: current.fullName,
          employeeNo: current.employeeNo,
          status: current.status,
        },
        after: {
          status: updated.status,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return updated;
  });

  return result;
}

export async function reactivateEmployee(id: string, actor: ActorContext) {
  const current = await prisma.employee.findUnique({
    where: { id },
    include: { user: true },
  });

  if (!current) {
    throw new Error("Data pegawai tidak ditemukan.");
  }

  const result = await prisma.$transaction(async (tx) => {
    // Aktifkan kembali pegawai: ubah status menjadi ACTIVE dan bersihkan deletedAt
    const updated = await tx.employee.update({
      where: { id },
      data: {
        status: "ACTIVE",
        deletedAt: null,
      },
    });

    // Pulihkan status kontrak terakhir jika berstatus TERMINATED
    const latestContract = await tx.employmentContract.findFirst({
      where: { employeeId: id },
      orderBy: { startDate: "desc" },
    });

    if (latestContract && latestContract.status === "TERMINATED") {
      await tx.employmentContract.update({
        where: { id: latestContract.id },
        data: {
          status: "ACTIVE",
          endDate: latestContract.type === "PERMANENT" ? null : latestContract.endDate,
        },
      });
    }

    // Aktifkan kembali akses login pengguna jika ada
    if (current.userId) {
      await tx.user.update({
        where: { id: current.userId },
        data: { isActive: true },
      });
    }

    // Write audit log
    await writeAudit(
      {
        actorUserId: actor.id,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "Employee",
        entityId: id,
        before: {
          fullName: current.fullName,
          employeeNo: current.employeeNo,
          status: current.status,
          deletedAt: current.deletedAt,
        },
        after: {
          status: updated.status,
          deletedAt: updated.deletedAt,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return updated;
  });

  return result;
}

export async function unmaskSensitiveField(
  employeeId: string,
  field: "nik" | "npwp" | "bankAccount" | "passportKitas" | "bpjsKes" | "bpjsTk",
  actor: ActorContext,
) {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      nikEnc: true,
      npwpEnc: true,
      bankAccountEnc: true,
      passportKitasEnc: true,
      bpjsKesNoEnc: true,
      bpjsTkNoEnc: true,
      deletedAt: true,
    },
  });

  if (!employee || employee.deletedAt) {
    throw new Error("Data pegawai tidak ditemukan.");
  }

  let rawEncrypted: string | null = null;
  let fieldLabel = "";

  if (field === "nik") {
    rawEncrypted = employee.nikEnc;
    fieldLabel = "NIK";
  } else if (field === "npwp") {
    rawEncrypted = employee.npwpEnc;
    fieldLabel = "NPWP";
  } else if (field === "bankAccount") {
    rawEncrypted = employee.bankAccountEnc;
    fieldLabel = "Nomor Rekening Bank";
  } else if (field === "passportKitas") {
    rawEncrypted = employee.passportKitasEnc;
    fieldLabel = "No. Paspor / KITAS";
  } else if (field === "bpjsKes") {
    rawEncrypted = employee.bpjsKesNoEnc;
    fieldLabel = "No. BPJS Kesehatan";
  } else if (field === "bpjsTk") {
    rawEncrypted = employee.bpjsTkNoEnc;
    fieldLabel = "No. BPJS Ketenagakerjaan";
  }

  if (!rawEncrypted) {
    return { decryptedValue: "-" };
  }

  const decryptedValue = decryptField(rawEncrypted);

  // Write audit log for sensitive viewing
  await writeAudit({
    actorUserId: actor.id,
    actorEmail: actor.email,
    app: "hris",
    action: "VIEW_SENSITIVE",
    entityType: "Employee",
    entityId: employee.id,
    before: {
      fieldAccessed: fieldLabel,
      employeeNo: employee.employeeNo,
      employeeName: employee.fullName,
    },
    ip: actor.ip,
    userAgent: actor.userAgent,
  });

  return { decryptedValue };
}

export async function attachContractDocument(
  input: AttachContractDocumentInput,
  actor: ActorContext,
) {
  const contract = await prisma.employmentContract.findUnique({
    where: { id: input.contractId },
    include: { employee: true },
  });

  if (!contract || contract.employeeId !== input.employeeId) {
    throw new Error("Data kontrak kerja pegawai tidak ditemukan.");
  }

  const updatedContract = await prisma.$transaction(async (tx) => {
    const updated = await tx.employmentContract.update({
      where: { id: input.contractId },
      data: {
        documentKey: input.documentKey,
        notes:
          input.notes !== undefined && input.notes !== null
            ? input.notes
            : contract.notes,
      },
    });

    await writeAudit(
      {
        actorUserId: actor.id,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "EmploymentContract",
        entityId: contract.id,
        before: {
          documentKey: contract.documentKey,
          notes: contract.notes,
        },
        after: {
          documentKey: updated.documentKey,
          notes: updated.notes,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      },
      tx,
    );

    return updated;
  });

  return updatedContract;
}
