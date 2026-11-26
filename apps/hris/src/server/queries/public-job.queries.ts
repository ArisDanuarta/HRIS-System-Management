import { prisma } from "@pspk/db";
import {
  DEFAULT_CONSENT_TEXT,
  DEFAULT_RECRUITMENT_CONTACT_EMAIL,
  JobFormSchema,
  RECRUITMENT_SETTING_KEYS,
} from "../../lib/recruitment-constants";
import { DEFAULT_RETENTION_YEARS } from "../../lib/talent-pool-constants";
import { normalizeJobFormSchema } from "../schemas/recruitment.schema";

export interface PublicConsentConfig {
  consentText: string;
  consentVersion: number;
  retentionYears: number;
  contactEmail: string;
}

export interface PublicJobOpeningView {
  id: string;
  slug: string;
  title: string;
  departmentName: string | null;
  employmentType: string | null;
  location: string | null;
  description: string | null;
  requirements: string | null;
  status: string;
  closesAt: Date | null;
  isExpired: boolean;
  formSchema: JobFormSchema;
  formVersion: number;
}

/**
 * Mengambil konfigurasi persetujuan UU PDP publik (tanpa data internal apa pun).
 */
export async function getPublicConsentConfig(): Promise<PublicConsentConfig> {
  const settings = await prisma.systemSetting.findMany({
    where: {
      key: {
        in: [
          RECRUITMENT_SETTING_KEYS.RETENTION_YEARS,
          RECRUITMENT_SETTING_KEYS.CONSENT_TEXT,
          RECRUITMENT_SETTING_KEYS.CONSENT_VERSION,
          RECRUITMENT_SETTING_KEYS.CONTACT_EMAIL,
        ],
      },
    },
    select: { key: true, value: true },
  });

  const map = new Map(settings.map((s) => [s.key, s.value]));
  const retentionParsed = parseInt(
    map.get(RECRUITMENT_SETTING_KEYS.RETENTION_YEARS) || "",
    10,
  );
  const versionParsed = parseInt(
    map.get(RECRUITMENT_SETTING_KEYS.CONSENT_VERSION) || "",
    10,
  );

  const retentionYears =
    !Number.isNaN(retentionParsed) && retentionParsed >= 1 && retentionParsed <= 10
      ? retentionParsed
      : DEFAULT_RETENTION_YEARS;
  const consentVersion =
    !Number.isNaN(versionParsed) && versionParsed >= 1 ? versionParsed : 1;
  const rawText = map.get(RECRUITMENT_SETTING_KEYS.CONSENT_TEXT) || DEFAULT_CONSENT_TEXT;
  const contactEmail =
    map.get(RECRUITMENT_SETTING_KEYS.CONTACT_EMAIL) || DEFAULT_RECRUITMENT_CONTACT_EMAIL;

  const renderedText = rawText
    .replace(/\{masa simpan\}/gi, `${retentionYears} tahun`)
    .replace(/\{email kontak\}/gi, contactEmail);

  return {
    consentText: renderedText,
    consentVersion,
    retentionYears,
    contactEmail,
  };
}

/**
 * Query publik khusus untuk menampilkan halaman form `/lamar/[slug]`.
 * Hanya memilih kolom publik lowongan — dilarang keras membaca data pelamar atau lamaran.
 */
export async function getPublicJobOpeningBySlug(
  slug: string,
): Promise<PublicJobOpeningView | null> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  const job = await prisma.jobOpening.findUnique({
    where: { slug: cleanSlug },
    select: {
      id: true,
      slug: true,
      title: true,
      employmentType: true,
      location: true,
      description: true,
      requirements: true,
      status: true,
      closesAt: true,
      formSchema: true,
      formVersion: true,
      department: { select: { name: true } },
    },
  });

  if (!job) return null;

  const isExpired = job.closesAt ? new Date(job.closesAt).getTime() < Date.now() : false;

  return {
    id: job.id,
    slug: job.slug,
    title: job.title,
    departmentName: job.department?.name || null,
    employmentType: job.employmentType,
    location: job.location,
    description: job.description,
    requirements: job.requirements,
    status: job.status,
    closesAt: job.closesAt,
    isExpired,
    formSchema: normalizeJobFormSchema(job.formSchema),
    formVersion: job.formVersion,
  };
}
