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
    workHistory: z.boolean().default(true),
    skillsAndDomains: z.boolean().default(true),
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

export const APPLICATION_STAGE_ENUM = z.enum([
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
]);

export const applicationListFilterSchema = z.object({
  jobOpeningId: z.string().trim().optional().default("ALL"),
  stage: z.string().trim().optional().default("ALL"),
  assignedReviewerId: z.string().trim().optional().default("ALL"),
  unreadOnly: z.boolean().optional().default(false),
  includeArchived: z.boolean().optional().default(false),
  q: z.string().trim().max(150).optional().default(""),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(120),
});

export type ApplicationListFilterInput = z.infer<typeof applicationListFilterSchema>;

export const changeApplicationStageSchema = z
  .object({
    applicationId: z.string().uuid("ID lamaran tidak valid."),
    stage: APPLICATION_STAGE_ENUM,
    outcomeReason: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.stage === "REJECTED" && (!data.outcomeReason || data.outcomeReason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["outcomeReason"],
        message: "Pilih atau tuliskan alasan saat memindahkan ke tahap Tidak Lanjut.",
      });
    }
  });

export const bulkChangeApplicationStageSchema = z
  .object({
    applicationIds: z
      .array(z.string().uuid("ID lamaran tidak valid."))
      .min(1, "Pilih minimal satu lamaran.")
      .max(100, "Maksimal 100 lamaran dalam satu perubahan massal."),
    stage: APPLICATION_STAGE_ENUM,
    outcomeReason: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.stage === "REJECTED" && (!data.outcomeReason || data.outcomeReason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["outcomeReason"],
        message: "Pilih atau tuliskan alasan saat memindahkan ke tahap Tidak Lanjut.",
      });
    }
  });

export const updateApplicationNotesSchema = z.object({
  applicationId: z.string().uuid("ID lamaran tidak valid."),
  internalNotes: z.string().trim().max(5000).nullable(),
});

export const scheduleInterviewSchema = z.object({
  applicationId: z.string().uuid("ID lamaran tidak valid."),
  scheduledAt: z.string().trim().min(4, "Waktu wawancara wajib diisi."),
  interviewerId: z.string().uuid("Pilih pewawancara yang valid."),
  notes: z.string().trim().max(3000).optional().nullable(),
  score: z.coerce.number().min(0).max(100).optional().nullable(),
  moveToInterviewStage: z.boolean().optional().default(true),
});

export const sendApplicationEmailSchema = z.object({
  applicationId: z.string().uuid("ID lamaran tidak valid."),
  templateKey: z.enum(["received", "interview", "rejected", "outreach", "custom"]),
  subject: z.string().trim().min(3, "Subjek email minimal 3 karakter.").max(200),
  body: z.string().trim().min(10, "Isi email minimal 10 karakter.").max(10000),
  replyToMode: z
    .enum(["ORGANIZATION_HR", "SENDER_PERSONAL", "NO_REPLY"])
    .optional()
    .default("ORGANIZATION_HR"),
});

export const assignApplicationReviewerSchema = z.object({
  applicationId: z.string().uuid("ID lamaran tidak valid."),
  reviewerId: z.string().uuid("Pilih atasan peninjau yang valid.").nullable(),
  moveToScreeningIfApplied: z.boolean().optional().default(true),
});

export const bulkAssignApplicationReviewerSchema = z.object({
  applicationIds: z
    .array(z.string().uuid("ID lamaran tidak valid."))
    .min(1, "Pilih minimal satu lamaran.")
    .max(100, "Maksimal 100 lamaran dalam satu penugasan massal."),
  reviewerId: z.string().uuid("Pilih atasan peninjau yang valid.").nullable(),
  moveToScreeningIfApplied: z.boolean().optional().default(true),
});

export type ChangeApplicationStageInput = z.infer<typeof changeApplicationStageSchema>;
export type BulkChangeApplicationStageInput = z.infer<typeof bulkChangeApplicationStageSchema>;
export type UpdateApplicationNotesInput = z.infer<typeof updateApplicationNotesSchema>;
export type ScheduleInterviewInput = z.infer<typeof scheduleInterviewSchema>;
export type SendApplicationEmailInput = z.input<typeof sendApplicationEmailSchema>;
export type AssignApplicationReviewerInput = z.input<typeof assignApplicationReviewerSchema>;
export type BulkAssignApplicationReviewerInput = z.input<typeof bulkAssignApplicationReviewerSchema>;
