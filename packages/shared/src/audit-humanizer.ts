import { formatDate, formatDateTime, formatRupiah } from "./formatters";

export interface AuditLogHumanizerInput {
  app?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown | null;
  after?: unknown | null;
}

export interface AuditChangeRow {
  fieldKey: string;
  fieldLabel: string;
  beforeDisplay: string;
  afterDisplay: string;
  changed: boolean;
}

export interface AuditLogSummary {
  appLabel: string;
  actionLabel: string;
  actionVerb: string;
  entityLabel: string;
  targetLabel: string | null;
  headline: string;
  detailHint: string | null;
  changes: AuditChangeRow[];
  changedCount: number;
}

const APP_LABELS: Record<string, string> = {
  sysmgmt: "System Management",
  hris: "HRIS",
  system: "Sistem Inti",
};

const ACTION_LABELS: Record<string, { label: string; verb: string }> = {
  CREATE: { label: "Tambah Data", verb: "Menambahkan" },
  UPDATE: { label: "Ubah Data", verb: "Mengubah" },
  DELETE: { label: "Hapus Data", verb: "Menghapus" },
  DELETE_DOCUMENT: { label: "Hapus Dokumen", verb: "Menghapus dokumen" },
  UPLOAD: { label: "Unggah Berkas", verb: "Mengunggah" },
  UPLOAD_DOCUMENT: { label: "Unggah Dokumen", verb: "Mengunggah dokumen" },
  ARCHIVE: { label: "Arsipkan", verb: "Mengarsipkan" },
  LOGIN: { label: "Masuk Sistem", verb: "Masuk ke sistem" },
  LOGOUT: { label: "Keluar Sistem", verb: "Keluar dari sistem" },
  LOGIN_FAILED: { label: "Gagal Masuk", verb: "Gagal masuk ke sistem" },
  EXPORT: { label: "Ekspor Data", verb: "Mengekspor" },
  IMPORT: { label: "Impor Data", verb: "Mengimpor" },
  VIEW: { label: "Lihat Data", verb: "Melihat" },
  VIEW_SENSITIVE: { label: "Akses Data Sensitif", verb: "Membuka data sensitif pada" },
  REVEAL_PASSWORD: { label: "Buka Kata Sandi", verb: "Membuka kata sandi" },
  PERMISSION_CHANGE: { label: "Ubah Hak Akses", verb: "Mengubah hak akses" },
  CHECKOUT: { label: "Serah Terima Aset", verb: "Menyerahkan" },
  CHECKIN: { label: "Pengembalian Aset", verb: "Menerima pengembalian" },
  BATCH_UPSERT: { label: "Pembaruan Massal", verb: "Memperbarui secara massal" },
  UPDATE_STATUS: { label: "Ubah Status", verb: "Mengubah status" },
  CALCULATE: { label: "Hitung Penggajian", verb: "Menghitung" },
  APPROVE: { label: "Setujui", verb: "Menyetujui" },
  PUBLISH: { label: "Terbitkan", verb: "Menerbitkan" },
  LOCK: { label: "Kunci Periode", verb: "Mengunci" },
  UNLOCK: { label: "Buka Kunci", verb: "Membuka kunci" },
  FINALIZE: { label: "Finalisasi", verb: "Menyelesaikan" },
  HR_ADJUSTED: { label: "Penyesuaian HR", verb: "Melakukan penyesuaian HR pada" },
  OVERRIDE: { label: "Penyesuaian Manual", verb: "Melakukan penyesuaian manual pada" },
  LEAVE_REQUEST_CREATE: { label: "Ajukan Cuti", verb: "Mengajukan" },
  LEAVE_REQUEST_APPROVE: { label: "Setujui Cuti", verb: "Menyetujui" },
  LEAVE_REQUEST_REJECT: { label: "Tolak Cuti", verb: "Menolak" },
  LEAVE_REQUEST_CANCEL: { label: "Batalkan Cuti", verb: "Membatalkan" },
  ATTENDANCE_CHECKIN: { label: "Presensi Masuk", verb: "Mencatat presensi masuk" },
  ATTENDANCE_CHECKOUT: { label: "Presensi Keluar", verb: "Mencatat presensi keluar" },
  ATTENDANCE_BULK_CHECKOUT: { label: "Presensi Keluar Massal", verb: "Mencatat presensi keluar massal" },
  ATTENDANCE_CORRECT: { label: "Koreksi Presensi", verb: "Mengoreksi presensi" },
  SUBMITTED: { label: "Kirim Pengajuan", verb: "Mengirimkan" },
  RESUBMITTED: { label: "Kirim Ulang", verb: "Mengirim ulang" },
  WITHDRAWN: { label: "Tarik Pengajuan", verb: "Menarik kembali" },
  REVIEW_STARTED: { label: "Mulai Peninjauan", verb: "Memulai peninjauan" },
  REQUEST_REVISION: { label: "Minta Revisi", verb: "Meminta revisi" },
  REVISION_REQUESTED: { label: "Perlu Revisi", verb: "Meminta revisi" },
  SUBMIT_SELF_REVIEW: { label: "Kirim Penilaian Diri", verb: "Mengirim penilaian diri" },
  SUBMIT_MANAGER_REVIEW: { label: "Kirim Penilaian Atasan", verb: "Mengirim penilaian atasan" },
  ASSIGN_APPLICATION_REVIEWER: { label: "Tugaskan Peninjau", verb: "Menugaskan peninjau" },
  BULK_ASSIGN_APPLICATION_REVIEWER: {
    label: "Tugaskan Peninjau Massal",
    verb: "Menugaskan peninjau secara massal",
  },
  CHANGE_APPLICATION_STAGE: { label: "Ubah Tahap Lamaran", verb: "Mengubah tahap lamaran" },
  BULK_CHANGE_APPLICATION_STAGE: {
    label: "Ubah Tahap Massal",
    verb: "Mengubah tahap lamaran secara massal",
  },
  CHANGE_JOB_STATUS: { label: "Ubah Status Lowongan", verb: "Mengubah status lowongan" },
  DUPLICATE_JOB: { label: "Duplikat Lowongan", verb: "Menduplikasi lowongan" },
  SCHEDULE_INTERVIEW: { label: "Jadwalkan Wawancara", verb: "Menjadwalkan wawancara" },
  CONTACT_CANDIDATE: { label: "Hubungi Kandidat", verb: "Menghubungi kandidat" },
  BULK_CONTACT_CANDIDATE: { label: "Hubungi Kandidat Massal", verb: "Menghubungi kandidat secara massal" },
  SEND_APPLICATION_EMAIL: { label: "Kirim Email Lamaran", verb: "Mengirim email lamaran" },
  SEND_CANDIDATE_EMAIL: { label: "Kirim Email Kandidat", verb: "Mengirim email ke kandidat" },
  UPDATE_APPLICATION_NOTES: { label: "Perbarui Catatan Lamaran", verb: "Memperbarui catatan lamaran" },
  UPDATE_DO_NOT_CONTACT: { label: "Ubah Preferensi Kontak", verb: "Mengubah preferensi kontak" },
  UPDATE_RECRUITMENT_SETTINGS: { label: "Ubah Pengaturan Rekrutmen", verb: "Mengubah pengaturan rekrutmen" },
  CONVERT_CANDIDATE_TO_EMPLOYEE: {
    label: "Angkat Jadi Karyawan",
    verb: "Mengangkat kandidat menjadi karyawan",
  },
  PUBLIC_APPLICATION_SUBMIT: { label: "Lamaran Masuk", verb: "Menerima lamaran masuk" },
  EXTEND_RETENTION: { label: "Perpanjang Retensi", verb: "Memperpanjang masa retensi" },
  PURGE_CANDIDATE: { label: "Hapus Permanen Kandidat", verb: "Menghapus permanen data kandidat" },
  BROADCAST_EXPORT: { label: "Ekspor Broadcast", verb: "Mengekspor laporan broadcast" },
  BROADCAST_READ: { label: "Baca Broadcast", verb: "Membaca pengumuman" },
  BROADCAST_REMIND_UNREAD: { label: "Kirim Pengingat Broadcast", verb: "Mengirim pengingat broadcast" },
  BROADCAST_EMAIL_TEST: { label: "Uji Kirim Broadcast", verb: "Menguji pengiriman email broadcast" },
  BROADCAST_EMAIL_RESEND: { label: "Kirim Ulang Broadcast", verb: "Mengirim ulang email broadcast" },
  BROADCAST_EMAIL_CANCELED: { label: "Batalkan Broadcast", verb: "Membatalkan pengiriman broadcast" },
  BROADCAST_EMAIL_COMPLETED: { label: "Broadcast Selesai", verb: "Menyelesaikan pengiriman broadcast" },
  BROADCAST_PROCESS_FAILED: { label: "Broadcast Gagal", verb: "Gagal memproses broadcast" },
  BROADCAST_SCHEDULE_FAILED: { label: "Jadwal Broadcast Gagal", verb: "Gagal menjadwalkan broadcast" },
  BROADCAST_TEMPLATE_CREATE: { label: "Buat Templat Broadcast", verb: "Membuat templat broadcast" },
  BROADCAST_TEMPLATE_UPDATE: { label: "Ubah Templat Broadcast", verb: "Mengubah templat broadcast" },
  BROADCAST_TEMPLATE_DELETE: { label: "Hapus Templat Broadcast", verb: "Menghapus templat broadcast" },
  SYNC_GOOGLE_MEETINGS: { label: "Sinkronisasi Google Meet", verb: "Menyinkronkan rapat Google" },
  SYNC_HOLIDAYS_GOOGLE: { label: "Sinkronisasi Hari Libur", verb: "Menyinkronkan hari libur Google" },
  DISCONNECT_GOOGLE_CALENDAR: { label: "Putus Google Calendar", verb: "Memutuskan koneksi Google Calendar" },
};

const ENTITY_LABELS: Record<string, string> = {
  Asset: "Aset Inventaris",
  AssetAssignment: "Serah Terima Aset",
  AssetImage: "Foto Aset",
  AssetLocation: "Lokasi Penempatan Aset",
  AssetType: "Jenis / Tipe Aset",
  SoftwareLicense: "Lisensi Perangkat Lunak",
  Credential: "Akun & Kredensial",
  Document: "Dokumen / SOP",
  DocumentCategory: "Kategori Dokumen",
  DocumentVersion: "Versi Dokumen",
  User: "Akun Pengguna",
  UserAccount: "Akun Pengguna",
  UserRole: "Peran Pengguna",
  UserStatus: "Status Aktif Pengguna",
  UserAvatar: "Foto Profil Pengguna",
  UserPassword: "Kata Sandi Pengguna",
  UserPasswordReset: "Atur Ulang Kata Sandi",
  RolePermission: "Hak Akses Peran",
  RolePermissionReset: "Reset Hak Akses Peran",
  PermissionDescription: "Keterangan Hak Akses",
  SystemModuleSetting: "Pengaturan Modul Sistem",
  SystemSetting: "Pengaturan Sistem",
  AuditLog: "Buku Besar Audit Log",
  Employee: "Data Karyawan",
  EmployeeProfile: "Profil Karyawan",
  EmployeeDocument: "Dokumen Karyawan",
  EmployeePhoto: "Foto Karyawan",
  EmployeeSensitiveFields: "Data Sensitif Karyawan",
  EmployeeSalaryComponent: "Komponen Gaji Karyawan",
  EmploymentContract: "Kontrak Kerja",
  EmploymentTypeMaster: "Master Jenis Kepegawaian",
  Department: "Departemen / Divisi",
  Position: "Jabatan",
  Grade: "Golongan / Grade",
  GradeAllowanceDefault: "Tunjangan Dasar Grade",
  Attendance: "Catatan Presensi",
  WorkScheduleSetting: "Pengaturan Jam Kerja",
  Holiday: "Hari Libur Nasional",
  CalendarEvent: "Agenda Kalender",
  GoogleCalendarConnection: "Koneksi Google Calendar",
  LeaveBalance: "Saldo Cuti",
  LeaveRequest: "Pengajuan Cuti",
  LeaveType: "Jenis Cuti",
  TimesheetEntry: "Catatan Harian Timesheet",
  TimesheetEntryAttachment: "Lampiran Timesheet",
  TimesheetReviewer: "Peninjau Timesheet",
  TimesheetSubmission: "Pengajuan Timesheet",
  PayrollPeriod: "Periode Penggajian",
  PayrollSetting: "Pengaturan Slip & Bank",
  PayrollBranding: "Identitas Visual Slip Gaji",
  SalaryComponent: "Komponen Gaji",
  StatutoryRate: "Tarif BPJS & Regulasi",
  PayslipManualComponents: "Komponen Manual Slip Gaji",
  PayslipTimesheet: "Timesheet Slip Gaji",
  PayslipWorkingDays: "Hari Kerja Slip Gaji",
  PerformanceGoal: "Target Kinerja",
  PerformancePeriod: "Periode Penilaian Kinerja",
  PerformancePeriodStatus: "Status Periode Kinerja",
  PerformanceReport: "Laporan Kinerja",
  PerformanceReview: "Penilaian Kinerja",
  JobOpening: "Lowongan Kerja",
  Candidate: "Data Kandidat",
  Application: "Lamaran Kerja",
  CandidateContactLog: "Riwayat Kontak Kandidat",
  CandidateDocument: "Dokumen Kandidat",
  CandidateWorkExperience: "Pengalaman Kerja Kandidat",
  TalentPoolZip: "Arsip Talent Pool",
  EmailBroadcast: "Email Broadcast",
  EmailBroadcastRecipient: "Penerima Email Broadcast",
  BroadcastTemplate: "Templat Broadcast",
  BroadcastAttachment: "Lampiran Broadcast",
  BroadcastImage: "Gambar Broadcast",
};

const FIELD_LABELS: Record<string, string> = {
  id: "ID",
  name: "Nama",
  fullName: "Nama Lengkap",
  title: "Judul",
  assetTag: "Tag Aset",
  tag: "Tag",
  category: "Kategori",
  type: "Tipe",
  brand: "Merek",
  model: "Model",
  serialNumber: "Nomor Seri",
  status: "Status",
  location: "Lokasi",
  notes: "Catatan",
  note: "Catatan",
  description: "Keterangan",
  email: "Email",
  workEmail: "Email Kantor",
  personalEmail: "Email Pribadi",
  targetUserEmail: "Email Pengguna Target",
  username: "Nama Pengguna",
  url: "Tautan / URL",
  vendor: "Vendor",
  seatsTotal: "Total Kursi",
  seatsUsed: "Kursi Terpakai",
  purchaseDate: "Tanggal Pembelian",
  purchasePrice: "Harga Perolehan",
  expiresAt: "Tanggal Kedaluwarsa",
  isActive: "Status Aktif",
  enabled: "Diaktifkan",
  roles: "Peran",
  roleKey: "Kode Peran",
  roleName: "Nama Peran",
  permissionCount: "Jumlah Izin",
  permissions: "Daftar Hak Akses",
  key: "Kode",
  moduleKey: "Kode Modul",
  codePrefix: "Prefiks Kode",
  twoFactorType: "Autentikasi 2FA",
  mustChangePassword: "Wajib Ganti Sandi",
  reason: "Alasan",
  period: "Periode",
  totalNet: "Total Gaji Bersih",
  grossAmount: "Total Bruto",
  netAmount: "Total Bersih",
  count: "Jumlah Data",
  totalExported: "Jumlah Data Diekspor",
  exportType: "Format Ekspor",
  resetBy: "Direset Oleh",
  revealedAt: "Waktu Dibuka",
  lastRotatedAt: "Rotasi Terakhir",
  employeeNo: "Nomor Induk Karyawan",
  departmentName: "Departemen",
  positionTitle: "Jabatan",
  days: "Jumlah Hari",
  startDate: "Tanggal Mulai",
  endDate: "Tanggal Selesai",
  version: "Versi",
  visibility: "Visibilitas",
  fileName: "Nama Berkas",
  // Bidang Pengaturan Payroll & Regulasi
  program: "Program",
  party: "Pihak Penanggung",
  riskClass: "Tingkat Risiko",
  rate: "Tarif (%)",
  wageCap: "Batas Atas Upah",
  effectiveFrom: "Berlaku Sejak",
  effectiveTo: "Berlaku Sampai",
  sourceRef: "Referensi Aturan",
  sourceUrl: "Tautan Referensi",
  institutionName: "Nama Lembaga",
  subHeader: "Sub-Judul Slip",
  addressLine: "Alamat Lembaga",
  borderStyle: "Gaya Bingkai",
  disclaimerText: "Catatan Kaki Slip",
  senderBankName: "Bank Pengirim",
  senderAccountName: "Nama Pemilik Rekening",
  payrollTransferNote: "Berita Transfer Payroll",
  jkkRiskClass: "Kelas Risiko JKK",
  showBankInfo: "Tampilkan Info Bank",
  hasCustomLogo: "Memakai Logo Khusus",
  hasCustomBanner: "Memakai Banner Khusus",
  target: "Target Aset Visual",
};

const MONEY_FIELD_KEYS = new Set(["purchaseprice", "totalnet", "grossamount", "netamount", "wagecap"]);

function humanizeCodeFallback(raw: string): string {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatAuditAppLabel(app: string): string {
  const normalized = app.trim().toLowerCase();
  return APP_LABELS[normalized] ?? app.toUpperCase();
}

export function formatAuditActionLabel(action: string): string {
  const normalized = action.trim().toUpperCase();
  return ACTION_LABELS[normalized]?.label ?? humanizeCodeFallback(action);
}

function getActionVerb(action: string): string {
  const normalized = action.trim().toUpperCase();
  return ACTION_LABELS[normalized]?.verb ?? humanizeCodeFallback(action);
}

export function formatAuditEntityLabel(entityType: string): string {
  const trimmed = entityType.trim();
  return ENTITY_LABELS[trimmed] ?? humanizeCodeFallback(trimmed);
}

export function formatAuditFieldLabel(fieldKey: string): string {
  if (FIELD_LABELS[fieldKey]) {
    return FIELD_LABELS[fieldKey];
  }
  return humanizeCodeFallback(fieldKey);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/.test(value);
}

function formatAuditValue(fieldKey: string, value: unknown): string {
  if (value === null || value === undefined || value === "") {
    return "-";
  }
  if (value === "[disembunyikan]") {
    return "[Disembunyikan sistem]";
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }
  if (typeof value === "number") {
    if (MONEY_FIELD_KEYS.has(fieldKey.toLowerCase())) {
      return formatRupiah(value);
    }
    return value.toLocaleString("id-ID");
  }
  if (typeof value === "string") {
    if (isIsoDateString(value)) {
      return value.includes("T") ? formatDateTime(value) : formatDate(value);
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "Kosong";
    if (value.every((item) => typeof item === "string" || typeof item === "number")) {
      if (value.length <= 5) {
        return value.join(", ");
      }
      return `${value.slice(0, 4).join(", ")} (+${value.length - 4} lainnya)`;
    }
    return `${value.length} item`;
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return "Kosong";
    return JSON.stringify(value);
  }
  return String(value);
}

function extractTargetLabel(
  beforeObj: Record<string, unknown> | null,
  afterObj: Record<string, unknown> | null,
  entityId?: string | null,
): string | null {
  const source = afterObj ?? beforeObj;
  if (!source) {
    return entityId && !isUuid(entityId) ? entityId : null;
  }

  const primaryName = pickString(source, [
    "fullName",
    "name",
    "title",
    "roleName",
    "licenseName",
    "targetUserEmail",
    "email",
    "period",
    "program",
    "institutionName",
    "fileName",
    "moduleKey",
    "roleKey",
    "target",
    "key",
  ]);
  const secondaryCode = pickString(source, ["assetTag", "tag", "employeeNo", "code", "party"]);

  if (primaryName && secondaryCode && primaryName !== secondaryCode) {
    return `${primaryName} • ${secondaryCode}`;
  }
  if (primaryName) {
    return primaryName;
  }
  if (secondaryCode) {
    return secondaryCode;
  }
  if (entityId && !isUuid(entityId)) {
    return entityId;
  }
  return null;
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim() && val !== "[disembunyikan]") {
      return val.trim();
    }
  }
  return null;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function buildAuditChangeRows(before: unknown, after: unknown): AuditChangeRow[] {
  const beforeObj = isPlainObject(before) ? before : null;
  const afterObj = isPlainObject(after) ? after : null;

  if (!beforeObj && !afterObj) {
    return [];
  }

  const keys = new Set<string>([
    ...(beforeObj ? Object.keys(beforeObj) : []),
    ...(afterObj ? Object.keys(afterObj) : []),
  ]);

  const rows: AuditChangeRow[] = [];

  for (const key of keys) {
    const beforeVal = beforeObj ? beforeObj[key] : undefined;
    const afterVal = afterObj ? afterObj[key] : undefined;
    const beforeDisplay = formatAuditValue(key, beforeVal);
    const afterDisplay = formatAuditValue(key, afterVal);
    const changed = Boolean(beforeObj && afterObj) && JSON.stringify(beforeVal) !== JSON.stringify(afterVal);

    rows.push({
      fieldKey: key,
      fieldLabel: formatAuditFieldLabel(key),
      beforeDisplay,
      afterDisplay,
      changed,
    });
  }

  if (beforeObj && afterObj) {
    rows.sort((a, b) => Number(b.changed) - Number(a.changed));
  }

  return rows;
}

export function summarizeAuditLog(log: AuditLogHumanizerInput): AuditLogSummary {
  const appLabel = formatAuditAppLabel(log.app || "system");
  const actionLabel = formatAuditActionLabel(log.action);
  const actionVerb = getActionVerb(log.action);
  const entityLabel = formatAuditEntityLabel(log.entityType);

  const beforeObj = isPlainObject(log.before) ? log.before : null;
  const afterObj = isPlainObject(log.after) ? log.after : null;
  const targetLabel = extractTargetLabel(beforeObj, afterObj, log.entityId);
  const changes = buildAuditChangeRows(log.before, log.after);
  const changedRows = changes.filter((c) => c.changed);

  const normalizedAction = log.action.trim().toUpperCase();
  let headline: string;

  if (normalizedAction === "LOGIN" || normalizedAction === "LOGOUT" || normalizedAction === "LOGIN_FAILED") {
    headline = `${actionVerb} (${appLabel})`;
  } else if (targetLabel) {
    headline = `${actionVerb} ${entityLabel}: ${targetLabel}`;
  } else {
    headline = `${actionVerb} ${entityLabel}`;
  }

  let detailHint: string | null = null;
  const reason =
    (afterObj && pickString(afterObj, ["reason", "notes", "note", "action"])) ||
    (beforeObj && pickString(beforeObj, ["reason"]));

  if (changedRows.length > 0) {
    const previewFields = changedRows
      .slice(0, 3)
      .map((c) => c.fieldLabel)
      .join(", ");
    const suffix = changedRows.length > 3 ? ` (+${changedRows.length - 3} lainnya)` : "";
    detailHint = `${changedRows.length} data berubah: ${previewFields}${suffix}`;
  } else if (reason && reason !== targetLabel) {
    detailHint = reason;
  } else if (afterObj && typeof afterObj.totalExported === "number") {
    const formatText = typeof afterObj.exportType === "string" ? ` (${afterObj.exportType})` : "";
    detailHint = `${afterObj.totalExported.toLocaleString("id-ID")} rekaman diekspor${formatText}`;
  } else if (afterObj && typeof afterObj.count === "number") {
    detailHint = `${afterObj.count.toLocaleString("id-ID")} data diproses`;
  }

  return {
    appLabel,
    actionLabel,
    actionVerb,
    entityLabel,
    targetLabel,
    headline,
    detailHint,
    changes,
    changedCount: changedRows.length,
  };
}
