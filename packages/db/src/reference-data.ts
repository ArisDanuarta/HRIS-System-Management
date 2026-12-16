import {
  AssetCategory,
  EmploymentType,
  JkkRiskClass,
  SalaryCalcType,
  SalaryComponentCategory,
  SalaryTaxTreatment,
  SalaryComponentType,
  StatutoryParty,
  StatutoryProgram,
  WageType,
} from "@prisma/client";

export const DEFAULT_LEAVE_TYPES = [
  { name: "Cuti Tahunan", defaultQuotaDays: 12, isPaid: true, requiresAttachment: false },
  { name: "Cuti Sakit", defaultQuotaDays: 14, isPaid: true, requiresAttachment: true },
  { name: "Cuti Melahirkan", defaultQuotaDays: 90, isPaid: true, requiresAttachment: true },
  { name: "Cuti Penting", defaultQuotaDays: 5, isPaid: true, requiresAttachment: false },
] as const;

export const DEFAULT_EMPLOYMENT_TYPES: Array<{
  code: string;
  name: string;
  category: EmploymentType;
  wageType: WageType;
  appliesBpjs: boolean;
  defaultHourlyRate: number | null;
  description: string;
}> = [
  {
    code: "PERMANENT",
    name: "Pegawai Tetap (Permanent)",
    category: "PERMANENT",
    wageType: "MONTHLY",
    appliesBpjs: true,
    defaultHourlyRate: null,
    description:
      "Pegawai tetap lembaga dengan skema gaji bulanan penuh, tunjangan, dan benefit organisasi.",
  },
  {
    code: "PKWT_RISET",
    name: "PKWT Riset Kebijakan (Gaji Bulanan)",
    category: "FIXED_TERM",
    wageType: "MONTHLY",
    appliesBpjs: true,
    defaultHourlyRate: null,
    description:
      "Perjanjian Kerja Waktu Tertentu (PKWT) untuk proyek riset berjangka dengan skema upah bulanan.",
  },
  {
    code: "PKWT_HOURLY",
    name: "PKWT Freelance / Peneliti Lepas (Upah Per Jam)",
    category: "FIXED_TERM",
    wageType: "HOURLY",
    appliesBpjs: false,
    defaultHourlyRate: 30000,
    description:
      "Staf PKWT lepas berbasis jam kerja terverifikasi lembar timesheet disetujui Project Lead (No Work, No Pay).",
  },
  {
    code: "PART_TIME_PROJECT",
    name: "Paruh Waktu / Proyek Ad-Hoc",
    category: "PART_TIME_PROJECT",
    wageType: "MONTHLY",
    appliesBpjs: false,
    defaultHourlyRate: null,
    description: "Penugasan paruh waktu fleksibel per deliverables proyek riset tertentu.",
  },
  {
    code: "INTERNSHIP",
    name: "Program Magang Riset (Internship)",
    category: "PART_TIME_PROJECT",
    wageType: "MONTHLY",
    appliesBpjs: false,
    defaultHourlyRate: null,
    description: "Peserta program magang mahasiswa / fresh graduate dengan uang saku bulanan.",
  },
];

export const DEFAULT_WORK_SCHEDULE = {
  name: "Jadwal Kerja Reguler PSPK",
  workStartTime: "09:00",
  workEndTime: "17:00",
  gracePeriodMins: 15,
  workingDays: [1, 2, 3, 4, 5],
  isFlexible: false,
  isDefault: true,
};

export const DEFAULT_PAYROLL_SETTING = {
  institutionName: "Pusat Studi Pendidikan & Kebijakan",
  subHeader: "HR & Finance Division • Sistem Penggajian Elektronik",
  addressLine: "Gedung Edukasi Lt. 3, Jl. Kebijakan No. 45, Jakarta Selatan",
  borderStyle: "NAVY_SOLID",
  disclaimerText:
    "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah.",
  senderBankName: "Bank Central Asia (BCA)",
  senderAccountName: "Pusat Studi Pendidikan dan Kebijakan",
  senderBranch: "KCU Jakarta Rasuna Said",
  payrollTransferNote: "Payroll Gaji Pegawai PSPK",
  isDefault: true,
};

export const DEFAULT_SYSTEM_PREFERENCES = [
  {
    key: "system.max_upload_mb",
    value: "25",
    category: "PREFERENCE",
    description: "Batas ukuran maksimal berkas yang diunggah (MB)",
  },
  {
    key: "system.audit_retention_days",
    value: "365",
    category: "PREFERENCE",
    description: "Masa retensi penyimpanan log audit sistem (Hari)",
  },
  {
    key: "system.session_timeout_mins",
    value: "1440",
    category: "PREFERENCE",
    description: "Masa aktif kedaluwarsa sesi login pengguna (Menit)",
  },
] as const;

export const DEFAULT_TIMESHEET_SETTINGS = [
  {
    key: "timesheet.cutoff_day",
    value: "20",
    category: "TIMESHEET",
    description: "Tanggal cutoff akhir periode timesheet bulanan (1-28)",
  },
  {
    key: "timesheet.backdate_days",
    value: "2",
    category: "TIMESHEET",
    description: "Batas hari pengisian mundur tanpa wajib alasan keterlambatan",
  },
  {
    key: "timesheet.max_attachments_per_entry",
    value: "5",
    category: "TIMESHEET",
    description: "Jumlah maksimal lampiran bukti per entri harian timesheet",
  },
  {
    key: "timesheet.max_attachment_mb",
    value: "10",
    category: "TIMESHEET",
    description: "Ukuran maksimal per berkas lampiran bukti timesheet (MB)",
  },
  {
    key: "timesheet.timezone",
    value: "Asia/Jakarta",
    category: "TIMESHEET",
    description: "Zona waktu standar kantor untuk cutoff, payroll, pengingat, dan audit timesheet",
  },
] as const;

export interface SalaryComponentSeedItem {
  code: string;
  name: string;
  type: SalaryComponentType;
  calcType: SalaryCalcType;
  defaultValue: number;
  category: SalaryComponentCategory;
  taxTreatment: SalaryTaxTreatment;
  inBpjsBase: boolean;
  isPinned: boolean;
  slotCode: string | null;
  sortOrder: number;
  isSystem: boolean;
  isActive: boolean;
}

export const SALARY_COMPONENT_SEEDS: SalaryComponentSeedItem[] = [
  {
    code: "BASE_SALARY",
    name: "Gaji Pokok",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "BASE",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: true,
    isPinned: true,
    slotCode: "BASE_SALARY",
    sortOrder: 10,
    isSystem: true,
    isActive: false,
  },
  {
    code: "ALLOWANCE_POSITION",
    name: "Tunjangan Jabatan",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_FIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: true,
    isPinned: true,
    slotCode: "ALW_POSITION",
    sortOrder: 20,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALLOWANCE_COMMUNICATION",
    name: "Tunjangan Komunikasi",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_FIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: true,
    isPinned: true,
    slotCode: "ALW_COMMUNICATION",
    sortOrder: 30,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALW_DAILY",
    name: "Tunjangan Harian",
    type: "EARNING",
    calcType: "DAILY_ATTENDANCE",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ALW_DAILY",
    sortOrder: 40,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALLOWANCE_OTHER",
    name: "Tunjangan Lainnya",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ALW_OTHER",
    sortOrder: 50,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALW_BUSINESS_TRIP",
    name: "Tunjangan Perjalanan Dinas",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: false,
    slotCode: "ALW_BUSINESS_TRIP",
    sortOrder: 52,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALW_COMPENSATION",
    name: "Tunjangan Kompensasi",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: false,
    slotCode: "ALW_COMPENSATION",
    sortOrder: 54,
    isSystem: false,
    isActive: true,
  },
  {
    code: "ALLOWANCE_TRANSPORT",
    name: "Tunjangan Transportasi & Mobilitas",
    type: "EARNING",
    calcType: "MANUAL",
    defaultValue: 0,
    category: "ALLOWANCE_NONFIXED",
    taxTreatment: "TAXABLE_CASH",
    inBpjsBase: false,
    isPinned: false,
    slotCode: null,
    sortOrder: 55,
    isSystem: false,
    isActive: true,
  },
  // Premi Yayasan (Pendapatan)
  {
    code: "ER_JKK_EARN",
    name: "Tunjangan Premi JKK (Yayasan)",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "TAXABLE_NATURA",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JKK_EARN",
    sortOrder: 60,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JKM_EARN",
    name: "Tunjangan Premi JKM (Yayasan)",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "TAXABLE_NATURA",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JKM_EARN",
    sortOrder: 70,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JHT_EARN",
    name: "Tunjangan Premi JHT (Yayasan)",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JHT_EARN",
    sortOrder: 80,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JP_EARN",
    name: "Tunjangan Premi JP (Yayasan)",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JP_EARN",
    sortOrder: 90,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_KES_EARN",
    name: "Tunjangan BPJS Kes (Yayasan)",
    type: "EARNING",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "TAXABLE_NATURA",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_KES_EARN",
    sortOrder: 100,
    isSystem: true,
    isActive: true,
  },
  // Premi Yayasan (Potongan cermin)
  {
    code: "ER_JKK_DED",
    name: "Premi JKK (Yayasan)",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JKK_DED",
    sortOrder: 210,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JKM_DED",
    name: "Premi JKM (Yayasan)",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JKM_DED",
    sortOrder: 220,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JHT_DED",
    name: "Premi JHT (Yayasan)",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JHT_DED",
    sortOrder: 230,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_JP_DED",
    name: "Premi JP (Yayasan)",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_JP_DED",
    sortOrder: 240,
    isSystem: true,
    isActive: true,
  },
  {
    code: "ER_KES_DED",
    name: "Premi BPJS Kes (Yayasan)",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "EMPLOYER_BENEFIT",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "ER_KES_DED",
    sortOrder: 250,
    isSystem: true,
    isActive: true,
  },
  // Iuran Karyawan & Pajak
  {
    code: "DED_BPJS_TK",
    name: "Premi JHT (Karyawan)",
    type: "DEDUCTION",
    calcType: "PERCENT_OF_BASE",
    defaultValue: 2,
    category: "EMPLOYEE_CONTRIBUTION",
    taxTreatment: "PENSION_DEDUCTION",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "EE_JHT",
    sortOrder: 260,
    isSystem: true,
    isActive: true,
  },
  {
    code: "EE_JP",
    name: "Premi JP (Karyawan)",
    type: "DEDUCTION",
    calcType: "PERCENT_OF_BASE",
    defaultValue: 1,
    category: "EMPLOYEE_CONTRIBUTION",
    taxTreatment: "PENSION_DEDUCTION",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "EE_JP",
    sortOrder: 270,
    isSystem: true,
    isActive: true,
  },
  {
    code: "DED_BPJS_KES",
    name: "Premi BPJS Kes (Karyawan)",
    type: "DEDUCTION",
    calcType: "PERCENT_OF_BASE",
    defaultValue: 1,
    category: "EMPLOYEE_CONTRIBUTION",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "EE_KES",
    sortOrder: 280,
    isSystem: true,
    isActive: true,
  },
  {
    code: "DED_PPH21",
    name: "PPh 21",
    type: "DEDUCTION",
    calcType: "FIXED",
    defaultValue: 0,
    category: "TAX",
    taxTreatment: "NON_TAXABLE",
    inBpjsBase: false,
    isPinned: true,
    slotCode: "PPH21",
    sortOrder: 290,
    isSystem: true,
    isActive: false,
  },
];

export interface StatutoryRateSeedItem {
  program: StatutoryProgram;
  party: StatutoryParty;
  riskClass?: JkkRiskClass | null;
  rate: number;
  wageCap: number | null;
  effectiveFrom: Date;
  effectiveTo?: Date | null;
  note: string;
  sourceRef: string;
}

export const BASE_STATUTORY_RATES: StatutoryRateSeedItem[] = [
  // BPJS Kesehatan (Perpres 64/2020)
  {
    program: "BPJS_KES",
    party: "EMPLOYER",
    rate: 0.04,
    wageCap: 12000000,
    effectiveFrom: new Date("2020-01-01"),
    note: "BPJS Kesehatan porsi Yayasan 4% (batas upah Rp12.000.000)",
    sourceRef: "Perpres 64/2020",
  },
  {
    program: "BPJS_KES",
    party: "EMPLOYEE",
    rate: 0.01,
    wageCap: 12000000,
    effectiveFrom: new Date("2020-01-01"),
    note: "BPJS Kesehatan porsi Karyawan 1% (batas upah Rp12.000.000)",
    sourceRef: "Perpres 64/2020",
  },
  // JHT (PP 46/2015)
  {
    program: "JHT",
    party: "EMPLOYER",
    rate: 0.037,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JHT porsi Yayasan 3,7%",
    sourceRef: "PP 46/2015",
  },
  {
    program: "JHT",
    party: "EMPLOYEE",
    rate: 0.02,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JHT porsi Karyawan 2%",
    sourceRef: "PP 46/2015",
  },
  // JP 2023 (PP 45/2015 — berlaku Mar 2023 – Feb 2024)
  {
    program: "JP",
    party: "EMPLOYER",
    rate: 0.02,
    wageCap: 9559600,
    effectiveFrom: new Date("2023-03-01"),
    effectiveTo: new Date("2024-02-29"),
    note: "JP porsi Yayasan 2% (batas upah Maret 2023)",
    sourceRef: "PP 45/2015",
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    rate: 0.01,
    wageCap: 9559600,
    effectiveFrom: new Date("2023-03-01"),
    effectiveTo: new Date("2024-02-29"),
    note: "JP porsi Karyawan 1% (batas upah Maret 2023)",
    sourceRef: "PP 45/2015",
  },
  // JP 2024 (PP 45/2015 — berlaku Mar 2024 – Feb 2025)
  {
    program: "JP",
    party: "EMPLOYER",
    rate: 0.02,
    wageCap: 10042300,
    effectiveFrom: new Date("2024-03-01"),
    effectiveTo: new Date("2025-02-28"),
    note: "JP porsi Yayasan 2% (batas upah Maret 2024)",
    sourceRef: "PP 45/2015",
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    rate: 0.01,
    wageCap: 10042300,
    effectiveFrom: new Date("2024-03-01"),
    effectiveTo: new Date("2025-02-28"),
    note: "JP porsi Karyawan 1% (batas upah Maret 2024)",
    sourceRef: "PP 45/2015",
  },
  // JP 2025 (PP 45/2015 — berlaku Mar 2025 – Feb 2026)
  {
    program: "JP",
    party: "EMPLOYER",
    rate: 0.02,
    wageCap: 10547400,
    effectiveFrom: new Date("2025-03-01"),
    effectiveTo: new Date("2026-02-28"),
    note: "JP porsi Yayasan 2% (batas upah Maret 2025)",
    sourceRef: "PP 45/2015",
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    rate: 0.01,
    wageCap: 10547400,
    effectiveFrom: new Date("2025-03-01"),
    effectiveTo: new Date("2026-02-28"),
    note: "JP porsi Karyawan 1% (batas upah Maret 2025)",
    sourceRef: "PP 45/2015",
  },
  // JP 2026 (berlaku mulai Mar 2026)
  {
    program: "JP",
    party: "EMPLOYER",
    rate: 0.02,
    wageCap: 11086300,
    effectiveFrom: new Date("2026-03-01"),
    effectiveTo: null,
    note: "JP porsi Yayasan 2% (batas upah Maret 2026)",
    sourceRef: "Surat BPJS TK B/1226/022026",
  },
  {
    program: "JP",
    party: "EMPLOYEE",
    rate: 0.01,
    wageCap: 11086300,
    effectiveFrom: new Date("2026-03-01"),
    effectiveTo: null,
    note: "JP porsi Karyawan 1% (batas upah Maret 2026)",
    sourceRef: "Surat BPJS TK B/1226/022026",
  },
  // JKK 5 kelas risiko (PP 44/2015)
  {
    program: "JKK",
    party: "EMPLOYER",
    riskClass: "VERY_LOW",
    rate: 0.0024,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKK Risiko Sangat Rendah (0,24%)",
    sourceRef: "PP 44/2015",
  },
  {
    program: "JKK",
    party: "EMPLOYER",
    riskClass: "LOW",
    rate: 0.0054,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKK Risiko Rendah (0,54%)",
    sourceRef: "PP 44/2015",
  },
  {
    program: "JKK",
    party: "EMPLOYER",
    riskClass: "MEDIUM",
    rate: 0.0089,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKK Risiko Sedang (0,89%)",
    sourceRef: "PP 44/2015",
  },
  {
    program: "JKK",
    party: "EMPLOYER",
    riskClass: "HIGH",
    rate: 0.0127,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKK Risiko Tinggi (1,27%)",
    sourceRef: "PP 44/2015",
  },
  {
    program: "JKK",
    party: "EMPLOYER",
    riskClass: "VERY_HIGH",
    rate: 0.0174,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKK Risiko Sangat Tinggi (1,74%)",
    sourceRef: "PP 44/2015",
  },
  // JKM (PP 44/2015)
  {
    program: "JKM",
    party: "EMPLOYER",
    rate: 0.003,
    wageCap: null,
    effectiveFrom: new Date("2015-07-01"),
    note: "JKM porsi Yayasan 0,30%",
    sourceRef: "PP 44/2015",
  },
];

export const DEFAULT_DOCUMENT_CATEGORIES: Array<{
  name: string;
  codePrefix: string;
  color: string;
  description: string;
}> = [
  {
    name: "Kebijakan Lembaga",
    codePrefix: "KBJ-",
    color: "amber",
    description: "Surat Keputusan, Kebijakan Direksi, dan Regulasi Internal PSPK",
  },
  {
    name: "SOP HR & Kepegawaian",
    codePrefix: "SOP-HR-",
    color: "blue",
    description: "Standar Operasional Prosedur Divisi SDM & Budaya Organisasi",
  },
  {
    name: "SOP IT & Keamanan Siber",
    codePrefix: "SOP-IT-",
    color: "indigo",
    description: "Standar Operasional Prosedur Infrastruktur TI & Keamanan Siber",
  },
  {
    name: "SOP Keuangan & Anggaran",
    codePrefix: "SOP-KEU-",
    color: "emerald",
    description: "Standar Operasional Prosedur Finansial, Perpajakan & Pengadaan",
  },
  {
    name: "SOP Operasional & Umum",
    codePrefix: "SOP-UMUM-",
    color: "slate",
    description: "Standar Operasional Prosedur Fasilitas, Logistik & Tata Kelola Kantor",
  },
];

export const DEFAULT_ASSET_TYPES: Array<{
  name: string;
  category: AssetCategory;
  description: string;
}> = [
  { name: "Laptop", category: "IT", description: "Laptop operasional staf/peneliti riset" },
  {
    name: "Monitor Eksternal",
    category: "IT",
    description: "Layar monitor eksternal meja kerja",
  },
  {
    name: "Smartphone Uji",
    category: "IT",
    description: "Perangkat smartphone uji aplikasi mobile & QA",
  },
  {
    name: "Printer & Scanner",
    category: "IT",
    description: "Perangkat cetak dan pemindai dokumen kantor",
  },
  {
    name: "Meja Kerja",
    category: "NON_IT",
    description: "Meja kerja workstation staf ergonomis",
  },
  {
    name: "Kursi Ergonomis",
    category: "NON_IT",
    description: "Kursi kerja ergonomis beroda",
  },
  {
    name: "Proyektor Rapat",
    category: "NON_IT",
    description: "Proyektor ruang meeting dan presentasi",
  },
  {
    name: "Kendaraan Operasional",
    category: "NON_IT",
    description: "Kendaraan operasional dinas lembaga",
  },
];

export const DEFAULT_ASSET_LOCATIONS: Array<{
  name: string;
  building: string;
  floor: string;
  description: string;
}> = [
  {
    name: "Ruang Kerja Utama Lt. 3",
    building: "Gedung Edukasi",
    floor: "Lt. 3",
    description: "Area kerja terbuka staf dan tim riset kebijakan",
  },
  {
    name: "Ruang Rapat Riset",
    building: "Gedung Edukasi",
    floor: "Lt. 3",
    description: "Ruang rapat utama kapasitas 12 orang dengan proyektor",
  },
  {
    name: "Ruang Server & IT",
    building: "Gedung Edukasi",
    floor: "Lt. 3",
    description: "Ruang infrastruktur jaringan, server, dan perangkat TI",
  },
  {
    name: "Ruang Finansial & HR",
    building: "Gedung Edukasi",
    floor: "Lt. 3",
    description: "Ruang kerja divisi keuangan dan tata kelola SDM",
  },
  {
    name: "Gudang Logistik & Inventaris",
    building: "Gedung Edukasi",
    floor: "Lt. 1",
    description: "Tempat penyimpanan stok aset dan fasilitas operasional",
  },
];
