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

export const CANDIDATE_DOC_CATEGORY_LABELS: Record<CandidateDocCategory, string> = {
  CV: "CV / Resume",
  EXPERIENCE_LETTER: "Surat Pengalaman Kerja (Paklaring)",
  DIPLOMA: "Ijazah & Transkrip",
  CERTIFICATE: "Sertifikat",
  PORTFOLIO: "Portofolio",
  OTHER: "Berkas Lainnya",
};

export const EMPLOYEE_DOC_CATEGORY_LABELS: Record<string, string> = {
  CV: "CV / Resume",
  DIPLOMA: "Ijazah & Transkrip",
  CERTIFICATE: "Sertifikat",
  EXPERIENCE_LETTER: "Surat Pengalaman Kerja (Paklaring)",
  PREVIOUS_EMPLOYER_LETTER: "Surat Keterangan Kerja Sebelumnya",
};

export const CANDIDATE_AVAILABILITY_LABELS: Record<string, string> = {
  AVAILABLE: "Tersedia",
  SHORTLISTED: "Masuk Shortlist",
  HIRED: "Sudah Bergabung",
  NOT_AVAILABLE: "Tidak Tersedia",
  ARCHIVED: "Diarsipkan",
};

export const APPLICATION_STAGE_LABELS: Record<string, string> = {
  APPLIED: "Baru Masuk",
  SCREENING: "Diseleksi",
  INTERVIEW: "Wawancara",
  OFFER: "Penawaran",
  HIRED: "Diterima",
  REJECTED: "Tidak Lanjut",
  WITHDRAWN: "Mengundurkan Diri",
};

export const CONTACT_CHANNEL_LABELS: Record<string, string> = {
  EMAIL: "Email",
  WHATSAPP: "WhatsApp",
  PHONE: "Telepon",
  OTHER: "Lainnya",
};

export const CONTACT_OUTCOME_LABELS: Record<string, string> = {
  INTERESTED: "Berminat",
  NOT_INTERESTED: "Belum berminat",
  NO_RESPONSE: "Tidak merespons",
  FOLLOW_UP: "Perlu tindak lanjut",
};

export const MAX_ZIP_EXPORT_PROFILES = 50;
export const MAX_ZIP_EXPORT_BYTES = 150 * 1024 * 1024; // 150 MB
export const MAX_BULK_EMAIL_RECIPIENTS = 100;
export const DEFAULT_RETENTION_YEARS = 2;

/**
 * Normalisasi nomor telepon Indonesia ke format internasional WhatsApp (628...).
 * Mengembalikan null jika tidak ada angka valid (min. 8 digit).
 */
export function normalizeWhatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("0")) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith("8")) {
    return `62${digits}`;
  }
  return digits;
}

/**
 * Membentuk URL WhatsApp `wa.me` secara aman.
 */
export function buildWhatsappUrl(
  phone: string | null | undefined,
  prefillMessage?: string,
): string | null {
  const normalized = normalizeWhatsappNumber(phone);
  if (!normalized) return null;
  if (prefillMessage && prefillMessage.trim()) {
    return `https://wa.me/${normalized}?text=${encodeURIComponent(prefillMessage.trim())}`;
  }
  return `https://wa.me/${normalized}`;
}
