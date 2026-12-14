import { z } from "zod";
import { isPspkWorkEmail, normalizeOptionalEmail } from "@pspk/shared";

export const EmployeeStatusEnum = z.enum([
  "ACTIVE",
  "PROBATION",
  "ON_LEAVE",
  "RESIGNED",
  "TERMINATED",
]);

export const GenderEnum = z.enum(["MALE", "FEMALE"]);

export const MaritalStatusEnum = z.enum(["SINGLE", "MARRIED", "DIVORCED", "WIDOWED"]);

export const EmploymentTypeEnum = z.enum(["PERMANENT", "FIXED_TERM", "PART_TIME_PROJECT"]);

export const AccountRoleEnum = z.enum(["staff", "manager", "admin_hr", "admin_it"]);

export const PtkpStatusEnum = z.enum([
  "TK_0",
  "TK_1",
  "TK_2",
  "TK_3",
  "K_0",
  "K_1",
  "K_2",
  "K_3",
]);

export const TaxMethodEnum = z.enum(["GROSS", "GROSS_UP", "NETT"]);

export const dynamicSalaryComponentInputSchema = z.object({
  id: z.string().optional(),
  componentId: z.string().min(1, "Komponen gaji wajib dipilih"),
  valueType: z.enum(["AMOUNT", "PERCENT"]).default("AMOUNT"),
  amount: z.coerce.number().min(0, "Nominal komponen tidak boleh negatif"),
  effectiveFrom: z.string().optional().nullable().or(z.literal("")),
  effectiveTo: z.string().optional().nullable().or(z.literal("")),
  note: z.string().max(300, "Catatan maksimal 300 karakter").optional().nullable().or(z.literal("")),
});

export type DynamicSalaryComponentInput = z.infer<typeof dynamicSalaryComponentInputSchema>;

export const employeeFamilyMemberInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, "Nama anggota keluarga wajib diisi"),
  relation: z.string().min(1, "Pilih hubungan keluarga"),
  birthDate: z.string().optional().nullable().or(z.literal("")),
  phone: z.string().optional().nullable().or(z.literal("")),
  isDependent: z.boolean().optional().default(false),
  notes: z.string().optional().nullable().or(z.literal("")),
});

export const employeeEducationInputSchema = z.object({
  id: z.string().optional(),
  level: z.string().min(1, "Pilih jenjang pendidikan"),
  institution: z.string().min(1, "Nama institusi/kampus wajib diisi"),
  major: z.string().optional().nullable().or(z.literal("")),
  graduationYear: z.coerce.number().optional().nullable(),
  gpa: z.string().optional().nullable().or(z.literal("")),
});

export const employeeTrainingInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, "Nama pelatihan/sertifikasi wajib diisi"),
  participationType: z.string().optional().nullable().or(z.literal("")),
  startDate: z.string().optional().nullable().or(z.literal("")),
  endDate: z.string().optional().nullable().or(z.literal("")),
  duration: z.string().optional().nullable().or(z.literal("")),
  location: z.string().optional().nullable().or(z.literal("")),
  organizer: z.string().optional().nullable().or(z.literal("")),
});

export const employeeWorkExperienceInputSchema = z.object({
  id: z.string().optional(),
  companyName: z.string().min(1, "Nama perusahaan wajib diisi"),
  jobTitle: z.string().min(1, "Jabatan wajib diisi"),
  startDate: z.string().min(1, "Tanggal mulai kerja wajib diisi"),
  endDate: z.string().optional().nullable().or(z.literal("")),
  reasonForLeaving: z.string().optional().nullable().or(z.literal("")),
  description: z.string().optional().nullable().or(z.literal("")),
});

export const baseEmployeeSchema = z.object({
  fullName: z.string().min(3, "Nama lengkap minimal 3 karakter"),
  nickname: z.string().optional(),
  hasWorkEmail: z.boolean().optional(),
  workEmail: z.string().trim().optional().nullable().or(z.literal("")),
  personalEmail: z.string().trim().optional().nullable().or(z.literal("")),
  phone: z.string().optional(),
  birthDate: z.string().optional(),
  birthPlace: z.string().optional(),
  gender: GenderEnum.optional(),
  maritalStatus: MaritalStatusEnum.optional(),
  address: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  employeeNo: z.string().min(3, "Nomor Induk Pegawai (NIP) wajib diisi"),
  currentDepartmentId: z.string().min(1, "Pilih divisi/departemen yang valid"),
  currentPositionId: z.string().min(1, "Pilih jabatan/posisi yang valid"),
  managerId: z.string().min(1).optional().or(z.literal("")).nullable(),
  joinDate: z.string().min(1, "Tanggal mulai bergabung wajib diisi"),
  status: EmployeeStatusEnum.default("ACTIVE"),
  employmentType: EmploymentTypeEnum.default("PERMANENT"),
  employmentTypeId: z.string().min(1).optional().or(z.literal("")),
  wageType: z.enum(["MONTHLY", "HOURLY"]).optional().default("MONTHLY"),
  timesheetEnabled: z.boolean().optional().default(false),
  hourlyRate: z.coerce.number().min(0, "Tarif per jam tidak boleh negatif").optional().nullable(),
  contractStartDate: z.string().min(1, "Tanggal mulai kontrak kerja wajib diisi"),
  contractEndDate: z.string().optional().or(z.literal("")),
  baseSalary: z.coerce.number().min(0, "Gaji pokok tidak boleh negatif").optional().nullable(),
  allowancePosition: z.coerce.number().min(0, "Tunjangan jabatan tidak boleh negatif").optional().default(0),
  allowanceTransport: z.coerce.number().min(0, "Tunjangan transportasi tidak boleh negatif").optional().default(0),
  allowanceCommunication: z.coerce.number().min(0, "Tunjangan komunikasi tidak boleh negatif").optional().default(0),
  allowanceOther: z.coerce.number().min(0, "Tunjangan lainnya tidak boleh negatif").optional().default(0),
  allowanceOtherNote: z.string().optional().or(z.literal("")),
  gradeOverrideId: z.string().optional().nullable().or(z.literal("")),
  dynamicSalaryComponents: z.array(dynamicSalaryComponentInputSchema).optional(),
  syncSalaryComponents: z.boolean().optional(),
  contractNotes: z.string().optional(),
  contractNumber: z
    .string()
    .max(100, "Nomor kontrak maksimal 100 karakter")
    .optional()
    .nullable()
    .or(z.literal("")),
  contractDocumentKey: z.string().optional().nullable().or(z.literal("")),
  nik: z.string().max(20, "NIK maksimal 20 digit").optional().or(z.literal("")),
  npwp: z.string().max(25, "NPWP maksimal 25 digit").optional().or(z.literal("")),
  ptkpStatus: PtkpStatusEnum.default("TK_0"),
  taxMethod: TaxMethodEnum.default("GROSS"),
  bankName: z.string().optional(),
  bankAccount: z.string().optional(),
  bankAccountName: z.string().optional(),
  passportKitas: z.string().max(50).optional().or(z.literal("")),
  bpjsKesehatanNo: z.string().max(25).optional().or(z.literal("")),
  bpjsKetenagakerjaanNo: z.string().max(25).optional().or(z.literal("")),
  citizenship: z.enum(["WNI", "WNA"]).optional().default("WNI"),
  religion: z.string().optional().or(z.literal("")),
  bloodType: z.string().optional().or(z.literal("")),
  motherName: z.string().optional().or(z.literal("")),
  landlinePhone: z.string().optional().or(z.literal("")),
  emergencyContactRelation: z.string().optional().or(z.literal("")),
  workLocationId: z.string().optional().or(z.literal("")),
  legalEntityId: z.string().optional().or(z.literal("")),
  probationEndDate: z.string().optional().or(z.literal("")),
  endDate: z.string().optional().or(z.literal("")),
  addressKtp: z
    .object({
      street: z.string().default(""),
      kelurahan: z.string().optional(),
      kecamatan: z.string().optional(),
      city: z.string().optional(),
      province: z.string().optional(),
      postalCode: z.string().optional(),
    })
    .optional(),
  addressDomicile: z
    .object({
      street: z.string().default(""),
      kelurahan: z.string().optional(),
      kecamatan: z.string().optional(),
      city: z.string().optional(),
      province: z.string().optional(),
      postalCode: z.string().optional(),
    })
    .optional(),
  familyMembers: z.array(employeeFamilyMemberInputSchema).optional().default([]),
  educations: z.array(employeeEducationInputSchema).optional().default([]),
  trainings: z.array(employeeTrainingInputSchema).optional().default([]),
  workExperiences: z.array(employeeWorkExperienceInputSchema).optional().default([]),
  createUserAccount: z.boolean().optional().default(true),
  accountRole: AccountRoleEnum.optional().default("staff"),
  fromCandidateId: z.string().uuid("ID pelamar tidak valid.").optional(),
  fromApplicationId: z.string().uuid("ID lamaran tidak valid.").optional(),
});

const emailFormatValidator = z.string().email();

function validateEmployeeEmailFields(
  data: {
    hasWorkEmail?: boolean;
    workEmail?: string | null;
    personalEmail?: string | null;
  },
  ctx: z.RefinementCtx,
  options: { requirePersonalEmail: boolean },
) {
  const normalizedWork = normalizeOptionalEmail(data.workEmail);
  const normalizedPersonal = normalizeOptionalEmail(data.personalEmail);

  if (data.hasWorkEmail === true && !normalizedWork) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["workEmail"],
      message: "Email resmi @pspk.id wajib diisi apabila opsi kepemilikan email @pspk.id dicentang.",
    });
  } else if (normalizedWork) {
    if (!emailFormatValidator.safeParse(normalizedWork).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["workEmail"],
        message: "Format email kantor tidak valid",
      });
    } else if (!isPspkWorkEmail(normalizedWork)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["workEmail"],
        message: "Email kantor wajib menggunakan domain resmi @pspk.id (contoh: nama@pspk.id)",
      });
    }
  }

  if (normalizedPersonal) {
    if (!emailFormatValidator.safeParse(normalizedPersonal).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["personalEmail"],
        message: "Format email pribadi tidak valid",
      });
    } else if (isPspkWorkEmail(normalizedPersonal)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["personalEmail"],
        message: "Email pribadi tidak boleh menggunakan domain kantor @pspk.id.",
      });
    }
  } else if (options.requirePersonalEmail) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["personalEmail"],
      message: "Email pribadi aktif wajib diisi.",
    });
  } else if (!normalizedWork) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["personalEmail"],
      message: "Email pribadi aktif wajib diisi apabila pegawai tidak memiliki email @pspk.id.",
    });
  }
}

export const createEmployeeSchema = baseEmployeeSchema.superRefine((data, ctx) => {
  validateEmployeeEmailFields(data, ctx, { requirePersonalEmail: true });
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;

export const updateEmployeeSchema = baseEmployeeSchema
  .extend({
    id: z.string().min(1, "ID pegawai tidak valid"),
  })
  .superRefine((data, ctx) => {
    validateEmployeeEmailFields(data, ctx, { requirePersonalEmail: false });
  });

export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

export const unmaskFieldSchema = z.object({
  employeeId: z.string().min(1, "ID pegawai tidak valid"),
  field: z.enum(["nik", "npwp", "bankAccount", "passportKitas", "bpjsKes", "bpjsTk"], {
    errorMap: () => ({ message: "Field sensitif tidak valid" }),
  }),
});

export type UnmaskFieldInput = z.infer<typeof unmaskFieldSchema>;

export const attachContractDocumentSchema = z.object({
  contractId: z.string().min(1, "ID kontrak tidak valid"),
  employeeId: z.string().min(1, "ID pegawai tidak valid"),
  documentKey: z.string().min(1, "Kunci berkas dokumen wajib diunggah"),
  notes: z.string().max(500, "Catatan maksimal 500 karakter").optional().nullable(),
});

export type AttachContractDocumentInput = z.infer<typeof attachContractDocumentSchema>;
