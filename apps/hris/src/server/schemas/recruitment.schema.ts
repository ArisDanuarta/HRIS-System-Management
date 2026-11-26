import { z } from "zod";
import {
  CUSTOM_QUESTION_TYPES,
  DEFAULT_JOB_FORM_SCHEMA,
  JobFormSchema,
} from "../../lib/recruitment-constants";

export const DOC_CATEGORY_ENUM = z.enum([
  "CV",
  "EXPERIENCE_LETTER",
  "DIPLOMA",
  "CERTIFICATE",
  "PORTFOLIO",
  "OTHER",
]);

export const customQuestionSchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(2, "Pertanyaan minimal 2 karakter.").max(300),
  type: z.enum(CUSTOM_QUESTION_TYPES),
  required: z.boolean().default(false),
  placeholder: z.string().trim().max(150).optional(),
  options: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
});

export const jobFormSchemaValidator = z.object({
  builtInFields: z.object({
    phoneRequired: z.boolean().default(true),
    domicileRequired: z.boolean().default(true),
    educationRequired: z.boolean().default(true),
    currentPositionRequired: z.boolean().default(false),
  }),
  optionalFields: z.object({
    linkedin: z.boolean().default(true),
    portfolio: z.boolean().default(false),
    salaryExpectation: z.boolean().default(false),
    availableStartDate: z.boolean().default(true),
  }),
  customQuestions: z
    .array(customQuestionSchema)
    .max(8, "Pertanyaan tambahan maksimal 8 butir.")
    .default([]),
  documents: z.object({
    maxFileSizeMb: z.coerce.number().int().min(1).max(25).default(10),
    maxFilesCount: z.coerce.number().int().min(1).max(10).default(6),
    enabledCategories: z
      .array(DOC_CATEGORY_ENUM)
      .min(1)
      .refine((arr) => arr.includes("CV"), "Kategori CV wajib diaktifkan."),
    requiredCategories: z
      .array(DOC_CATEGORY_ENUM)
      .min(1)
      .refine((arr) => arr.includes("CV"), "CV harus bersifat wajib."),
  }),
});

export function normalizeJobFormSchema(raw: unknown): JobFormSchema {
  const parsed = jobFormSchemaValidator.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_JOB_FORM_SCHEMA;
}

export const jobSlugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createJobOpeningSchema = z.object({
  title: z.string().trim().min(3, "Judul lowongan minimal 3 karakter.").max(150),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(jobSlugRegex, "Slug hanya boleh huruf kecil, angka, dan tanda hubung.")
    .max(100)
    .optional()
    .or(z.literal("")),
  departmentId: z.string().uuid().optional().nullable().or(z.literal("")),
  employmentType: z.string().trim().max(80).optional().nullable(),
  location: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(15000).optional().nullable(),
  requirements: z.string().trim().max(15000).optional().nullable(),
  closesAt: z.string().trim().optional().nullable().or(z.literal("")),
  formSchema: jobFormSchemaValidator.optional(),
});

export const updateJobOpeningSchema = createJobOpeningSchema.extend({
  id: z.string().uuid("ID lowongan tidak valid."),
});

export const changeJobStatusSchema = z.object({
  id: z.string().uuid("ID lowongan tidak valid."),
  status: z.enum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"]),
});

export const emailTemplateItemSchema = z.object({
  subject: z.string().trim().min(3, "Subjek template minimal 3 karakter.").max(200),
  body: z.string().trim().min(10, "Isi template minimal 10 karakter.").max(10000),
});

export const updateRecruitmentSettingsSchema = z.object({
  retentionYears: z.coerce.number().int().min(1).max(10),
  consentText: z.string().trim().min(20, "Teks persetujuan minimal 20 karakter.").max(2000),
  bumpConsentVersion: z.boolean().optional().default(false),
  contactEmail: z.string().trim().email("Alamat email kontak tidak valid.").max(200),
  emailTemplates: z.object({
    received: emailTemplateItemSchema,
    interview: emailTemplateItemSchema,
    rejected: emailTemplateItemSchema,
    outreach: emailTemplateItemSchema,
  }),
  defaultPositions: z.array(z.string().trim().min(2).max(120)).max(50),
});

export type CreateJobOpeningInput = z.infer<typeof createJobOpeningSchema>;
export type UpdateJobOpeningInput = z.infer<typeof updateJobOpeningSchema>;
export type UpdateRecruitmentSettingsInput = z.infer<typeof updateRecruitmentSettingsSchema>;
