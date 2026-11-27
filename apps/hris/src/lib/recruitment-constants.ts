export const JOB_OPENING_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draf",
  OPEN: "Dibuka",
  CLOSED: "Ditutup",
  ARCHIVED: "Diarsipkan",
};

export const RECRUITMENT_EMPLOYMENT_TYPES = [
  "Pegawai Tetap",
  "PKWT Riset",
  "PKWT Operasional",
  "Paruh Waktu / Proyek",
  "Magang Riset",
] as const;

export const CUSTOM_QUESTION_TYPES = [
  "short_text",
  "paragraph",
  "single_choice",
  "multiple_choice",
  "yes_no",
] as const;

export type CustomQuestionType = (typeof CUSTOM_QUESTION_TYPES)[number];

export const CUSTOM_QUESTION_TYPE_LABELS: Record<CustomQuestionType, string> = {
  short_text: "Teks pendek",
  paragraph: "Paragraf",
  single_choice: "Pilihan tunggal",
  multiple_choice: "Pilihan ganda",
  yes_no: "Ya / Tidak",
};

export interface CustomFormQuestion {
  id: string;
  label: string;
  type: CustomQuestionType;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface JobFormSchema {
  builtInFields: {
    phoneRequired: boolean;
    domicileRequired: boolean;
    educationRequired: boolean;
    currentPositionRequired: boolean;
  };
  optionalFields: {
    linkedin: boolean;
    portfolio: boolean;
    salaryExpectation: boolean;
    availableStartDate: boolean;
    workHistory: boolean;
    skillsAndDomains: boolean;
  };
  customQuestions: CustomFormQuestion[];
  documents: {
    maxFileSizeMb: number;
    maxFilesCount: number;
    enabledCategories: Array<
      "CV" | "EXPERIENCE_LETTER" | "DIPLOMA" | "CERTIFICATE" | "PORTFOLIO" | "OTHER"
    >;
    requiredCategories: Array<
      "CV" | "EXPERIENCE_LETTER" | "DIPLOMA" | "CERTIFICATE" | "PORTFOLIO" | "OTHER"
    >;
  };
}

export const DEFAULT_JOB_FORM_SCHEMA: JobFormSchema = {
  builtInFields: {
    phoneRequired: true,
    domicileRequired: true,
    educationRequired: true,
    currentPositionRequired: false,
  },
  optionalFields: {
    linkedin: true,
    portfolio: false,
    salaryExpectation: false,
    availableStartDate: true,
    workHistory: true,
    skillsAndDomains: true,
  },
  customQuestions: [],
  documents: {
    maxFileSizeMb: 10,
    maxFilesCount: 6,
    enabledCategories: ["CV", "EXPERIENCE_LETTER", "DIPLOMA", "CERTIFICATE"],
    requiredCategories: ["CV"],
  },
};

export interface RecruitmentEmailTemplates {
  received: { subject: string; body: string };
  interview: { subject: string; body: string };
  rejected: { subject: string; body: string };
  outreach: { subject: string; body: string };
}

export const DEFAULT_RECRUITMENT_EMAIL_TEMPLATES: RecruitmentEmailTemplates = {
  received: {
    subject: "Lamaran Anda untuk {posisi} sudah kami terima",
    body: `Halo {nama},

Terima kasih sudah melamar sebagai {posisi} di PSPK. Lamaran Anda sudah masuk dan akan kami tinjau.

Bila profil Anda sesuai, kami akan menghubungi Anda lewat email ini. Prosesnya bisa memakan waktu beberapa minggu.

Salam,
Tim PSPK`,
  },
  interview: {
    subject: "Undangan wawancara untuk posisi {posisi}",
    body: `Halo {nama},

Terima kasih sudah melamar sebagai {posisi} di PSPK. Kami tertarik berbincang lebih lanjut dengan Anda.

Waktu: {tanggal dan jam}
Tempat/tautan: {lokasi atau link}

Mohon konfirmasi kehadiran dengan membalas email ini. Bila jadwalnya kurang cocok, beri tahu kami waktu yang lebih nyaman.

Salam,
{nama pengirim}, PSPK`,
  },
  rejected: {
    subject: "Kabar dari PSPK untuk lamaran {posisi}",
    body: `Halo {nama},

Terima kasih sudah meluangkan waktu melamar sebagai {posisi} di PSPK dan mengikuti prosesnya.

Setelah kami pertimbangkan, untuk saat ini kami belum bisa melanjutkan proses Anda. Keputusan ini bukan cerminan kemampuan Anda; kami sedang mencari profil yang paling sesuai dengan kebutuhan posisi ini.

Dengan izin Anda, data dan berkas yang sudah dikirim tetap kami simpan, dan kami akan menghubungi Anda bila ada peluang lain yang cocok. Bila Anda ingin data dihapus, balas email ini dan kami akan memprosesnya.

Semoga sukses untuk langkah Anda berikutnya.

Salam,
Tim PSPK`,
  },
  outreach: {
    subject: "Peluang bergabung di PSPK: {posisi}",
    body: `Halo {nama},

Beberapa waktu lalu Anda pernah melamar ke PSPK. Saat ini kami membuka peluang baru untuk {posisi} dan profil Anda tampak sesuai.

Bila Anda berminat, balas email ini atau kirim kabar ke {kontak}. Bila Anda tidak ingin dihubungi lagi, cukup beri tahu kami dan kami akan menghormatinya.

Salam,
{nama pengirim}, PSPK`,
  },
};

export const DEFAULT_CONSENT_TEXT =
  "Saya setuju data dan berkas saya disimpan oleh PSPK untuk keperluan rekrutmen, termasuk peluang di masa mendatang, selama {masa simpan}. Saya dapat meminta data saya dihapus kapan saja dengan menghubungi {email kontak}.";

export const DEFAULT_RECRUITMENT_CONTACT_EMAIL = "hr@pspk.id";

export const TALENT_EMAIL_REPLY_MODES = [
  "ORGANIZATION_HR",
  "SENDER_PERSONAL",
  "NO_REPLY",
] as const;

export type TalentEmailReplyMode = (typeof TALENT_EMAIL_REPLY_MODES)[number];

export const DEFAULT_RECRUITMENT_POSITIONS = [
  "Peneliti Kebijakan Pendidikan",
  "Analis Data & Riset Kuantitatif",
  "Koordinator Program & Advokasi",
  "Staf Operasional & Keuangan",
  "Magang Riset",
];

export const DEFAULT_RECRUITMENT_DOMAINS = [
  "Pendidikan Dasar & Menengah",
  "Kebijakan Publik",
  "Riset Kuantitatif",
  "Riset Kualitatif",
  "Advokasi & Komunikasi",
  "Manajemen Program",
  "Operasional & Keuangan",
  "Data & Teknologi",
] as const;

export const DEFAULT_RECRUITMENT_SKILLS = [
  "Analisis Kebijakan",
  "Policy Brief",
  "Stata / R",
  "Python / SQL",
  "Evaluasi Program",
  "Riset Lapangan",
  "Fasilitasi Stakeholder",
  "Penulisan Ilmiah",
] as const;

export const RECRUITMENT_SETTING_KEYS = {
  RETENTION_YEARS: "recruitment.retention_years",
  CONSENT_TEXT: "recruitment.consent_text",
  CONSENT_VERSION: "recruitment.consent_version",
  CONTACT_EMAIL: "recruitment.contact_email",
  EMAIL_TEMPLATES: "recruitment.email_templates",
  DEFAULT_POSITIONS: "recruitment.default_positions",
} as const;

export const APPLICATION_BOARD_STAGES = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
] as const;

export const ALL_APPLICATION_STAGES = [
  ...APPLICATION_BOARD_STAGES,
  "WITHDRAWN",
] as const;

export type ApplicationStageKey = (typeof ALL_APPLICATION_STAGES)[number];

export const DEFAULT_REJECTION_REASONS = [
  "Kualifikasi belum sesuai kebutuhan posisi",
  "Pengalaman kerja belum memenuhi kriteria",
  "Ekspektasi kompensasi melebihi anggaran",
  "Posisi sudah terisi oleh kandidat lain",
  "Tidak menghadiri atau membatalkan jadwal wawancara",
] as const;

export const APPLICATION_STAGE_BADGE_MAP: Record<string, string> = {
  APPLIED: "bg-blue-50 text-[#102E50] border-blue-200",
  SCREENING: "bg-amber-50 text-amber-800 border-amber-200",
  INTERVIEW: "bg-purple-50 text-purple-800 border-purple-200",
  OFFER: "bg-indigo-50 text-indigo-800 border-indigo-200",
  HIRED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-50 text-[#A8281C] border-rose-200",
  WITHDRAWN: "bg-slate-100 text-slate-600 border-slate-200",
};

export function interpolateRecruitmentTemplate(
  template: string,
  vars: {
    nama: string;
    posisi: string;
    tanggal?: string;
    lokasi?: string;
    kontak?: string;
    namaPengirim?: string;
  },
): string {
  return template
    .replace(/\{nama\}/gi, vars.nama)
    .replace(/\{posisi\}/gi, vars.posisi)
    .replace(/\{tanggal dan jam\}|\{tanggal\}/gi, vars.tanggal || "(jadwal akan dikonfirmasi)")
    .replace(/\{lokasi atau link\}|\{lokasi\}/gi, vars.lokasi || "(lokasi/tautan akan dikonfirmasi)")
    .replace(/\{kontak\}/gi, vars.kontak || "hr@pspk.id")
    .replace(/\{nama pengirim\}/gi, vars.namaPengirim || "Tim HR");
}
