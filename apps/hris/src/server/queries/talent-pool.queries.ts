import { prisma, Prisma } from "@pspk/db";
import { assertCan, can, AuthContext } from "@pspk/rbac";
import { resolveEmployeeContactEmail } from "@pspk/shared";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../../lib/talent-pool-constants";
import { TalentPoolFilterInput, talentPoolFilterSchema } from "../schemas/talent-pool.schema";

export type TalentSourceType = "CANDIDATE" | "EMPLOYEE";

export interface UnifiedTalentExperiencePreview {
  companyName: string;
  jobTitle: string;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
}

export type TalentSearchMatchSource =
  | "PROFILE"
  | "WORK_EXPERIENCE"
  | "SKILLS_DOMAINS"
  | "CV_DOCUMENT";

export interface UnifiedTalentItem {
  id: string;
  sourceType: TalentSourceType;
  subSource: "CANDIDATE" | "EMPLOYEE" | "ALUMNI";
  fullName: string;
  email: string;
  phone: string | null;
  headline: string | null;
  currentRole: string | null;
  currentCompany: string | null;
  recentExperiences: UnifiedTalentExperiencePreview[];
  matchedIn: TalentSearchMatchSource[];
  matchSnippet: string | null;
  statusBadge: string;
  highestEducation: string | null;
  institution: string | null;
  major: string | null;
  yearsOfExperience: number | null;
  skills: string[];
  domains: string[];
  appliedOrLastPosition: string | null;
  lastApplicationResult: string | null;
  lastApplicationAt: Date | null;
  contactStatus: "NEVER" | "CONTACTED" | "DO_NOT_CONTACT";
  doNotContact: boolean;
  consentBasis: string | null;
  documentCount: number;
  hasCv: boolean;
  hasExperienceLetter: boolean;
  hasDiploma: boolean;
  hasCertificate: boolean;
  textUnreadableCount: number;
  retentionUntil: Date | null;
  linkedEmployeeId: string | null;
  updatedAt: Date;
}

export interface TalentPoolDirectoryResult {
  items: UnifiedTalentItem[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}

export interface TalentPoolStats {
  totalProfiles: number;
  availableCandidates: number;
  totalDocuments: number;
  completeProfiles: number;
}

export interface TalentFilterOptions {
  skills: string[];
  domains: string[];
}

export interface TalentDocumentDetail {
  id: string;
  category: string;
  title: string;
  fileName: string;
  fileKey: string;
  fileSize: number;
  mimeType: string;
  hasReadableText: boolean;
  sourceLabel: string | null;
  createdAt: Date;
}

export interface TalentWorkExperienceDetail {
  id: string;
  companyName: string;
  jobTitle: string;
  startDate: Date | null;
  endDate: Date | null;
  isCurrent: boolean;
  description: string | null;
}

export interface TalentApplicationHistoryItem {
  id: string;
  jobOpeningId: string;
  jobTitle: string;
  stage: string;
  submittedAt: Date;
  internalNotes: string | null;
  outcomeReason: string | null;
}

export interface TalentContactLogDetail {
  id: string;
  channel: string;
  subject: string | null;
  summary: string;
  outcome: string | null;
  contactedById: string;
  contactedByName: string;
  contactedAt: Date;
}

export interface TalentDetailResult {
  id: string;
  sourceType: TalentSourceType;
  subSource: "CANDIDATE" | "EMPLOYEE" | "ALUMNI";
  fullName: string;
  email: string;
  phone: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  domicileCity: string | null;
  highestEducation: string | null;
  institution: string | null;
  major: string | null;
  graduationYear: number | null;
  yearsOfExperience: number | null;
  skills: string[];
  domains: string[];
  source: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  statusBadge: string;
  notes: string | null;
  consentBasis: string | null;
  consentGivenAt: Date | null;
  doNotContact: boolean;
  doNotContactAt: Date | null;
  lastContactedAt: Date | null;
  retentionUntil: Date | null;
  linkedEmployeeId: string | null;
  linkedCandidateId: string | null;
  canViewRecruitmentNotes: boolean;
  canManage: boolean;
  canContact: boolean;
  canExport: boolean;
  canPurge: boolean;
  educations: Array<{
    id: string;
    level: string;
    institution: string;
    major: string | null;
    graduationYear: number | null;
  }>;
  workExperiences: TalentWorkExperienceDetail[];
  documents: TalentDocumentDetail[];
  applications: TalentApplicationHistoryItem[];
  contactLogs: TalentContactLogDetail[];
  updatedAt: Date;
}

type RawDirectoryRow = {
  id: string;
  source_type: string;
  sub_source: string;
  full_name: string;
  email: string;
  phone: string | null;
  headline: string | null;
  current_role: string | null;
  current_company: string | null;
  recent_experiences: unknown;
  matched_profile: boolean;
  matched_experience: boolean;
  matched_skills: boolean;
  matched_cv: boolean;
  match_snippet: string | null;
  status_badge: string;
  highest_education: string | null;
  institution: string | null;
  major: string | null;
  years_of_experience: number | null;
  skills: string[] | null;
  domains: string[] | null;
  applied_or_last_position: string | null;
  last_application_result: string | null;
  last_application_at: Date | null;
  contact_status: string;
  do_not_contact: boolean;
  consent_basis: string | null;
  document_count: number;
  has_cv: boolean;
  has_experience_letter: boolean;
  has_diploma: boolean;
  has_certificate: boolean;
  text_unreadable_count: number;
  retention_until: Date | null;
  linked_employee_id: string | null;
  updated_at: Date;
  total_count: number;
};

const SAFE_DOC_CATEGORIES_SQL = Prisma.join(
  TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES.map((c) => Prisma.sql`${c}`),
);

function parseRecentExperiences(raw: unknown): UnifiedTalentExperiencePreview[] {
  if (!Array.isArray(raw)) return [];
  const parsed: UnifiedTalentExperiencePreview[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const companyName = typeof obj.companyName === "string" ? obj.companyName.trim() : "";
    const jobTitle = typeof obj.jobTitle === "string" ? obj.jobTitle.trim() : "";
    if (!companyName && !jobTitle) continue;
    parsed.push({
      companyName: companyName || "-",
      jobTitle: jobTitle || "-",
      startDate: typeof obj.startDate === "string" ? obj.startDate : null,
      endDate: typeof obj.endDate === "string" ? obj.endDate : null,
      isCurrent: Boolean(obj.isCurrent),
    });
  }
  return parsed;
}

function buildMatchSources(
  row: Pick<
    RawDirectoryRow,
    "matched_profile" | "matched_experience" | "matched_skills" | "matched_cv"
  >,
): TalentSearchMatchSource[] {
  const sources: TalentSearchMatchSource[] = [];
  if (row.matched_experience) sources.push("WORK_EXPERIENCE");
  if (row.matched_cv) sources.push("CV_DOCUMENT");
  if (row.matched_skills) sources.push("SKILLS_DOMAINS");
  if (row.matched_profile) sources.push("PROFILE");
  return sources;
}

function formatMatchSnippet(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length >= 135 ? `...${cleaned}...` : cleaned;
}

function resolveOrderBySql(
  sortBy: TalentPoolFilterInput["sortBy"],
  hasSearch: boolean,
): Prisma.Sql {
  if (sortBy === "EXPERIENCE_DESC") {
    return Prisma.sql`ORDER BY COALESCE(years_of_experience, -1) DESC, updated_at DESC, full_name ASC`;
  }
  if (sortBy === "RELEVANCE" && hasSearch) {
    return Prisma.sql`ORDER BY relevance_score DESC, COALESCE(years_of_experience, -1) DESC, updated_at DESC, full_name ASC`;
  }
  return Prisma.sql`ORDER BY updated_at DESC, full_name ASC`;
}

/**
 * Mengambil direktori terpadu CV Vault (Pelamar + Pegawai Aktif + Alumni PSPK)
 * dengan paginasi sisi server menggunakan UNION ALL dan filter kualifikasi.
 */
export async function getTalentPoolDirectory(
  rawParams: Partial<TalentPoolFilterInput>,
  authCtx: AuthContext,
): Promise<TalentPoolDirectoryResult> {
  assertCan(authCtx, "hris.talent_pool.read:all");

  const params = talentPoolFilterSchema.parse(rawParams);
  const {
    q,
    source,
    education,
    experienceBucket,
    skills,
    domains,
    docCategories,
    status,
    contactStatus,
    retentionFilter,
    lastApplicationResult,
    appliedEver,
    sortBy,
    page,
    pageSize,
  } = params;

  const offset = (page - 1) * pageSize;
  const searchKeyword = q.trim();
  const hasSearch = searchKeyword.length > 0;
  const likePattern = `%${searchKeyword}%`;

  const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];

  if (source === "CANDIDATE") {
    conditions.push(Prisma.sql`sub_source = 'CANDIDATE'`);
  } else if (source === "EMPLOYEE") {
    conditions.push(Prisma.sql`sub_source = 'EMPLOYEE'`);
  } else if (source === "ALUMNI") {
    conditions.push(Prisma.sql`sub_source = 'ALUMNI'`);
  }

  // Filter status ketersediaan / kepegawaian
  if (status && status !== "ALL") {
    conditions.push(Prisma.sql`status_badge = ${status}`);
  } else if (source === "ALL" || source === "CANDIDATE") {
    // Secara default sembunyikan pelamar yang berstatus ARCHIVED kecuali diminta eksplisit
    conditions.push(Prisma.sql`status_badge <> 'ARCHIVED'`);
  }

  // Filter pendidikan minimal berdasarkan urutan jenjang
  if (education !== "ALL") {
    const eduOrder: Record<string, string[]> = {
      D3: ["D3", "D4", "S1", "S2", "S3"],
      D4: ["D4", "S1", "S2", "S3"],
      S1: ["S1", "S2", "S3"],
      S2: ["S2", "S3"],
      S3: ["S3"],
    };
    const allowedLevels = eduOrder[education] || [education];
    conditions.push(
      Prisma.sql`highest_education IN (${Prisma.join(allowedLevels.map((l) => Prisma.sql`${l}`))})`,
    );
  }

  // Filter pengalaman kerja
  if (experienceBucket === "LT1") {
    conditions.push(Prisma.sql`COALESCE(years_of_experience, 0) < 1`);
  } else if (experienceBucket === "1_3") {
    conditions.push(Prisma.sql`years_of_experience >= 1 AND years_of_experience <= 3`);
  } else if (experienceBucket === "3_5") {
    conditions.push(Prisma.sql`years_of_experience > 3 AND years_of_experience <= 5`);
  } else if (experienceBucket === "GT5") {
    conditions.push(Prisma.sql`years_of_experience > 5`);
  }

  // Filter tag keahlian & bidang (semua tag yang dipilih harus ada)
  if (skills.length > 0) {
    conditions.push(Prisma.sql`skills @> ${skills}::text[]`);
  }
  if (domains.length > 0) {
    conditions.push(Prisma.sql`domains @> ${domains}::text[]`);
  }

  // Filter ketersediaan berkas
  for (const cat of docCategories) {
    if (cat === "CV") conditions.push(Prisma.sql`has_cv = TRUE`);
    else if (cat === "EXPERIENCE_LETTER") {
      conditions.push(Prisma.sql`has_experience_letter = TRUE`);
    } else if (cat === "DIPLOMA") {
      conditions.push(Prisma.sql`has_diploma = TRUE`);
    } else if (cat === "CERTIFICATE") {
      conditions.push(Prisma.sql`has_certificate = TRUE`);
    }
  }

  // Filter status dihubungi
  if (contactStatus !== "ALL") {
    conditions.push(Prisma.sql`contact_status = ${contactStatus}`);
  }

  // Filter retensi / masa simpan
  if (retentionFilter === "EXPIRING_30D") {
    conditions.push(
      Prisma.sql`retention_until IS NOT NULL AND retention_until >= NOW() AND retention_until <= NOW() + INTERVAL '30 days'`,
    );
  } else if (retentionFilter === "EXPIRED") {
    conditions.push(Prisma.sql`retention_until IS NOT NULL AND retention_until < NOW()`);
  }

  // Filter hasil lamaran terakhir & status pernah melamar
  if (lastApplicationResult !== "ALL") {
    conditions.push(Prisma.sql`last_application_result = ${lastApplicationResult}`);
  }
  if (appliedEver === "YES") {
    conditions.push(Prisma.sql`last_application_at IS NOT NULL`);
  } else if (appliedEver === "NO") {
    conditions.push(Prisma.sql`last_application_at IS NULL`);
  }

  // Pencarian teks (metadata + karir/pengalaman + FTS/ILIKE di isi berkas PDF)
  if (hasSearch) {
    conditions.push(Prisma.sql`(
      full_name ILIKE ${likePattern}
      OR email ILIKE ${likePattern}
      OR COALESCE(headline, '') ILIKE ${likePattern}
      OR COALESCE(current_role, '') ILIKE ${likePattern}
      OR COALESCE(current_company, '') ILIKE ${likePattern}
      OR COALESCE(institution, '') ILIKE ${likePattern}
      OR COALESCE(major, '') ILIKE ${likePattern}
      OR COALESCE(applied_or_last_position, '') ILIKE ${likePattern}
      OR array_to_string(skills, ' ') ILIKE ${likePattern}
      OR array_to_string(domains, ' ') ILIKE ${likePattern}
      OR searchable_companies ILIKE ${likePattern}
      OR has_doc_fts_match
      OR searchable_doc_text ILIKE ${likePattern}
    )`);
  }

  const whereSql = Prisma.join(conditions, " AND ");
  const orderBySql = resolveOrderBySql(sortBy, hasSearch);
  const excludeLinkedInCandidateBranch = source === "ALL";

  const rows = await prisma.$queryRaw<RawDirectoryRow[]>(Prisma.sql`
    WITH candidate_rows AS (
      SELECT
        c.id,
        'CANDIDATE'::text AS source_type,
        'CANDIDATE'::text AS sub_source,
        c.full_name,
        c.email,
        c.phone,
        COALESCE(
          NULLIF(c.headline, ''),
          NULLIF(concat_ws(' • ', NULLIF(c.current_title, ''), NULLIF(c.current_company, '')), '')
        ) AS headline,
        c.current_title AS current_role,
        c.current_company AS current_company,
        c.availability_status::text AS status_badge,
        c.highest_education::text AS highest_education,
        c.institution,
        c.major,
        COALESCE(
          c.years_of_experience,
          (
            SELECT FLOOR(SUM(GREATEST(0, COALESCE(we.end_date, CURRENT_DATE) - we.start_date)) / 365.25)::int
            FROM hris.candidate_work_experiences we
            WHERE we.candidate_id = c.id AND we.start_date IS NOT NULL
          )
        ) AS years_of_experience,
        c.skills,
        c.domains,
        COALESCE(
          (
            SELECT jo.title
            FROM hris.applications a
            JOIN hris.job_openings jo ON jo.id = a.job_opening_id
            WHERE a.candidate_id = c.id
            ORDER BY a.submitted_at DESC
            LIMIT 1
          ),
          c.current_title
        ) AS applied_or_last_position,
        (
          SELECT a.stage::text
          FROM hris.applications a
          WHERE a.candidate_id = c.id
          ORDER BY a.submitted_at DESC
          LIMIT 1
        ) AS last_application_result,
        c.last_application_at,
        CASE
          WHEN c.do_not_contact THEN 'DO_NOT_CONTACT'
          WHEN c.last_contacted_at IS NOT NULL THEN 'CONTACTED'
          ELSE 'NEVER'
        END AS contact_status,
        c.do_not_contact,
        c.consent_basis::text AS consent_basis,
        (
          SELECT COUNT(*)::int FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id
        ) AS document_count,
        EXISTS(
          SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id AND cd.category = 'CV'
        ) AS has_cv,
        EXISTS(
          SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id AND cd.category = 'EXPERIENCE_LETTER'
        ) AS has_experience_letter,
        EXISTS(
          SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id AND cd.category = 'DIPLOMA'
        ) AS has_diploma,
        EXISTS(
          SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id AND cd.category = 'CERTIFICATE'
        ) AS has_certificate,
        (
          SELECT COUNT(*)::int FROM hris.candidate_documents cd
          WHERE cd.candidate_id = c.id
            AND cd.mime_type = 'application/pdf'
            AND cd.extracted_text IS NULL
        ) AS text_unreadable_count,
        c.retention_until,
        c.linked_employee_id,
        c.updated_at,
        concat_ws(
          ' ',
          COALESCE(c.current_company, ''),
          COALESCE(c.current_title, ''),
          COALESCE(
            (
              SELECT string_agg(
                we.company_name || ' ' || we.job_title || ' ' || COALESCE(we.description, ''),
                ' '
              )
              FROM hris.candidate_work_experiences we
              WHERE we.candidate_id = c.id
            ),
            ''
          )
        ) AS searchable_companies,
        CASE
          WHEN ${hasSearch} THEN COALESCE(
            (SELECT string_agg(COALESCE(cd.extracted_text, ''), ' ') FROM hris.candidate_documents cd WHERE cd.candidate_id = c.id),
            ''
          )
          ELSE ''
        END AS searchable_doc_text,
        (${hasSearch} AND EXISTS (
          SELECT 1 FROM hris.candidate_documents cd
          WHERE cd.candidate_id = c.id
            AND to_tsvector('indonesian', COALESCE(cd.extracted_text, '')) @@ plainto_tsquery('indonesian', ${searchKeyword})
        )) AS has_doc_fts_match
      FROM hris.candidates c
      WHERE c.deleted_at IS NULL
        AND (${excludeLinkedInCandidateBranch} = FALSE OR c.linked_employee_id IS NULL)
    ),
    employee_rows AS (
      SELECT
        e.id,
        'EMPLOYEE'::text AS source_type,
        CASE
          WHEN e.status IN ('RESIGNED', 'TERMINATED') THEN 'ALUMNI'
          ELSE 'EMPLOYEE'
        END AS sub_source,
        e.full_name,
        e.work_email AS email,
        e.phone,
        NULLIF(concat_ws(' • ', p.title, d.name), '') AS headline,
        p.title AS current_role,
        COALESCE(NULLIF(concat_ws(' • ', 'PSPK', d.name), ''), 'PSPK') AS current_company,
        e.status::text AS status_badge,
        (
          SELECT edu.level::text
          FROM hris.employee_educations edu
          WHERE edu.employee_id = e.id
          ORDER BY CASE edu.level::text
            WHEN 'S3' THEN 8 WHEN 'S2' THEN 7 WHEN 'S1' THEN 6
            WHEN 'D4' THEN 5 WHEN 'D3' THEN 4 WHEN 'SMA_SMK' THEN 3
            WHEN 'SMP' THEN 2 WHEN 'SD' THEN 1 ELSE 0 END DESC
          LIMIT 1
        ) AS highest_education,
        (
          SELECT edu.institution
          FROM hris.employee_educations edu
          WHERE edu.employee_id = e.id
          ORDER BY CASE edu.level::text
            WHEN 'S3' THEN 8 WHEN 'S2' THEN 7 WHEN 'S1' THEN 6
            WHEN 'D4' THEN 5 WHEN 'D3' THEN 4 WHEN 'SMA_SMK' THEN 3
            WHEN 'SMP' THEN 2 WHEN 'SD' THEN 1 ELSE 0 END DESC
          LIMIT 1
        ) AS institution,
        (
          SELECT edu.major
          FROM hris.employee_educations edu
          WHERE edu.employee_id = e.id
          ORDER BY CASE edu.level::text
            WHEN 'S3' THEN 8 WHEN 'S2' THEN 7 WHEN 'S1' THEN 6
            WHEN 'D4' THEN 5 WHEN 'D3' THEN 4 WHEN 'SMA_SMK' THEN 3
            WHEN 'SMP' THEN 2 WHEN 'SD' THEN 1 ELSE 0 END DESC
          LIMIT 1
        ) AS major,
        (
          COALESCE(
            (
              SELECT SUM(GREATEST(0, COALESCE(we.end_date, CURRENT_DATE) - we.start_date))
              FROM hris.employee_work_experiences we
              WHERE we.employee_id = e.id
            ),
            0
          ) + GREATEST(0, COALESCE(e.end_date, CURRENT_DATE) - e.join_date)
        ) / 365 AS years_of_experience,
        COALESCE(sc.skills, ARRAY[]::text[]) AS skills,
        COALESCE(sc.domains, ARRAY[]::text[]) AS domains,
        p.title AS applied_or_last_position,
        (
          SELECT a.stage::text
          FROM hris.applications a
          WHERE sc.id IS NOT NULL AND a.candidate_id = sc.id
          ORDER BY a.submitted_at DESC
          LIMIT 1
        ) AS last_application_result,
        sc.last_application_at,
        CASE
          WHEN sc.id IS NOT NULL AND sc.do_not_contact THEN 'DO_NOT_CONTACT'
          WHEN sc.id IS NOT NULL AND sc.last_contacted_at IS NOT NULL THEN 'CONTACTED'
          ELSE 'NEVER'
        END AS contact_status,
        COALESCE(sc.do_not_contact, FALSE) AS do_not_contact,
        sc.consent_basis::text AS consent_basis,
        (
          SELECT COUNT(DISTINCT doc_uid)::int
          FROM (
            SELECT COALESCE(ed.sha256, ed.id::text) AS doc_uid
            FROM hris.employee_documents ed
            WHERE ed.employee_id = e.id AND ed.category IN (${SAFE_DOC_CATEGORIES_SQL})
            UNION
            SELECT COALESCE(cd.sha256, cd.id::text) AS doc_uid
            FROM hris.candidate_documents cd
            WHERE sc.id IS NOT NULL AND cd.candidate_id = sc.id
          ) merged_docs
        ) AS document_count,
        (
          EXISTS(SELECT 1 FROM hris.employee_documents ed WHERE ed.employee_id = e.id AND ed.category = 'CV')
          OR (sc.id IS NOT NULL AND EXISTS(SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = sc.id AND cd.category = 'CV'))
        ) AS has_cv,
        (
          EXISTS(
            SELECT 1 FROM hris.employee_documents ed
            WHERE ed.employee_id = e.id AND ed.category IN ('EXPERIENCE_LETTER', 'PREVIOUS_EMPLOYER_LETTER')
          )
          OR (sc.id IS NOT NULL AND EXISTS(SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = sc.id AND cd.category = 'EXPERIENCE_LETTER'))
        ) AS has_experience_letter,
        (
          EXISTS(SELECT 1 FROM hris.employee_documents ed WHERE ed.employee_id = e.id AND ed.category = 'DIPLOMA')
          OR (sc.id IS NOT NULL AND EXISTS(SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = sc.id AND cd.category = 'DIPLOMA'))
        ) AS has_diploma,
        (
          EXISTS(SELECT 1 FROM hris.employee_documents ed WHERE ed.employee_id = e.id AND ed.category = 'CERTIFICATE')
          OR (sc.id IS NOT NULL AND EXISTS(SELECT 1 FROM hris.candidate_documents cd WHERE cd.candidate_id = sc.id AND cd.category = 'CERTIFICATE'))
        ) AS has_certificate,
        (
          SELECT COUNT(*)::int FROM hris.employee_documents ed
          WHERE ed.employee_id = e.id
            AND ed.category IN (${SAFE_DOC_CATEGORIES_SQL})
            AND ed.mime_type = 'application/pdf'
            AND ed.extracted_text IS NULL
        ) AS text_unreadable_count,
        NULL::timestamptz AS retention_until,
        e.id AS linked_employee_id,
        e.updated_at,
        concat_ws(
          ' ',
          'PSPK',
          COALESCE(p.title, ''),
          COALESCE(d.name, ''),
          COALESCE(
            (
              SELECT string_agg(
                we.company_name || ' ' || we.job_title || ' ' || COALESCE(we.description, ''),
                ' '
              )
              FROM hris.employee_work_experiences we
              WHERE we.employee_id = e.id
            ),
            ''
          )
        ) AS searchable_companies,
        CASE
          WHEN ${hasSearch} THEN COALESCE(
            (
              SELECT string_agg(COALESCE(ed.extracted_text, ''), ' ')
              FROM hris.employee_documents ed
              WHERE ed.employee_id = e.id AND ed.category IN (${SAFE_DOC_CATEGORIES_SQL})
            ),
            ''
          )
          ELSE ''
        END AS searchable_doc_text,
        (${hasSearch} AND (
          EXISTS (
            SELECT 1 FROM hris.employee_documents ed
            WHERE ed.employee_id = e.id
              AND ed.category IN (${SAFE_DOC_CATEGORIES_SQL})
              AND to_tsvector('indonesian', COALESCE(ed.extracted_text, '')) @@ plainto_tsquery('indonesian', ${searchKeyword})
          )
          OR (
            sc.id IS NOT NULL AND EXISTS (
              SELECT 1 FROM hris.candidate_documents cd
              WHERE cd.candidate_id = sc.id
                AND to_tsvector('indonesian', COALESCE(cd.extracted_text, '')) @@ plainto_tsquery('indonesian', ${searchKeyword})
            )
          )
        )) AS has_doc_fts_match
      FROM hris.employees e
      LEFT JOIN hris.positions p ON p.id = e.current_position_id
      LEFT JOIN hris.departments d ON d.id = e.current_department_id
      LEFT JOIN hris.candidates sc ON sc.linked_employee_id = e.id AND sc.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
    ),
    combined AS (
      SELECT * FROM candidate_rows
      UNION ALL
      SELECT * FROM employee_rows
    ),
    filtered AS (
      SELECT
        *,
        (${hasSearch} AND (
          full_name ILIKE ${likePattern}
          OR email ILIKE ${likePattern}
          OR COALESCE(headline, '') ILIKE ${likePattern}
          OR COALESCE(institution, '') ILIKE ${likePattern}
          OR COALESCE(major, '') ILIKE ${likePattern}
          OR COALESCE(applied_or_last_position, '') ILIKE ${likePattern}
        )) AS matched_profile,
        (${hasSearch} AND searchable_companies ILIKE ${likePattern}) AS matched_experience,
        (${hasSearch} AND (
          array_to_string(skills, ' ') ILIKE ${likePattern}
          OR array_to_string(domains, ' ') ILIKE ${likePattern}
        )) AS matched_skills,
        (${hasSearch} AND (
          has_doc_fts_match
          OR searchable_doc_text ILIKE ${likePattern}
        )) AS matched_cv,
        (
          CASE WHEN ${hasSearch} THEN (
            (CASE WHEN searchable_companies ILIKE ${likePattern} THEN 4 ELSE 0 END)
            + (CASE WHEN (
                full_name ILIKE ${likePattern}
                OR COALESCE(current_role, '') ILIKE ${likePattern}
                OR COALESCE(current_company, '') ILIKE ${likePattern}
              ) THEN 3 ELSE 0 END)
            + (CASE WHEN (
                array_to_string(skills, ' ') ILIKE ${likePattern}
                OR array_to_string(domains, ' ') ILIKE ${likePattern}
              ) THEN 2 ELSE 0 END)
            + (CASE WHEN (
                has_doc_fts_match
                OR searchable_doc_text ILIKE ${likePattern}
              ) THEN 2 ELSE 0 END)
          ) ELSE 0 END
        )::int AS relevance_score
      FROM combined
      WHERE ${whereSql}
    ),
    paged AS (
      SELECT
        id,
        source_type,
        sub_source,
        full_name,
        email,
        phone,
        headline,
        current_role,
        current_company,
        matched_profile,
        matched_experience,
        matched_skills,
        matched_cv,
        relevance_score,
        status_badge,
        highest_education,
        institution,
        major,
        years_of_experience::int,
        skills,
        domains,
        applied_or_last_position,
        last_application_result,
        last_application_at,
        contact_status,
        do_not_contact,
        consent_basis,
        document_count::int,
        has_cv,
        has_experience_letter,
        has_diploma,
        has_certificate,
        text_unreadable_count::int,
        retention_until,
        linked_employee_id,
        updated_at,
        searchable_companies,
        searchable_doc_text,
        COUNT(*) OVER()::int AS total_count
      FROM filtered
      ${orderBySql}
      LIMIT ${pageSize} OFFSET ${offset}
    )
    SELECT
      p.id,
      p.source_type,
      p.sub_source,
      p.full_name,
      p.email,
      p.phone,
      p.headline,
      p.current_role,
      p.current_company,
      CASE
        WHEN p.source_type = 'CANDIDATE' THEN COALESCE(
          (
            SELECT json_agg(row_to_json(exp_row))
            FROM (
              SELECT
                we.company_name AS "companyName",
                we.job_title AS "jobTitle",
                to_char(we.start_date, 'YYYY-MM-DD') AS "startDate",
                to_char(we.end_date, 'YYYY-MM-DD') AS "endDate",
                we.is_current AS "isCurrent"
              FROM hris.candidate_work_experiences we
              WHERE we.candidate_id = p.id
              ORDER BY we.is_current DESC, we.start_date DESC NULLS LAST
              LIMIT 3
            ) exp_row
          ),
          '[]'::json
        )
        ELSE COALESCE(
          (
            SELECT json_agg(row_to_json(exp_row))
            FROM (
              SELECT
                we.company_name AS "companyName",
                we.job_title AS "jobTitle",
                to_char(we.start_date, 'YYYY-MM-DD') AS "startDate",
                to_char(we.end_date, 'YYYY-MM-DD') AS "endDate",
                (we.end_date IS NULL) AS "isCurrent"
              FROM hris.employee_work_experiences we
              WHERE we.employee_id = p.id
              ORDER BY we.start_date DESC NULLS LAST
              LIMIT 3
            ) exp_row
          ),
          '[]'::json
        )
      END AS recent_experiences,
      p.matched_profile,
      p.matched_experience,
      p.matched_skills,
      p.matched_cv,
      CASE
        WHEN ${hasSearch} AND p.matched_cv AND p.searchable_doc_text <> '' THEN
          CASE
            WHEN STRPOS(LOWER(regexp_replace(p.searchable_doc_text, '\s+', ' ', 'g')), LOWER(${searchKeyword})) > 0 THEN
              SUBSTRING(
                regexp_replace(p.searchable_doc_text, '\s+', ' ', 'g')
                FROM GREATEST(
                  1,
                  STRPOS(LOWER(regexp_replace(p.searchable_doc_text, '\s+', ' ', 'g')), LOWER(${searchKeyword})) - 40
                )
                FOR 140
              )
            ELSE LEFT(regexp_replace(p.searchable_doc_text, '\s+', ' ', 'g'), 140)
          END
        WHEN ${hasSearch} AND p.matched_experience AND p.searchable_companies <> '' THEN
          CASE
            WHEN STRPOS(LOWER(regexp_replace(p.searchable_companies, '\s+', ' ', 'g')), LOWER(${searchKeyword})) > 0 THEN
              SUBSTRING(
                regexp_replace(p.searchable_companies, '\s+', ' ', 'g')
                FROM GREATEST(
                  1,
                  STRPOS(LOWER(regexp_replace(p.searchable_companies, '\s+', ' ', 'g')), LOWER(${searchKeyword})) - 40
                )
                FOR 140
              )
            ELSE NULL
          END
        ELSE NULL
      END AS match_snippet,
      p.status_badge,
      p.highest_education,
      p.institution,
      p.major,
      p.years_of_experience,
      p.skills,
      p.domains,
      p.applied_or_last_position,
      p.last_application_result,
      p.last_application_at,
      p.contact_status,
      p.do_not_contact,
      p.consent_basis,
      p.document_count,
      p.has_cv,
      p.has_experience_letter,
      p.has_diploma,
      p.has_certificate,
      p.text_unreadable_count,
      p.retention_until,
      p.linked_employee_id,
      p.updated_at,
      p.total_count
    FROM paged p
    ${orderBySql}
  `);

  const totalCount = rows[0]?.total_count ?? 0;

  const items: UnifiedTalentItem[] = rows.map((row) => ({
    id: row.id,
    sourceType: row.source_type as TalentSourceType,
    subSource: row.sub_source as "CANDIDATE" | "EMPLOYEE" | "ALUMNI",
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    headline: row.headline,
    currentRole: row.current_role,
    currentCompany: row.current_company,
    recentExperiences: parseRecentExperiences(row.recent_experiences),
    matchedIn: hasSearch ? buildMatchSources(row) : [],
    matchSnippet: hasSearch ? formatMatchSnippet(row.match_snippet) : null,
    statusBadge: row.status_badge,
    highestEducation: row.highest_education,
    institution: row.institution,
    major: row.major,
    yearsOfExperience: row.years_of_experience,
    skills: row.skills ?? [],
    domains: row.domains ?? [],
    appliedOrLastPosition: row.applied_or_last_position,
    lastApplicationResult: row.last_application_result,
    lastApplicationAt: row.last_application_at,
    contactStatus: row.contact_status as "NEVER" | "CONTACTED" | "DO_NOT_CONTACT",
    doNotContact: row.do_not_contact,
    consentBasis: row.consent_basis,
    documentCount: row.document_count,
    hasCv: row.has_cv,
    hasExperienceLetter: row.has_experience_letter,
    hasDiploma: row.has_diploma,
    hasCertificate: row.has_certificate,
    textUnreadableCount: row.text_unreadable_count,
    retentionUntil: row.retention_until,
    linkedEmployeeId: row.linked_employee_id,
    updatedAt: row.updated_at,
  }));

  return {
    items,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
    currentPage: page,
    pageSize,
  };
}

/**
 * Mengambil 4 metrik ringkasan untuk header halaman CV Vault.
 */
export async function getTalentPoolStats(authCtx: AuthContext): Promise<TalentPoolStats> {
  assertCan(authCtx, "hris.talent_pool.read:all");

  const [
    unlinkedCandidatesCount,
    employeesCount,
    availableCandidatesCount,
    candidateDocsCount,
    safeEmployeeDocsCount,
    completeRes,
  ] = await Promise.all([
    prisma.candidate.count({
      where: {
        deletedAt: null,
        linkedEmployeeId: null,
        availabilityStatus: { not: "ARCHIVED" },
      },
    }),
    prisma.employee.count({
      where: { deletedAt: null },
    }),
    prisma.candidate.count({
      where: {
        deletedAt: null,
        linkedEmployeeId: null,
        availabilityStatus: "AVAILABLE",
      },
    }),
    prisma.candidateDocument.count({
      where: {
        candidate: { deletedAt: null },
      },
    }),
    prisma.employeeDocument.count({
      where: {
        category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
        employee: { deletedAt: null },
      },
    }),
    prisma.$queryRaw<[{ count: number }]>(Prisma.sql`
      SELECT (
        (
          SELECT COUNT(*)::int FROM hris.candidates c
          WHERE c.deleted_at IS NULL
            AND c.linked_employee_id IS NULL
            AND EXISTS (SELECT 1 FROM hris.candidate_documents d WHERE d.candidate_id = c.id AND d.category = 'CV')
            AND EXISTS (SELECT 1 FROM hris.candidate_documents d WHERE d.candidate_id = c.id AND d.category = 'EXPERIENCE_LETTER')
            AND EXISTS (SELECT 1 FROM hris.candidate_documents d WHERE d.candidate_id = c.id AND d.category = 'DIPLOMA')
        ) + (
          SELECT COUNT(*)::int FROM hris.employees e
          WHERE e.deleted_at IS NULL
            AND EXISTS (SELECT 1 FROM hris.employee_documents d WHERE d.employee_id = e.id AND d.category = 'CV')
            AND EXISTS (SELECT 1 FROM hris.employee_documents d WHERE d.employee_id = e.id AND d.category IN ('EXPERIENCE_LETTER', 'PREVIOUS_EMPLOYER_LETTER'))
            AND EXISTS (SELECT 1 FROM hris.employee_documents d WHERE d.employee_id = e.id AND d.category = 'DIPLOMA')
        )
      )::int AS count
    `),
  ]);

  return {
    totalProfiles: unlinkedCandidatesCount + employeesCount,
    availableCandidates: availableCandidatesCount,
    totalDocuments: candidateDocsCount + safeEmployeeDocsCount,
    completeProfiles: completeRes[0]?.count ?? 0,
  };
}

/**
 * Mengambil opsi filter unik (tag keahlian dan bidang riset/operasional) untuk dropdown filter.
 */
export async function getTalentFilterOptions(authCtx: AuthContext): Promise<TalentFilterOptions> {
  assertCan(authCtx, "hris.talent_pool.read:all");

  const candidates = await prisma.candidate.findMany({
    where: { deletedAt: null },
    select: { skills: true, domains: true },
  });

  const skillSet = new Set<string>();
  const domainSet = new Set<string>();

  for (const c of candidates) {
    for (const s of c.skills) if (s.trim()) skillSet.add(s.trim());
    for (const d of c.domains) if (d.trim()) domainSet.add(d.trim());
  }

  return {
    skills: Array.from(skillSet).sort((a, b) => a.localeCompare(b, "id-ID")),
    domains: Array.from(domainSet).sort((a, b) => a.localeCompare(b, "id-ID")),
  };
}

/**
 * Mengambil detail lengkap satu profil di Drawer CV Vault (tanpa kolom sensitif pegawai maupun extractedText).
 */
export async function getTalentDetail(
  sourceType: TalentSourceType,
  id: string,
  authCtx: AuthContext,
): Promise<TalentDetailResult | null> {
  assertCan(authCtx, "hris.talent_pool.read:all");

  const canViewRecruitmentNotes = can(authCtx, "hris.recruitment.read:all");
  const canManage = can(authCtx, "hris.talent_pool.manage:all");
  const canContact = can(authCtx, "hris.talent_pool.contact:all");
  const canExport = can(authCtx, "hris.talent_pool.export:all");
  const canPurge = can(authCtx, "hris.talent_pool.purge:all");

  if (sourceType === "CANDIDATE") {
    const candidate = await prisma.candidate.findFirst({
      where: { id, deletedAt: null },
      include: {
        documents: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            category: true,
            title: true,
            fileName: true,
            fileKey: true,
            fileSize: true,
            mimeType: true,
            extractedText: true,
            application: {
              select: {
                jobOpening: { select: { title: true } },
              },
            },
            createdAt: true,
          },
        },
        workExperiences: {
          orderBy: [{ isCurrent: "desc" }, { startDate: "desc" }],
        },
        contactLogs: {
          orderBy: { contactedAt: "desc" },
        },
        applications: {
          orderBy: { submittedAt: "desc" },
          include: {
            jobOpening: { select: { id: true, title: true } },
          },
        },
      },
    });

    if (!candidate) return null;

    const actorIds = Array.from(new Set(candidate.contactLogs.map((l) => l.contactedById)));
    const actors =
      actorIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: actorIds } },
            select: { id: true, name: true },
          })
        : [];
    const actorNameMap = new Map(actors.map((a) => [a.id, a.name]));

    return {
      id: candidate.id,
      sourceType: "CANDIDATE",
      subSource: "CANDIDATE",
      fullName: candidate.fullName,
      email: candidate.email,
      phone: candidate.phone,
      headline: candidate.headline,
      currentTitle: candidate.currentTitle,
      currentCompany: candidate.currentCompany,
      domicileCity: candidate.domicileCity,
      highestEducation: candidate.highestEducation,
      institution: candidate.institution,
      major: candidate.major,
      graduationYear: candidate.graduationYear,
      yearsOfExperience: candidate.yearsOfExperience,
      skills: candidate.skills,
      domains: candidate.domains,
      source: candidate.source,
      linkedinUrl: candidate.linkedinUrl,
      portfolioUrl: candidate.portfolioUrl,
      statusBadge: candidate.availabilityStatus,
      notes: canManage ? candidate.notes : null,
      consentBasis: candidate.consentBasis,
      consentGivenAt: candidate.consentGivenAt,
      doNotContact: candidate.doNotContact,
      doNotContactAt: candidate.doNotContactAt,
      lastContactedAt: candidate.lastContactedAt,
      retentionUntil: candidate.retentionUntil,
      linkedEmployeeId: candidate.linkedEmployeeId,
      linkedCandidateId: candidate.id,
      canViewRecruitmentNotes,
      canManage,
      canContact,
      canExport,
      canPurge,
      educations: candidate.highestEducation
        ? [
            {
              id: `cand-edu-${candidate.id}`,
              level: candidate.highestEducation,
              institution: candidate.institution || "-",
              major: candidate.major,
              graduationYear: candidate.graduationYear,
            },
          ]
        : [],
      workExperiences: candidate.workExperiences.map((w) => ({
        id: w.id,
        companyName: w.companyName,
        jobTitle: w.jobTitle,
        startDate: w.startDate,
        endDate: w.endDate,
        isCurrent: w.isCurrent,
        description: w.description,
      })),
      documents: candidate.documents.map((d) => ({
        id: d.id,
        category: d.category,
        title: d.title,
        fileName: d.fileName,
        fileKey: d.fileKey,
        fileSize: d.fileSize,
        mimeType: d.mimeType,
        hasReadableText: d.mimeType !== "application/pdf" || Boolean(d.extractedText),
        sourceLabel: d.application?.jobOpening?.title
          ? `Lamaran: ${d.application.jobOpening.title}`
          : null,
        createdAt: d.createdAt,
      })),
      applications: candidate.applications.map((a) => ({
        id: a.id,
        jobOpeningId: a.jobOpeningId,
        jobTitle: a.jobOpening.title,
        stage: a.stage,
        submittedAt: a.submittedAt,
        internalNotes: canViewRecruitmentNotes ? a.internalNotes || a.notes : null,
        outcomeReason: canViewRecruitmentNotes ? a.outcomeReason : null,
      })),
      contactLogs: candidate.contactLogs.map((l) => ({
        id: l.id,
        channel: l.channel,
        subject: l.subject,
        summary: l.summary,
        outcome: l.outcome,
        contactedById: l.contactedById,
        contactedByName: actorNameMap.get(l.contactedById) || "Tim PSPK",
        contactedAt: l.contactedAt,
      })),
      updatedAt: candidate.updatedAt,
    };
  }

  // sourceType === "EMPLOYEE": hanya mengambil field kualifikasi non-sensitif dan dokumen daftar putih
  const employee = await prisma.employee.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      fullName: true,
      workEmail: true,
      personalEmail: true,
      phone: true,
      status: true,
      joinDate: true,
      endDate: true,
      updatedAt: true,
      currentPosition: { select: { title: true } },
      currentDepartment: { select: { name: true } },
      addresses: {
        where: { type: "DOMICILE" },
        select: { city: true },
        take: 1,
      },
      educations: {
        orderBy: { graduationYear: "desc" },
        select: {
          id: true,
          level: true,
          institution: true,
          major: true,
          graduationYear: true,
        },
      },
      workExperiences: {
        orderBy: { startDate: "desc" },
        select: {
          id: true,
          companyName: true,
          jobTitle: true,
          startDate: true,
          endDate: true,
          description: true,
        },
      },
      documents: {
        where: {
          category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          category: true,
          title: true,
          fileName: true,
          fileKey: true,
          fileSize: true,
          mimeType: true,
          sha256: true,
          extractedText: true,
          createdAt: true,
        },
      },
      sourceCandidate: {
        select: {
          id: true,
          skills: true,
          domains: true,
          linkedinUrl: true,
          portfolioUrl: true,
          consentBasis: true,
          consentGivenAt: true,
          doNotContact: true,
          doNotContactAt: true,
          lastContactedAt: true,
          notes: true,
          documents: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              category: true,
              title: true,
              fileName: true,
              fileKey: true,
              fileSize: true,
              mimeType: true,
              sha256: true,
              extractedText: true,
              application: {
                select: { jobOpening: { select: { title: true } } },
              },
              createdAt: true,
            },
          },
          applications: {
            orderBy: { submittedAt: "desc" },
            include: {
              jobOpening: { select: { id: true, title: true } },
            },
          },
          contactLogs: {
            orderBy: { contactedAt: "desc" },
          },
        },
      },
    },
  });

  if (!employee) return null;

  const isAlumni = employee.status === "RESIGNED" || employee.status === "TERMINATED";
  const topEdu = employee.educations[0] || null;
  const linkedCand = employee.sourceCandidate;

  const actorIds = linkedCand
    ? Array.from(new Set(linkedCand.contactLogs.map((l) => l.contactedById)))
    : [];
  const actors =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true },
        })
      : [];
  const actorNameMap = new Map(actors.map((a) => [a.id, a.name]));

  // Hitung total pengalaman kerja (riwayat sebelumnya + masa kerja di PSPK)
  const endRef = employee.endDate ? new Date(employee.endDate) : new Date();
  let totalDays = Math.max(
    0,
    Math.floor((endRef.getTime() - new Date(employee.joinDate).getTime()) / (1000 * 60 * 60 * 24)),
  );
  for (const we of employee.workExperiences) {
    const weEnd = we.endDate ? new Date(we.endDate) : endRef;
    totalDays += Math.max(
      0,
      Math.floor((weEnd.getTime() - new Date(we.startDate).getTime()) / (1000 * 60 * 60 * 24)),
    );
  }
  const computedYears = Math.floor(totalDays / 365);

  const seenDocHashes = new Set(
    employee.documents
      .map((d) => d.sha256)
      .filter((h): h is string => Boolean(h)),
  );

  const uniqueCandidateDocs = (linkedCand?.documents ?? []).filter((d) => {
    if (!d.sha256) return true;
    if (seenDocHashes.has(d.sha256)) return false;
    seenDocHashes.add(d.sha256);
    return true;
  });

  const combinedDocs: TalentDocumentDetail[] = [
    ...employee.documents.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      hasReadableText: d.mimeType !== "application/pdf" || Boolean(d.extractedText),
      sourceLabel: "Arsip Pegawai",
      createdAt: d.createdAt,
    })),
    ...uniqueCandidateDocs.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      fileName: d.fileName,
      fileKey: d.fileKey,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      hasReadableText: d.mimeType !== "application/pdf" || Boolean(d.extractedText),
      sourceLabel: d.application?.jobOpening?.title
        ? `Lamaran: ${d.application.jobOpening.title}`
        : "Arsip Pelamar",
      createdAt: d.createdAt,
    })),
  ];

  const workExperiences: TalentWorkExperienceDetail[] = [
    {
      id: `pspk-tenure-${employee.id}`,
      companyName: "Pusat Studi Pendidikan dan Kebijakan (PSPK)",
      jobTitle: employee.currentPosition?.title || "Pegawai PSPK",
      startDate: employee.joinDate,
      endDate: employee.endDate,
      isCurrent: !isAlumni,
      description: employee.currentDepartment?.name
        ? `Divisi/Unit: ${employee.currentDepartment.name}`
        : null,
    },
    ...employee.workExperiences.map((w) => ({
      id: w.id,
      companyName: w.companyName,
      jobTitle: w.jobTitle,
      startDate: w.startDate,
      endDate: w.endDate,
      isCurrent: false,
      description: w.description,
    })),
  ];

  return {
    id: employee.id,
    sourceType: "EMPLOYEE",
    subSource: isAlumni ? "ALUMNI" : "EMPLOYEE",
    fullName: employee.fullName,
    email: resolveEmployeeContactEmail(employee) ?? "",
    phone: employee.phone,
    headline: [employee.currentPosition?.title, employee.currentDepartment?.name]
      .filter(Boolean)
      .join(" • ") || null,
    currentTitle: employee.currentPosition?.title || null,
    currentCompany: "PSPK",
    domicileCity: employee.addresses[0]?.city || null,
    highestEducation: topEdu?.level || null,
    institution: topEdu?.institution || null,
    major: topEdu?.major || null,
    graduationYear: topEdu?.graduationYear || null,
    yearsOfExperience: computedYears,
    skills: linkedCand?.skills ?? [],
    domains: linkedCand?.domains ?? [],
    source: isAlumni ? "Alumni PSPK" : "Pegawai PSPK",
    linkedinUrl: linkedCand?.linkedinUrl ?? null,
    portfolioUrl: linkedCand?.portfolioUrl ?? null,
    statusBadge: employee.status,
    notes: canManage ? (linkedCand?.notes ?? null) : null,
    consentBasis: linkedCand?.consentBasis ?? null,
    consentGivenAt: linkedCand?.consentGivenAt ?? null,
    doNotContact: linkedCand?.doNotContact ?? false,
    doNotContactAt: linkedCand?.doNotContactAt ?? null,
    lastContactedAt: linkedCand?.lastContactedAt ?? null,
    retentionUntil: null,
    linkedEmployeeId: employee.id,
    linkedCandidateId: linkedCand?.id ?? null,
    canViewRecruitmentNotes,
    canManage,
    canContact,
    canExport,
    canPurge: false, // Pegawai tidak pernah di-purge dari CV Vault
    educations: employee.educations,
    workExperiences,
    documents: combinedDocs,
    applications:
      linkedCand?.applications.map((a) => ({
        id: a.id,
        jobOpeningId: a.jobOpeningId,
        jobTitle: a.jobOpening.title,
        stage: a.stage,
        submittedAt: a.submittedAt,
        internalNotes: canViewRecruitmentNotes ? a.internalNotes || a.notes : null,
        outcomeReason: canViewRecruitmentNotes ? a.outcomeReason : null,
      })) ?? [],
    contactLogs:
      linkedCand?.contactLogs.map((l) => ({
        id: l.id,
        channel: l.channel,
        subject: l.subject,
        summary: l.summary,
        outcome: l.outcome,
        contactedById: l.contactedById,
        contactedByName: actorNameMap.get(l.contactedById) || "Tim PSPK",
        contactedAt: l.contactedAt,
      })) ?? [],
    updatedAt: employee.updatedAt,
  };
}
