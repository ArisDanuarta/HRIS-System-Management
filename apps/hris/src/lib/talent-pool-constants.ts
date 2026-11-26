/**
 * Kategori berkas pegawai yang aman untuk ditampilkan & dicari di CV Vault.
 * Sengaja TIDAK memuat dokumen identitas/finansial/kompensasi:
 * KTP, NPWP, FAMILY_CARD, BANK_BOOK, BPJS*, SKCK, CONTRACT, OFFER_LETTER, NDA, MARRIAGE_CERT, HEALTH_CERT, OTHER.
 */
export const TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES = [
  "CV",
  "DIPLOMA",
  "CERTIFICATE",
  "EXPERIENCE_LETTER",
  "PREVIOUS_EMPLOYER_LETTER",
] as const;

export type TalentSafeEmployeeDocCategory =
  (typeof TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES)[number];

export const CANDIDATE_DOC_CATEGORIES = [
  "CV",
  "EXPERIENCE_LETTER",
  "DIPLOMA",
  "CERTIFICATE",
  "PORTFOLIO",
  "OTHER",
] as const;

export type CandidateDocCategory = (typeof CANDIDATE_DOC_CATEGORIES)[number];
