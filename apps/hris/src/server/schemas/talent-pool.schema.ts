import { z } from "zod";
import {
  CANDIDATE_DOC_CATEGORIES,
  MAX_BULK_EMAIL_RECIPIENTS,
  MAX_ZIP_EXPORT_PROFILES,
} from "../../lib/talent-pool-constants";

export const EDUCATION_LEVEL_VALUES = [
  "SD",
  "SMP",
  "SMA_SMK",
  "D3",
  "D4",
  "S1",
  "S2",
  "S3",
  "OTHER",
] as const;

export const CANDIDATE_AVAILABILITY_VALUES = [
  "AVAILABLE",
  "SHORTLISTED",
  "HIRED",
  "NOT_AVAILABLE",
  "ARCHIVED",
] as const;

export const CONTACT_CHANNEL_VALUES = ["EMAIL", "WHATSAPP", "PHONE", "OTHER"] as const;

export const CONTACT_OUTCOME_VALUES = [
  "INTERESTED",
  "NOT_INTERESTED",
  "NO_RESPONSE",
  "FOLLOW_UP",
] as const;

export const talentPoolFilterSchema = z.object({
  q: z.string().trim().max(200).optional().default(""),
  source: z.enum(["ALL", "CANDIDATE", "EMPLOYEE", "ALUMNI"]).optional().default("ALL"),
  education: z.enum(["ALL", "D3", "D4", "S1", "S2", "S3"]).optional().default("ALL"),
  experienceBucket: z
    .enum(["ALL", "LT1", "1_3", "3_5", "GT5"])
    .optional()
    .default("ALL"),
  skills: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  domains: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  docCategories: z.array(z.string().trim().min(1)).max(10).optional().default([]),
  status: z.string().trim().optional().default("ALL"),
  contactStatus: z
    .enum(["ALL", "NEVER", "CONTACTED", "DO_NOT_CONTACT"])
    .optional()
    .default("ALL"),
  retentionFilter: z
    .enum(["ALL", "EXPIRING_30D", "EXPIRED"])
    .optional()
    .default("ALL"),
  lastApplicationResult: z
    .enum(["ALL", "APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED"])
    .optional()
    .default("ALL"),
  appliedEver: z.enum(["ALL", "YES", "NO"]).optional().default("ALL"),
  sortBy: z.enum(["RECENT", "EXPERIENCE_DESC", "RELEVANCE"]).optional().default("RECENT"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export type TalentPoolFilterInput = z.infer<typeof talentPoolFilterSchema>;

export const candidateWorkExperienceInputSchema = z.object({
  companyName: z.string().trim().min(2, "Nama instansi/perusahaan minimal 2 karakter.").max(150),
  jobTitle: z.string().trim().min(2, "Jabatan minimal 2 karakter.").max(150),
  startDate: z.string().trim().optional().nullable(),
  endDate: z.string().trim().optional().nullable(),
  isCurrent: z.boolean().optional().default(false),
  description: z.string().trim().max(2000).optional().nullable(),
});

export const createCandidateSchema = z.object({
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(150),
  email: z.string().trim().toLowerCase().email("Alamat email tidak valid.").max(200),
  phone: z.string().trim().max(40).optional().nullable(),
  headline: z.string().trim().max(200).optional().nullable(),
  currentTitle: z.string().trim().max(150).optional().nullable(),
  currentCompany: z.string().trim().max(150).optional().nullable(),
  domicileCity: z.string().trim().max(100).optional().nullable(),
  highestEducation: z.enum(EDUCATION_LEVEL_VALUES).optional().nullable(),
  institution: z.string().trim().max(150).optional().nullable(),
  major: z.string().trim().max(150).optional().nullable(),
  graduationYear: z.coerce.number().int().min(1960).max(2100).optional().nullable(),
  yearsOfExperience: z.coerce.number().int().min(0).max(60).optional().nullable(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  domains: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  source: z.string().trim().max(100).optional().nullable(),
  linkedinUrl: z
    .string()
    .trim()
    .url("Tautan LinkedIn tidak valid.")
    .max(300)
    .optional()
    .nullable()
    .or(z.literal("")),
  portfolioUrl: z
    .string()
    .trim()
    .url("Tautan portofolio tidak valid.")
    .max(300)
    .optional()
    .nullable()
    .or(z.literal("")),
  availabilityStatus: z
    .enum(CANDIDATE_AVAILABILITY_VALUES)
    .optional()
    .default("AVAILABLE"),
  notes: z.string().trim().max(5000).optional().nullable(),
  consentAttested: z.boolean().optional().default(false),
  workExperiences: z.array(candidateWorkExperienceInputSchema).max(20).optional().default([]),
});

export type CreateCandidateInput = z.infer<typeof createCandidateSchema>;

export const updateCandidateSchema = z.object({
  id: z.string().uuid("ID pelamar tidak valid."),
  fullName: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().toLowerCase().email().max(200).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  headline: z.string().trim().max(200).optional().nullable(),
  currentTitle: z.string().trim().max(150).optional().nullable(),
  currentCompany: z.string().trim().max(150).optional().nullable(),
  domicileCity: z.string().trim().max(100).optional().nullable(),
  highestEducation: z.enum(EDUCATION_LEVEL_VALUES).optional().nullable(),
  institution: z.string().trim().max(150).optional().nullable(),
  major: z.string().trim().max(150).optional().nullable(),
  graduationYear: z.coerce.number().int().min(1960).max(2100).optional().nullable(),
  yearsOfExperience: z.coerce.number().int().min(0).max(60).optional().nullable(),
  skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  domains: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  source: z.string().trim().max(100).optional().nullable(),
  linkedinUrl: z
    .string()
    .trim()
    .url("Tautan LinkedIn tidak valid.")
    .max(300)
    .optional()
    .nullable()
    .or(z.literal("")),
  portfolioUrl: z
    .string()
    .trim()
    .url("Tautan portofolio tidak valid.")
    .max(300)
    .optional()
    .nullable()
    .or(z.literal("")),
  availabilityStatus: z.enum(CANDIDATE_AVAILABILITY_VALUES).optional(),
  notes: z.string().trim().max(5000).optional().nullable(),
  consentAttested: z.boolean().optional(),
});

export type UpdateCandidateInput = z.infer<typeof updateCandidateSchema>;

export const candidateDocumentMetaSchema = z.object({
  candidateId: z.string().uuid("ID pelamar tidak valid."),
  category: z.enum(CANDIDATE_DOC_CATEGORIES),
  title: z.string().trim().min(2, "Judul berkas minimal 2 karakter.").max(150),
});

export const addWorkExperienceSchema = candidateWorkExperienceInputSchema.extend({
  candidateId: z.string().uuid("ID pelamar tidak valid."),
});

export const createContactLogSchema = z.object({
  candidateId: z.string().uuid("ID pelamar tidak valid."),
  channel: z.enum(CONTACT_CHANNEL_VALUES),
  subject: z.string().trim().max(200).optional().nullable(),
  summary: z.string().trim().min(3, "Ringkasan percakapan minimal 3 karakter.").max(3000),
  outcome: z.enum(CONTACT_OUTCOME_VALUES).optional().nullable(),
});

export const sendCandidateEmailSchema = z.object({
  candidateId: z.string().uuid("ID pelamar tidak valid."),
  subject: z.string().trim().min(3, "Subjek email minimal 3 karakter.").max(200),
  body: z.string().trim().min(5, "Isi email minimal 5 karakter.").max(10000),
  outcome: z.enum(CONTACT_OUTCOME_VALUES).optional().nullable(),
  replyToMode: z
    .enum(["ORGANIZATION_HR", "SENDER_PERSONAL", "NO_REPLY"])
    .optional()
    .default("ORGANIZATION_HR"),
});

export const bulkEmailCandidatesSchema = z.object({
  candidateIds: z
    .array(z.string().uuid())
    .min(1, "Pilih minimal satu pelamar.")
    .max(
      MAX_BULK_EMAIL_RECIPIENTS,
      `Satu kali pengiriman maksimal ${MAX_BULK_EMAIL_RECIPIENTS} penerima.`,
    ),
  subject: z.string().trim().min(3, "Subjek email minimal 3 karakter.").max(200),
  body: z.string().trim().min(5, "Isi email minimal 5 karakter.").max(10000),
  positionLabel: z.string().trim().max(150).optional().nullable(),
  replyToMode: z
    .enum(["ORGANIZATION_HR", "SENDER_PERSONAL", "NO_REPLY"])
    .optional()
    .default("ORGANIZATION_HR"),
});

export const toggleDoNotContactSchema = z.object({
  candidateId: z.string().uuid("ID pelamar tidak valid."),
  doNotContact: z.boolean(),
  reason: z.string().trim().max(500).optional().nullable(),
});

export const zipExportRequestSchema = z.object({
  items: z
    .array(
      z.object({
        sourceType: z.enum(["CANDIDATE", "EMPLOYEE"]),
        id: z.string().uuid(),
      }),
    )
    .min(1, "Pilih minimal satu profil untuk diunduh.")
    .max(
      MAX_ZIP_EXPORT_PROFILES,
      `Satu kali unduhan maksimal ${MAX_ZIP_EXPORT_PROFILES} profil.`,
    ),
});
