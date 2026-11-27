import { z } from "zod";
import { JobFormSchema } from "../../lib/recruitment-constants";
import {
  candidateWorkExperienceInputSchema,
  EDUCATION_LEVEL_VALUES,
} from "./talent-pool.schema";

/**
 * Membangun skema validasi Zod dinamis dari konfigurasi `JobOpening.formSchema`
 * untuk memvalidasi kiriman pelamar dari `/lamar/[slug]` secara ketat di server.
 */
export function buildPublicApplyValidator(formSchema: JobFormSchema) {
  const { builtInFields, optionalFields, customQuestions } = formSchema;

  const baseSchema = z.object({
    fullName: z.string().trim().min(2, "Lengkapi kolom bertanda bintang untuk melanjutkan.").max(150),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Alamat email belum tepat. Periksa lagi penulisannya.")
      .max(200),
    phone: builtInFields.phoneRequired
      ? z.string().trim().min(6, "Nomor telepon wajib diisi.").max(40)
      : z.string().trim().max(40).optional().nullable(),
    domicileCity: builtInFields.domicileRequired
      ? z.string().trim().min(2, "Kota domisili wajib diisi.").max(100)
      : z.string().trim().max(100).optional().nullable(),
    highestEducation: builtInFields.educationRequired
      ? z.enum(EDUCATION_LEVEL_VALUES, {
          errorMap: () => ({ message: "Pendidikan terakhir wajib dipilih." }),
        })
      : z.enum(EDUCATION_LEVEL_VALUES).optional().nullable().or(z.literal("")),
    institution: builtInFields.educationRequired
      ? z.string().trim().min(2, "Nama institusi/universitas wajib diisi.").max(150)
      : z.string().trim().max(150).optional().nullable(),
    major: z.string().trim().max(150).optional().nullable(),
    graduationYear: z.coerce.number().int().min(1960).max(2100).optional().nullable(),
    yearsOfExperience: z.coerce.number().int().min(0).max(60).optional().nullable(),
    currentTitle: builtInFields.currentPositionRequired
      ? z.string().trim().min(2, "Posisi saat ini / terakhir wajib diisi.").max(150)
      : z.string().trim().max(150).optional().nullable(),
    currentCompany: z.string().trim().max(150).optional().nullable(),
    linkedinUrl: optionalFields.linkedin
      ? z
          .string()
          .trim()
          .url("Tautan LinkedIn tidak valid.")
          .max(300)
          .optional()
          .nullable()
          .or(z.literal(""))
      : z.string().trim().max(300).optional().nullable(),
    portfolioUrl: optionalFields.portfolio
      ? z
          .string()
          .trim()
          .url("Tautan portofolio tidak valid.")
          .max(300)
          .optional()
          .nullable()
          .or(z.literal(""))
      : z.string().trim().max(300).optional().nullable(),
    salaryExpectation: optionalFields.salaryExpectation
      ? z.string().trim().max(100).optional().nullable()
      : z.string().trim().max(100).optional().nullable(),
    availableStartDate: optionalFields.availableStartDate
      ? z.string().trim().max(60).optional().nullable()
      : z.string().trim().max(60).optional().nullable(),
    skills: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
    domains: z.array(z.string().trim().min(1).max(60)).max(15).optional().default([]),
    workExperiences: z.array(candidateWorkExperienceInputSchema).max(10).optional().default([]),
    consent: z.literal(true, {
      errorMap: () => ({
        message: "Centang persetujuan di bawah untuk mengirim lamaran.",
      }),
    }),
    customAnswers: z.record(z.string(), z.unknown()).optional().default({}),
  });

  return baseSchema.superRefine((data, ctx) => {
    for (const q of customQuestions) {
      const val = data.customAnswers?.[q.id];
      if (!q.required) continue;

      const isEmpty =
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "") ||
        (Array.isArray(val) && val.length === 0);

      if (isEmpty) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customAnswers", q.id],
          message: `Pertanyaan "${q.label}" wajib diisi.`,
        });
      }
    }
  });
}
